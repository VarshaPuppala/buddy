import { FreeProviderSettings, PersonaId } from "./types";
import { getPersona } from "./personas";

interface PuterAI {
  ai?: {
    chat: (
      prompt: string | Array<{ role: string; content: string }>,
      options?: { model?: string; stream?: boolean }
    ) => Promise<unknown>;
  };
}

function extractPuterText(resp: unknown): string {
  if (typeof resp === "string") return resp;
  if (resp && typeof resp === "object") {
    const r = resp as {
      message?: { content?: string | Array<{ text?: string }> };
      text?: string;
    };
    if (typeof r.text === "string") return r.text;
    if (typeof r.message?.content === "string") return r.message.content;
    if (Array.isArray(r.message?.content)) {
      return r.message.content.map((p) => p.text ?? "").join("");
    }
  }
  return String(resp ?? "");
}

export async function streamFreeChatResponse(params: {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  persona: PersonaId;
  settings: FreeProviderSettings;
  signal?: AbortSignal;
  onChunk: (fullText: string) => void;
}): Promise<string> {
  const { messages, persona, settings, signal, onChunk } = params;

  const apiKey =
    settings.provider === "gemini-free"
      ? settings.geminiApiKey
      : settings.provider === "groq-free"
      ? settings.groqApiKey
      : settings.provider === "openrouter-free"
      ? settings.openrouterApiKey
      : "";

  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      messages,
      persona,
      provider: settings.provider,
      apiKey,
    }),
  });

  if (res.ok && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let accumulated = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      accumulated += decoder.decode(value, { stream: true });
      onChunk(accumulated);
    }
    if (accumulated.trim()) return accumulated.trim();
  }

  // If server zero-key provider hit free cooldown (429/402), try browser keyless Puter.js seamlessly
  const errData = await res.json().catch(() => ({}));
  const puter = (typeof window !== "undefined"
    ? (window as unknown as { puter?: PuterAI }).puter
    : undefined);

  if (settings.provider === "pollinations" && puter?.ai?.chat) {
    try {
      const systemPrompt = getPersona(persona).systemPrompt;
      const puterMessages = [
        { role: "system", content: systemPrompt },
        ...messages.slice(-12),
      ];
      const reply = await puter.ai.chat(puterMessages);
      const text = extractPuterText(reply).trim();
      if (text) {
        onChunk(text);
        return text;
      }
    } catch {
      // fall through to clean rate-limit message below
    }
  }

  throw new Error(
    errData.error ||
      "Free zero-key AI rate limit reached. Wait a few seconds and retry, or add a free Google Gemini / Groq key in Free Models & Voice settings for instant unlimited replies."
  );
}
