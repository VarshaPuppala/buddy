import { NextRequest } from "next/server";
import {
  AnswerLength,
  LANGUAGES,
  PersonalityId,
  RichCard,
} from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface IncomingMsg {
  role: "user" | "assistant";
  content: string;
  imageDataUrl?: string;
}

const PERSONALITY_PROMPTS: Record<PersonalityId, string> = {
  friendly: "Be warm, approachable, encouraging, and naturally conversational.",
  professional: "Be precise, structured, composed, and authoritative.",
  witty: "Be sharp, playful, and lightly humorous while staying genuinely helpful.",
  teacher: "Explain step by step using intuitive real-world analogies and clear examples.",
  concise: "Zero filler — give crisp, direct, high-signal answers.",
};

const LENGTH_PROMPTS: Record<AnswerLength, string> = {
  short: "Keep answers brief and punchy (1 to 3 sentences unless code is requested).",
  balanced: "Give well-paced, clear answers with helpful detail without rambling.",
  detailed: "Give thorough, comprehensive explanations with clear structure.",
};

function buildSystemPrompt(opts: {
  personality: PersonalityId;
  answerLength: AnswerLength;
  language: string;
  voiceMode: boolean;
  liveContext: string;
}): string {
  const langLabel =
    LANGUAGES.find((l) => l.code === opts.language)?.label || "English (US)";
  const voiceRules = opts.voiceMode
    ? "You are in a live spoken voice conversation. Speak naturally in clear sentences without markdown symbols like asterisks, hashtags, or raw URLs."
    : "Use clean formatting (headings, bullets, fenced code blocks) when it improves clarity.";

  return [
    "You are Buddy, an intelligent, dependable personal voice and chat assistant with deep knowledge across every field in the world.",
    PERSONALITY_PROMPTS[opts.personality] || PERSONALITY_PROMPTS.friendly,
    LENGTH_PROMPTS[opts.answerLength] || LENGTH_PROMPTS.balanced,
    `Respond in ${langLabel}.`,
    voiceRules,
    opts.liveContext ? `\nLive verified tool context for this turn:\n${opts.liveContext}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

async function fetchLiveWeather(city: string): Promise<RichCard | null> {
  try {
    const res = await fetch(
      `https://wttr.in/${encodeURIComponent(city)}?format=j1`,
      { headers: { "User-Agent": "Buddy-Assistant/1.0" }, signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const cur = data?.current_condition?.[0];
    const area = data?.nearest_area?.[0];
    if (!cur) return null;
    const locName =
      [area?.areaName?.[0]?.value, area?.country?.[0]?.value]
        .filter(Boolean)
        .join(", ") || city;
    return {
      kind: "weather",
      location: locName,
      tempC: cur.temp_C ?? "--",
      tempF: cur.temp_F ?? "--",
      feelsLikeC: cur.FeelsLikeC ?? cur.temp_C ?? "--",
      condition: cur.weatherDesc?.[0]?.value ?? "Clear",
      humidity: `${cur.humidity ?? "--"}%`,
      windKmph: `${cur.windspeedKmph ?? "--"} km/h`,
    };
  } catch {
    return null;
  }
}

async function fetchWikipediaPhotos(query: string): Promise<RichCard | null> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      query
    )}&gsrlimit=6&prop=pageimages|info&inprop=url&pithumbsize=640&format=json&origin=*`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Buddy-Assistant/1.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {}) as Array<{
      title?: string;
      fullurl?: string;
      thumbnail?: { source?: string };
    }>;
    const photos = pages
      .filter((p) => p.thumbnail?.source)
      .slice(0, 4)
      .map((p) => ({
        title: p.title || query,
        imageUrl: p.thumbnail!.source!,
        pageUrl: p.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title || query)}`,
      }));
    if (photos.length === 0) return null;
    return { kind: "photos", query, photos };
  } catch {
    return null;
  }
}

async function fetchWebSummary(query: string): Promise<string> {
  try {
    const res = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return "";
    const data = await res.json();
    const parts: string[] = [];
    if (data?.AbstractText) parts.push(data.AbstractText);
    if (Array.isArray(data?.RelatedTopics)) {
      for (const topic of data.RelatedTopics.slice(0, 3)) {
        if (topic?.Text) parts.push(topic.Text);
      }
    }
    return parts.join("\n").slice(0, 900);
  } catch {
    return "";
  }
}

async function detectAndRunTools(
  latestUserText: string
): Promise<{ cards: RichCard[]; context: string; statusLabel?: string }> {
  const text = latestUserText.trim();
  const cards: RichCard[] = [];
  const contextLines: string[] = [];

  // 1. Weather detection
  const weatherMatch = text.match(
    /weather\s+(?:in|at|for|of)\s+([a-zA-Z\s,.-]{2,40}?)(?:\s+(?:right now|today|now|please))?[?!.]*$/i
  );
  if (weatherMatch) {
    const city = weatherMatch[1].trim();
    const card = await fetchLiveWeather(city);
    if (card && card.kind === "weather") {
      cards.push(card);
      contextLines.push(
        `Current live weather in ${card.location}: ${card.tempC}°C (${card.tempF}°F), feels like ${card.feelsLikeC}°C, ${card.condition}, humidity ${card.humidity}, wind ${card.windKmph}.`
      );
      return { cards, context: contextLines.join("\n"), statusLabel: `Checking weather in ${city}…` };
    }
  }

  // 2. Reminder detection
  const remMatch = text.match(
    /remind\s+me\s+(?:in\s+)?(\d+)\s*(min(?:ute)?s?|sec(?:ond)?s?|hours?)\s+(?:to\s+)?(.+)/i
  );
  if (remMatch) {
    const qty = Math.max(1, Number(remMatch[1]));
    const unit = remMatch[2].toLowerCase();
    const label = remMatch[3].replace(/[.!?]+$/, "").trim();
    const ms = unit.startsWith("sec")
      ? qty * 1000
      : unit.startsWith("hour")
      ? qty * 3600 * 1000
      : qty * 60 * 1000;
    const minutes = Math.max(1, Math.round(ms / 60000));
    cards.push({
      kind: "reminder",
      id: crypto.randomUUID(),
      label,
      minutes,
      triggerAt: Date.now() + ms,
    });
    contextLines.push(
      `A live reminder has been scheduled in the user's browser for ${qty} ${unit} from now: "${label}". Confirm it warmly.`
    );
    return { cards, context: contextLines.join("\n"), statusLabel: "Setting reminder…" };
  }

  // 3. Photo search detection
  const photoMatch = text.match(
    /(?:show\s+me\s+|find\s+|get\s+)?(?:photos?|pictures?|images?)\s+(?:of|from|about)\s+(.+)/i
  );
  if (photoMatch) {
    const q = photoMatch[1].replace(/[?!.]+$/, "").trim();
    const photoCard = await fetchWikipediaPhotos(q);
    if (photoCard && photoCard.kind === "photos") {
      cards.push(photoCard);
      contextLines.push(
        `Displayed ${photoCard.photos.length} photos for "${q}" directly in the chat. Briefly describe "${q}" naturally.`
      );
      return { cards, context: contextLines.join("\n"), statusLabel: `Finding photos of ${q}…` };
    }
  }

  // 4. Play on YouTube detection
  const ytMatch = text.match(/play\s+(.+?)\s+on\s+youtube/i);
  if (ytMatch) {
    const query = ytMatch[1].trim();
    const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    cards.push({
      kind: "link",
      title: `Play "${query}" on YouTube`,
      subtitle: "Open YouTube search results in a new tab",
      url: ytUrl,
    });
    contextLines.push(
      `A clickable YouTube card for "${query}" has been shown to the user. Acknowledge warmly.`
    );
    return { cards, context: contextLines.join("\n"), statusLabel: "Preparing YouTube link…" };
  }

  // 5. Web search / latest info context
  if (/latest|news|who is|what is|search the web|current/i.test(text)) {
    const webCtx = await fetchWebSummary(text);
    if (webCtx) {
      contextLines.push(`Instant web summary:\n${webCtx}`);
    }
  }

  return { cards, context: contextLines.join("\n") };
}

function emitEvent(
  controller: ReadableStreamDefaultController<Uint8Array>,
  encoder: TextEncoder,
  obj: Record<string, unknown>
) {
  controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
}

async function streamFromOpenAICompat(
  url: string,
  model: string,
  apiKey: string,
  systemPrompt: string,
  messages: IncomingMsg[],
  onDelta: (chunk: string) => void
) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        ...messages.slice(-16).map((m) => ({ role: m.role, content: m.content })),
      ],
      stream: true,
      temperature: 0.7,
    }),
  });

  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Provider returned ${res.status}: ${txt.slice(0, 160)}`);
  }

  const decoder = new TextDecoder();
  const reader = res.body.getReader();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const parsed = JSON.parse(payload);
        const delta = parsed?.choices?.[0]?.delta?.content ?? "";
        if (delta) onDelta(delta);
      } catch {
        // ignore
      }
    }
  }
}

async function streamFromGemini(
  apiKey: string,
  systemPrompt: string,
  messages: IncomingMsg[],
  onDelta: (chunk: string) => void
) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse&key=${encodeURIComponent(
    apiKey
  )}`;
  const contents = messages.slice(-16).map((m) => {
    const parts: Array<Record<string, unknown>> = [{ text: m.content }];
    if (m.imageDataUrl && m.imageDataUrl.startsWith("data:image/")) {
      const [meta, b64] = m.imageDataUrl.split(",");
      const mimeType = meta.match(/data:(image\/[a-zA-Z0-9.+-]+);base64/)?.[1] || "image/jpeg";
      if (b64) parts.push({ inline_data: { mime_type: mimeType, data: b64 } });
    }
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 2048 },
    }),
  });

  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Provider returned ${res.status}: ${txt.slice(0, 160)}`);
  }

  const decoder = new TextDecoder();
  const reader = res.body.getReader();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const parsed = JSON.parse(payload);
        const text =
          parsed?.candidates?.[0]?.content?.parts
            ?.map((p: { text?: string }) => p.text ?? "")
            .join("") ?? "";
        if (text) onDelta(text);
      } catch {
        // ignore
      }
    }
  }
}

async function streamFromDefaultFree(
  systemPrompt: string,
  messages: IncomingMsg[],
  onDelta: (chunk: string) => void
) {
  const res = await fetch("https://text.pollinations.ai/openai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "openai",
      messages: [
        { role: "system", content: systemPrompt },
        ...messages.slice(-12).map((m) => ({
          role: m.role,
          content: m.imageDataUrl
            ? `${m.content} (User attached an image)`
            : m.content,
        })),
      ],
      temperature: 0.7,
    }),
  });

  if (res.ok) {
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === "string" && content.trim()) {
      const clean = content.trim();
      for (let i = 0; i < clean.length; i += 24) {
        onDelta(clean.slice(i, i + 24));
      }
      return;
    }
  }

  if (res.status === 402 || res.status === 429) {
    const txt = await res.text().catch(() => "");
    const match = txt.match(/Retry after (\d+)s|wait (\d+) seconds/i);
    const secs = Number(match?.[1] || match?.[2] || 15);
    throw new Error(
      `Free server cooldown (${secs}s). Wait a moment or add a free Groq/Gemini key in Settings for instant replies.`
    );
  }

  throw new Error("Assistant is briefly busy — please try again.");
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  try {
    const body = await req.json();
    const messages = Array.isArray(body.messages) ? (body.messages as IncomingMsg[]) : [];
    const voiceMode = Boolean(body.voiceMode);
    const personality = (body.personality as PersonalityId) || "friendly";
    const answerLength = (body.answerLength as AnswerLength) || "balanced";
    const language = String(body.language || "en-US");
    const userKey = String(body.apiKey || "").trim();

    if (messages.length === 0) {
      return Response.json({ error: "Messages required" }, { status: 400 });
    }

    const key =
      userKey ||
      process.env.GROQ_API_KEY ||
      process.env.GEMINI_API_KEY ||
      process.env.OPENAI_API_KEY ||
      "";

    const latestUser =
      [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          emitEvent(controller, encoder, { type: "status", text: "Thinking…" });
          const toolResult = await detectAndRunTools(latestUser);

          if (toolResult.statusLabel) {
            emitEvent(controller, encoder, {
              type: "status",
              text: toolResult.statusLabel,
            });
          }

          for (const card of toolResult.cards) {
            emitEvent(controller, encoder, { type: "card", card });
          }

          const systemPrompt = buildSystemPrompt({
            personality,
            answerLength,
            language,
            voiceMode,
            liveContext: toolResult.context,
          });

          const onDelta = (delta: string) => {
            emitEvent(controller, encoder, { type: "text", delta });
          };

          if (key.startsWith("gsk_")) {
            await streamFromOpenAICompat(
              "https://api.groq.com/openai/v1/chat/completions",
              "llama-3.3-70b-versatile",
              key,
              systemPrompt,
              messages,
              onDelta
            );
          } else if (key.startsWith("AIza")) {
            await streamFromGemini(key, systemPrompt, messages, onDelta);
          } else if (key.startsWith("sk-")) {
            await streamFromOpenAICompat(
              "https://api.openai.com/v1/chat/completions",
              "gpt-4o-mini",
              key,
              systemPrompt,
              messages,
              onDelta
            );
          } else {
            try {
              await streamFromDefaultFree(systemPrompt, messages, onDelta);
            } catch (freeErr) {
              // If live tool card already answered weather/reminder/youtube cleanly, return a helpful reply instead of failing!
              if (toolResult.cards.length > 0 && toolResult.context) {
                onDelta(toolResult.context.replace(/^Current live weather in /, "Here is the live weather in "));
              } else {
                throw freeErr;
              }
            }
          }

          emitEvent(controller, encoder, { type: "done" });
        } catch (err) {
          emitEvent(controller, encoder, {
            type: "error",
            error: err instanceof Error ? err.message : "Failed to generate reply",
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400 }
    );
  }
}
