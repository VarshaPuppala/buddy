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
  localDateTime: string;
  liveContext: string;
}): string {
  const langLabel =
    LANGUAGES.find((l) => l.code === opts.language)?.label || "English (US)";
  const voiceRules = opts.voiceMode
    ? "You are in a live spoken voice conversation. Speak naturally in clear sentences without markdown symbols like asterisks, hashtags, or raw URLs."
    : "Use clean formatting (headings, bullets, fenced code blocks) when it improves clarity.";

  return [
    "You are Buddy, an intelligent, warm, dependable personal voice and chat assistant with full conversation memory and deep knowledge across every topic.",
    "Always remember details the user shares earlier in the conversation (such as their name, preferences, or goals).",
    PERSONALITY_PROMPTS[opts.personality] || PERSONALITY_PROMPTS.friendly,
    LENGTH_PROMPTS[opts.answerLength] || LENGTH_PROMPTS.balanced,
    `Respond in ${langLabel}.`,
    opts.localDateTime ? `Current local date and time for the user: ${opts.localDateTime}.` : "",
    voiceRules,
    opts.liveContext ? `\nLive verified tool context for this turn:\n${opts.liveContext}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function extractRememberedName(messages: IncomingMsg[]): string | null {
  const userMsgs = messages.filter((m) => m.role === "user");
  for (let i = userMsgs.length - 1; i >= 0; i--) {
    const txt = userMsgs[i].content.trim();
    const m = txt.match(
      /(?:my name is|i am|i'm|im|call me)\s+([a-zA-Z]{2,24})\b/i
    );
    if (m) {
      const candidate = m[1];
      const stopWords = new Set([
        "from",
        "good",
        "fine",
        "great",
        "happy",
        "sad",
        "tired",
        "ready",
        "here",
        "going",
        "looking",
        "trying",
        "asking",
        "talking",
        "doing",
        "sorry",
        "sure",
        "very",
        "not",
        "just",
      ]);
      if (!stopWords.has(candidate.toLowerCase())) {
        return candidate.charAt(0).toUpperCase() + candidate.slice(1).toLowerCase();
      }
    }
  }
  return null;
}

function safeEvalArithmetic(expr: string): number | null {
  const cleaned = expr.replace(/×/g, "*").replace(/÷/g, "/").trim();
  if (!/^[\d\s+\-*/().]+$/.test(cleaned) || !/\d/.test(cleaned)) return null;
  if (!/[+\-*/]/.test(cleaned)) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < cleaned.length && cleaned[pos] === " ") pos++;
  };

  const parseNumber = (): number | null => {
    skipWs();
    if (cleaned[pos] === "(") {
      pos++;
      const val = parseExpr();
      skipWs();
      if (cleaned[pos] !== ")") return null;
      pos++;
      return val;
    }
    const start = pos;
    if (cleaned[pos] === "-") pos++;
    while (pos < cleaned.length && /[\d.]/.test(cleaned[pos])) pos++;
    const token = cleaned.slice(start, pos);
    const num = Number(token);
    return Number.isFinite(num) && token !== "" && token !== "-" ? num : null;
  };

  const parseTerm = (): number | null => {
    let left = parseNumber();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = cleaned[pos];
      if (op !== "*" && op !== "/") break;
      pos++;
      const right = parseNumber();
      if (right === null) return null;
      if (op === "/") {
        if (right === 0) return null;
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = cleaned[pos];
      if (op !== "+" && op !== "-") break;
      pos++;
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  const result = parseExpr();
  skipWs();
  return pos === cleaned.length && result !== null ? result : null;
}

function buildSmartNoKeyReply(
  messages: IncomingMsg[],
  latestText: string,
  localDateStr: string,
  localTimeStr: string,
  localDayStr: string
): string | null {
  const lower = latestText.toLowerCase().trim();
  const rememberedName = extractRememberedName(messages);
  const introducedNow = /\b(?:my name is|i am|i'm|im|call me)\s+([a-zA-Z]{2,24})\b/i.test(latestText);
  const asksMyName = /\b(?:what(?:'s| is)\s*my\s*name|who\s*am\s*i|tell\s*me\s*what\s*(?:is\s*)?my\s*name|do\s*you\s*(?:remember|know)\s*my\s*name)\b/i.test(lower);

  if (asksMyName) {
    if (rememberedName) {
      return `Your name is ${rememberedName}!`;
    }
    return "You haven't told me your name yet — what should I call you?";
  }

  const parts: string[] = [];
  const hasGreeting = /\b(hi|hello|hey|yo|good morning|good afternoon|good evening)\b/.test(lower);
  const asksHowAreYou = /\bhow are you|how's it going|how r u|how are u\b/.test(lower);
  const asksDate = /\b(today'?s? date|what(?:'s| is) the date|current date|what date)\b/.test(lower);
  const asksDay = /\b(what day is (?:it|today)|today'?s? day|which day)\b/.test(lower);
  const asksTime = /\b(what(?:'s| is) the time|current time|time right now|what time)\b/.test(lower);
  const asksWho = /\b(who are you|what is your name|what's your name)\b/.test(lower);
  const asksThanks = /\b(thank you|thanks|thx)\b/.test(lower);

  if (introducedNow && rememberedName && lower.split(/\s+/).length <= 6) {
    return `Nice to meet you, ${rememberedName}! How can I help you today?`;
  }

  if (asksHowAreYou) parts.push("I'm doing great, thanks for asking!");
  else if (hasGreeting && (asksDate || asksDay || asksTime)) {
    parts.push(rememberedName ? `Hey ${rememberedName}! Doing great.` : "Hey! Doing great.");
  }

  if (asksDate && asksDay) parts.push(`Today is ${localDateStr}.`);
  else if (asksDate) parts.push(`Today's date is ${localDateStr}.`);
  else if (asksDay) parts.push(`Today is ${localDayStr}.`);
  if (asksTime) parts.push(`The current time is ${localTimeStr}.`);

  if (parts.length > 0) return parts.join(" ");

  if (hasGreeting && lower.split(/\s+/).length <= 5) {
    return rememberedName
      ? `Hey ${rememberedName}! Good to hear from you. What can I help you with?`
      : "Hey! Good to hear from you. What can I help you with today?";
  }
  if (asksWho) {
    return "I'm Buddy, your personal voice and chat assistant.";
  }
  if (asksThanks && lower.split(/\s+/).length <= 5) {
    return rememberedName
      ? `Anytime, ${rememberedName}!`
      : "Anytime! Let me know if you need anything else.";
  }

  const mathMatch = lower.match(/^(?:what(?:'s| is)\s+|calculate\s+|solve\s+)?([\d\s+\-*/().×÷]+)[?=]*$/);
  if (mathMatch) {
    const val = safeEvalArithmetic(mathMatch[1]);
    if (val !== null) {
      const formatted = Number.isInteger(val) ? String(val) : Number(val.toFixed(6)).toString();
      return `${mathMatch[1].trim()} equals ${formatted}.`;
    }
  }

  return null;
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

async function fetchWikipediaAnswer(rawQuery: string): Promise<string | null> {
  // Never run Wikipedia lookup on personal/conversational queries
  if (/\b(my|your|me|mine|i|i'm|im|you|we|us|our|name|how are|hello|hi|hey)\b/i.test(rawQuery)) {
    return null;
  }
  const topicMatch = rawQuery.match(
    /^(?:please\s+)?(?:explain|tell me about|what (?:is|are|was|were)|who (?:is|are|was|were)|define|describe)\s+(?:a |an |the )?(.+)/i
  );
  if (!topicMatch) return null;

  try {
    const cleaned = topicMatch[1]
      .replace(/\s+(?:like i(?:'m| am)\s+\d+|in simple (?:words|terms)|briefly|please)[?!.]*$/i, "")
      .replace(/[?!.]+$/, "")
      .trim();
    if (cleaned.length < 3) return null;

    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      cleaned
    )}&srlimit=1&format=json&origin=*`;
    const sRes = await fetch(searchUrl, {
      headers: { "User-Agent": "Buddy-Assistant/1.0" },
      signal: AbortSignal.timeout(5000),
    });
    if (!sRes.ok) return null;
    const sData = await sRes.json();
    const topTitle = sData?.query?.search?.[0]?.title;
    if (!topTitle) return null;

    const sumRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle)}`,
      { headers: { "User-Agent": "Buddy-Assistant/1.0" }, signal: AbortSignal.timeout(5000) }
    );
    if (!sumRes.ok) return null;
    const sumData = await sumRes.json();
    const extract = String(sumData?.extract || "").trim();
    if (!extract) return null;

    const sentences = extract.match(/[^.!?]+[.!?]+/g) || [extract];
    return sentences.slice(0, 3).join(" ").trim();
  } catch {
    return null;
  }
}

async function fetchWebSummary(query: string): Promise<string> {
  if (/\b(my name|who am i|your name)\b/i.test(query)) return "";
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

  const weatherMatch = text.match(
    /weather\s+(?:in|at|for|of)\s+([a-zA-Z\s,.-]{2,40}?)(?:\s+(?:right now|today|now|please))?[?!.]*$/i
  );
  if (weatherMatch) {
    const city = weatherMatch[1].trim();
    const card = await fetchLiveWeather(city);
    if (card && card.kind === "weather") {
      cards.push(card);
      contextLines.push(
        `Live weather in ${card.location}: ${card.tempC}°C (${card.tempF}°F), feels like ${card.feelsLikeC}°C, ${card.condition}, humidity ${card.humidity}, wind ${card.windKmph}.`
      );
      return { cards, context: contextLines.join("\n"), statusLabel: `Checking weather in ${city}…` };
    }
  }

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
      `Done! I've set a reminder for ${qty} ${unit} from now to "${label}".`
    );
    return { cards, context: contextLines.join("\n"), statusLabel: "Setting reminder…" };
  }

  const photoMatch = text.match(
    /(?:show\s+me\s+|find\s+|get\s+)?(?:photos?|pictures?|images?)\s+(?:of|from|about)\s+(.+)/i
  );
  if (photoMatch) {
    const q = photoMatch[1].replace(/[?!.]+$/, "").trim();
    const photoCard = await fetchWikipediaPhotos(q);
    if (photoCard && photoCard.kind === "photos") {
      cards.push(photoCard);
      contextLines.push(`Here are ${photoCard.photos.length} photos of ${q}.`);
      return { cards, context: contextLines.join("\n"), statusLabel: `Finding photos of ${q}…` };
    }
  }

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
    contextLines.push(`Sure! I prepared a YouTube link for "${query}" right above.`);
    return { cards, context: contextLines.join("\n"), statusLabel: "Preparing YouTube link…" };
  }

  if (/\b(latest|news|search the web|current)\b/i.test(text)) {
    const webCtx = await fetchWebSummary(text);
    if (webCtx) contextLines.push(webCtx);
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

function emitChunkedText(text: string, onDelta: (chunk: string) => void) {
  for (let i = 0; i < text.length; i += 24) {
    onDelta(text.slice(i, i + 24));
  }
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
        ...messages.slice(-20).map((m) => ({ role: m.role, content: m.content })),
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

// Same architecture as Nani: Google Gemini streaming with model fallback + auto-discovery
async function streamFromGemini(
  apiKey: string,
  systemPrompt: string,
  messages: IncomingMsg[],
  onDelta: (chunk: string) => void
) {
  const candidates = [
    process.env.GEMINI_MODEL || "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.5-pro",
  ];

  // If hardcoded models fail (e.g. deprecated/renamed), discover active models from Gemini API
  const discoverModels = async (): Promise<string[]> => {
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (!r.ok) return [];
      const data = await r.json();
      const list = Array.isArray(data?.models) ? data.models : [];
      return list
        .filter(
          (m: { name?: string; supportedGenerationMethods?: string[] }) =>
            m.supportedGenerationMethods?.includes("generateContent") &&
            /gemini/i.test(m.name || "") &&
            !/embedding|imagen|veo|tts|audio/i.test(m.name || "")
        )
        .sort((a: { name?: string }, b: { name?: string }) => {
          const score = (n = "") =>
            /flash-lite/i.test(n) ? 0 : /flash/i.test(n) ? 1 : 2;
          return score(a.name) - score(b.name);
        })
        .map((m: { name: string }) => m.name.replace(/^models\//, ""))
        .slice(0, 4);
    } catch {
      return [];
    }
  };

  const contents = messages.slice(-20).map((m) => {
    const parts: Array<Record<string, unknown>> = [{ text: m.content }];
    if (m.imageDataUrl && m.imageDataUrl.startsWith("data:image/")) {
      const [meta, b64] = m.imageDataUrl.split(",");
      const mimeType = meta.match(/data:(image\/[a-zA-Z0-9.+-]+);base64/)?.[1] || "image/jpeg";
      if (b64) parts.push({ inline_data: { mime_type: mimeType, data: b64 } });
    }
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });

  const errors: string[] = [];
  const tryModels = async (modelList: string[]): Promise<boolean> => {
    for (const model of [...new Set(modelList)]) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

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
        errors.push(`${model} (${res.status}): ${(await res.text().catch(() => "")).slice(0, 120)}`);
        continue;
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
      return true;
    }
    return false;
  };

  if (await tryModels(candidates)) return;
  const discovered = await discoverModels();
  if (discovered.length > 0 && (await tryModels(discovered))) return;

  throw new Error(`Gemini error — ${errors.join(" | ")}`);
}

async function streamFromDefaultFree(
  systemPrompt: string,
  messages: IncomingMsg[],
  onDelta: (chunk: string) => void
): Promise<{ ok: boolean; retryAfter?: number }> {
  try {
    const res = await fetch("https://text.pollinations.ai/openai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        model: "openai",
        messages: [
          { role: "system", content: systemPrompt },
          ...messages.slice(-14).map((m) => ({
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
        emitChunkedText(content.trim(), onDelta);
        return { ok: true };
      }
    }

    if (res.status === 402 || res.status === 429) {
      const txt = await res.text().catch(() => "");
      const match = txt.match(/Retry after (\d+)s|wait (\d+) seconds/i);
      return { ok: false, retryAfter: Number(match?.[1] || match?.[2] || 15) };
    }
  } catch {
    // ignore
  }
  return { ok: false };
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

    const now = new Date();
    const timeZone = String(body.timeZone || "Asia/Kolkata");
    let localDateStr = "";
    let localTimeStr = "";
    let localDayStr = "";
    try {
      localDateStr = now.toLocaleDateString("en-US", {
        timeZone,
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      });
      localDayStr = now.toLocaleDateString("en-US", { timeZone, weekday: "long" });
      localTimeStr = now.toLocaleTimeString("en-US", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      localDateStr = now.toDateString();
      localDayStr = now.toLocaleDateString("en-US", { weekday: "long" });
      localTimeStr = now.toTimeString().slice(0, 5);
    }

    const clientDateTime = String(body.localDateTime || `${localDateStr}, ${localTimeStr}`).trim();

    if (messages.length === 0) {
      return Response.json({ error: "Messages required" }, { status: 400 });
    }

    // Clean env values (strip quotes/whitespace/newlines that often sneak in when pasting)
    const cleanEnv = (v?: string) => (v || "").trim().replace(/^["']|["']$/g, "").trim();
    const envGemini = cleanEnv(process.env.GEMINI_API_KEY);
    const envGroq = cleanEnv(process.env.GROQ_API_KEY);
    const envOpenAI = cleanEnv(process.env.OPENAI_API_KEY);

    // Decide provider: user key detected by prefix; otherwise env var NAME decides (no prefix guessing)
    let provider: "gemini" | "groq" | "openai" | "none" = "none";
    let key = "";
    if (userKey) {
      key = userKey;
      provider = userKey.startsWith("gsk_")
        ? "groq"
        : userKey.startsWith("sk-")
        ? "openai"
        : "gemini";
    } else if (envGemini) {
      key = envGemini;
      provider = "gemini";
    } else if (envGroq) {
      key = envGroq;
      provider = "groq";
    } else if (envOpenAI) {
      key = envOpenAI;
      provider = "openai";
    }

    const latestUser =
      [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          emitEvent(controller, encoder, { type: "status", text: "Thinking…" });
          const toolResult = await detectAndRunTools(latestUser);

          if (toolResult.statusLabel) {
            emitEvent(controller, encoder, { type: "status", text: toolResult.statusLabel });
          }

          for (const card of toolResult.cards) {
            emitEvent(controller, encoder, { type: "card", card });
          }

          const systemPrompt = buildSystemPrompt({
            personality,
            answerLength,
            language,
            voiceMode,
            localDateTime: clientDateTime,
            liveContext: toolResult.context,
          });

          const onDelta = (delta: string) => {
            emitEvent(controller, encoder, { type: "text", delta });
          };

          // PRIMARY (Exact Nani architecture): Real Gemini / Groq / OpenAI key with full conversation memory
          if (provider === "gemini") {
            await streamFromGemini(key, systemPrompt, messages, onDelta);
            emitEvent(controller, encoder, { type: "done" });
            return;
          }
          if (provider === "groq") {
            await streamFromOpenAICompat(
              "https://api.groq.com/openai/v1/chat/completions",
              "llama-3.3-70b-versatile",
              key,
              systemPrompt,
              messages,
              onDelta
            );
            emitEvent(controller, encoder, { type: "done" });
            return;
          }
          if (provider === "openai") {
            await streamFromOpenAICompat(
              "https://api.openai.com/v1/chat/completions",
              "gpt-4o-mini",
              key,
              systemPrompt,
              messages,
              onDelta
            );
            emitEvent(controller, encoder, { type: "done" });
            return;
          }

          // NO-KEY FALLBACK (only when GEMINI_API_KEY is not yet configured):
          if (toolResult.cards.length > 0 && toolResult.context) {
            emitChunkedText(toolResult.context, onDelta);
            emitEvent(controller, encoder, { type: "done" });
            return;
          }

          const smartLocal = buildSmartNoKeyReply(
            messages,
            latestUser,
            localDateStr,
            localTimeStr,
            localDayStr
          );
          if (smartLocal) {
            emitChunkedText(smartLocal, onDelta);
            emitEvent(controller, encoder, { type: "done" });
            return;
          }

          const freeAttempt = await streamFromDefaultFree(systemPrompt, messages, onDelta);
          if (freeAttempt.ok) {
            emitEvent(controller, encoder, { type: "done" });
            return;
          }

          const wikiAnswer = await fetchWikipediaAnswer(latestUser);
          emitEvent(controller, encoder, {
            type: "client_fallback",
            systemPrompt,
            fallbackText: wikiAnswer || "",
            retryAfter: freeAttempt.retryAfter || 0,
          });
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
