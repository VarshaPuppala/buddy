import { NextRequest } from "next/server";
import { getPersona } from "@/lib/personas";
import { FreeProviderId, PersonaId } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface IncomingMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

interface ChatRequestBody {
  messages: IncomingMessage[];
  persona?: PersonaId;
  provider?: FreeProviderId;
  apiKey?: string;
}

function createTextStream(text: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      // Stream in smooth small chunks so the UI renders with natural cadence
      const chunkSize = 18;
      for (let i = 0; i < text.length; i += chunkSize) {
        controller.enqueue(encoder.encode(text.slice(i, i + chunkSize)));
      }
      controller.close();
    },
  });
}

async function callGeminiFree(
  messages: IncomingMessage[],
  systemPrompt: string,
  apiKey: string
): Promise<ReadableStream<Uint8Array>> {
  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.75, maxOutputTokens: 2048 },
    }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini Free API error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = res.body.getReader();

  return new ReadableStream({
    async start(controller) {
      let buffer = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr || jsonStr === "[DONE]") continue;
            try {
              const parsed = JSON.parse(jsonStr);
              const delta =
                parsed?.candidates?.[0]?.content?.parts
                  ?.map((p: { text?: string }) => p.text ?? "")
                  .join("") ?? "";
              if (delta) controller.enqueue(encoder.encode(delta));
            } catch {
              // ignore partial SSE JSON frames
            }
          }
        }
      } finally {
        controller.close();
      }
    },
  });
}

async function callOpenAICompatible(
  endpoint: string,
  model: string,
  messages: IncomingMessage[],
  systemPrompt: string,
  headers: Record<string, string> = {}
): Promise<ReadableStream<Uint8Array>> {
  const fullMessages = [
    { role: "system", content: systemPrompt },
    ...messages.slice(-16).map((m) => ({ role: m.role, content: m.content })),
  ];

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      model,
      messages: fullMessages,
      stream: true,
      temperature: 0.75,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Provider error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json") || !res.body) {
    const data = await res.json();
    const content =
      data?.choices?.[0]?.message?.content ??
      (typeof data === "string" ? data : "I received an empty response. Please try again.");
    return createTextStream(content);
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = res.body.getReader();

  return new ReadableStream({
    async start(controller) {
      let buffer = "";
      let emittedAny = false;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const rawChunk = decoder.decode(value, { stream: true });
          buffer += rawChunk;
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            if (trimmed.startsWith("data:")) {
              const payload = trimmed.slice(5).trim();
              if (payload === "[DONE]") continue;
              try {
                const parsed = JSON.parse(payload);
                const delta =
                  parsed?.choices?.[0]?.delta?.content ??
                  parsed?.choices?.[0]?.message?.content ??
                  "";
                if (delta) {
                  emittedAny = true;
                  controller.enqueue(encoder.encode(delta));
                }
              } catch {
                // ignore malformed SSE chunk
              }
            }
          }
        }
        // Handle non-SSE plain text fallback if endpoint returned plain text
        if (!emittedAny && buffer.trim()) {
          try {
            const parsed = JSON.parse(buffer.trim());
            const text = parsed?.choices?.[0]?.message?.content ?? buffer.trim();
            controller.enqueue(encoder.encode(text));
          } catch {
            controller.enqueue(encoder.encode(buffer.trim()));
          }
        }
      } finally {
        controller.close();
      }
    },
  });
}

async function callPollinationsFree(
  messages: IncomingMessage[],
  systemPrompt: string
): Promise<ReadableStream<Uint8Array>> {
  const fullMessages = [
    { role: "system", content: systemPrompt },
    ...messages.slice(-14).map((m) => ({ role: m.role, content: m.content })),
  ];

  // Primary: Pollinations OpenAI-compatible free endpoint
  let rateLimitedMsg: string | null = null;
  for (const model of ["openai", "openai-fast"]) {
    try {
      const res = await fetch("https://text.pollinations.ai/openai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: fullMessages,
          temperature: 0.75,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text === "string" && text.trim().length > 0) {
          return createTextStream(text);
        }
      } else if (res.status === 402 || res.status === 429) {
        const bodyText = await res.text().catch(() => "");
        const match = bodyText.match(/Retry after (\d+s)|wait (\d+) seconds/i);
        const wait = match?.[1] || (match?.[2] ? `${match[2]}s` : "a few seconds");
        rateLimitedMsg = `Free zero-key cooldown active (retry in ${wait}), or add a free Google Gemini / Groq key in Settings for instant replies.`;
        break;
      }
    } catch {
      // try next model or fallback
    }
  }

  // Fallback: Pollinations direct GET endpoint (often cached/fast)
  if (!rateLimitedMsg) {
    const latestUser =
      [...messages].reverse().find((m) => m.role === "user")?.content ?? "Hello";
    const fallbackRes = await fetch(
      `https://text.pollinations.ai/${encodeURIComponent(latestUser)}`
    );
    if (fallbackRes.ok) {
      const text = await fallbackRes.text();
      if (text.trim()) return createTextStream(text.trim());
    }
  }

  const err = new Error(
    rateLimitedMsg ||
      "Free zero-key AI is momentarily busy. Please retry in a few seconds or select a free Gemini/Groq key in Settings."
  ) as Error & { status?: number };
  err.status = rateLimitedMsg ? 429 : 503;
  throw err;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ChatRequestBody;
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) {
      return new Response(JSON.stringify({ error: "Messages are required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const persona = getPersona(body.persona ?? "buddy");
    const provider: FreeProviderId = body.provider ?? "pollinations";
    const key = body.apiKey?.trim() || "";

    let stream: ReadableStream<Uint8Array>;

    if (provider === "gemini-free" && (key || process.env.GEMINI_API_KEY)) {
      stream = await callGeminiFree(
        messages,
        persona.systemPrompt,
        key || process.env.GEMINI_API_KEY!
      );
    } else if (provider === "groq-free" && (key || process.env.GROQ_API_KEY)) {
      stream = await callOpenAICompatible(
        "https://api.groq.com/openai/v1/chat/completions",
        "llama-3.3-70b-versatile",
        messages,
        persona.systemPrompt,
        { Authorization: `Bearer ${key || process.env.GROQ_API_KEY!}` }
      );
    } else if (
      provider === "openrouter-free" &&
      (key || process.env.OPENROUTER_API_KEY)
    ) {
      stream = await callOpenAICompatible(
        "https://openrouter.ai/api/v1/chat/completions",
        "meta-llama/llama-3.3-70b-instruct:free",
        messages,
        persona.systemPrompt,
        {
          Authorization: `Bearer ${key || process.env.OPENROUTER_API_KEY!}`,
          "HTTP-Referer": "https://buddy-ai.vercel.app",
          "X-Title": "Buddy AI Studio",
        }
      );
    } else {
      // Zero-key 100% free default
      stream = await callPollinationsFree(messages, persona.systemPrompt);
    }

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    const typed = err as Error & { status?: number };
    const message = typed?.message || "Failed to generate response";
    const status = typed?.status || 500;
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }
}
