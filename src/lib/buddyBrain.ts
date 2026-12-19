import type { MLCEngineInterface } from "@mlc-ai/web-llm";
import { BuddySettings, LocalModelId, PersonaId } from "./types";
import { getPersona } from "./personas";

export interface LocalModelSpec {
  id: LocalModelId;
  label: string;
  sizeNote: string;
  desc: string;
}

export const LOCAL_MODELS: LocalModelSpec[] = [
  {
    id: "SmolLM2-360M-Instruct-q4f16_1-MLC",
    label: "Buddy Fast (SmolLM2 360M)",
    sizeNote: "~376 MB VRAM",
    desc: "Fastest download & instant replies — ideal for quick chats & voice on laptops.",
  },
  {
    id: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
    label: "Buddy Core (Llama 3.2 1B)",
    sizeNote: "~880 MB VRAM",
    desc: "Balanced speed & strong everyday knowledge across teaching, writing, and Q&A.",
  },
  {
    id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    label: "Buddy Scholar (Qwen 2.5 1.5B)",
    sizeNote: "~1.6 GB VRAM",
    desc: "Stronger coding, math, structured explanations, and technical tutoring.",
  },
  {
    id: "Llama-3.2-3B-Instruct-q4f16_1-MLC",
    label: "Buddy Pro (Llama 3.2 3B)",
    sizeNote: "~2.3 GB VRAM",
    desc: "High-nuance conversational fluency & rich writing directly on your GPU.",
  },
  {
    id: "Qwen2.5-3B-Instruct-q4f16_1-MLC",
    label: "Buddy Architect (Qwen 2.5 3B)",
    sizeNote: "~2.5 GB VRAM",
    desc: "Top local reasoning, multi-domain teaching, and complex code generation.",
  },
];

export interface BrainLoadStatus {
  state: "idle" | "loading" | "ready" | "unsupported" | "error";
  modelId: LocalModelId | null;
  progress: number;
  text: string;
}

let cachedEngine: MLCEngineInterface | null = null;
let loadedModelId: LocalModelId | null = null;
let loadingPromise: Promise<MLCEngineInterface> | null = null;

export function hasWebGPUSupport(): boolean {
  if (typeof navigator === "undefined") return false;
  return "gpu" in navigator && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
}

export function getLoadedModelId(): LocalModelId | null {
  return loadedModelId;
}

export async function ensureLocalBrainLoaded(
  modelId: LocalModelId,
  onStatus?: (status: BrainLoadStatus) => void
): Promise<MLCEngineInterface> {
  if (!hasWebGPUSupport()) {
    const unsupported: BrainLoadStatus = {
      state: "unsupported",
      modelId: null,
      progress: 0,
      text: "WebGPU is not enabled in this browser. Use Chrome/Edge (desktop) or connect your own local server in Engine Settings.",
    };
    onStatus?.(unsupported);
    throw new Error(unsupported.text);
  }

  if (cachedEngine && loadedModelId === modelId) {
    onStatus?.({
      state: "ready",
      modelId,
      progress: 100,
      text: `On-device neural engine ready (${modelId})`,
    });
    return cachedEngine;
  }

  if (loadingPromise && loadedModelId === modelId) {
    return loadingPromise;
  }

  // Unload previous model if switching models
  if (cachedEngine && loadedModelId !== modelId) {
    try {
      await cachedEngine.unload();
    } catch {
      // ignore unload error
    }
    cachedEngine = null;
    loadedModelId = null;
  }

  loadedModelId = modelId;
  onStatus?.({
    state: "loading",
    modelId,
    progress: 2,
    text: "Initializing Buddy on-device neural engine...",
  });

  loadingPromise = (async () => {
    const webllm = await import("@mlc-ai/web-llm");
    const engine = await webllm.CreateMLCEngine(modelId, {
      initProgressCallback: (report) => {
        const pct = Math.min(100, Math.max(1, Math.round((report.progress || 0) * 100)));
        onStatus?.({
          state: pct >= 100 ? "ready" : "loading",
          modelId,
          progress: pct,
          text: report.text || `Loading local neural weights (${pct}%)...`,
        });
      },
    });
    cachedEngine = engine;
    onStatus?.({
      state: "ready",
      modelId,
      progress: 100,
      text: "Buddy on-device neural engine ready (100% local, zero external APIs)",
    });
    return engine;
  })();

  try {
    return await loadingPromise;
  } catch (err) {
    loadedModelId = null;
    cachedEngine = null;
    loadingPromise = null;
    const msg = err instanceof Error ? err.message : "Failed to initialize on-device engine";
    onStatus?.({
      state: "error",
      modelId: null,
      progress: 0,
      text: msg,
    });
    throw err;
  } finally {
    loadingPromise = null;
  }
}

export async function interruptLocalBrain(): Promise<void> {
  if (cachedEngine) {
    try {
      await cachedEngine.interruptGenerate();
    } catch {
      // ignore
    }
  }
}

function buildOfflineHelperReply(userText: string, reason: string): string {
  const trimmed = userText.trim();
  // Safe simple arithmetic evaluation
  if (/^[\d\s+\-*/().^]+$/.test(trimmed) && /\d/.test(trimmed)) {
    try {
      const sanitized = trimmed.replace(/\^/g, "**");
      // eslint-disable-next-line no-new-func
      const val = Function(`"use strict"; return (${sanitized});`)();
      if (typeof val === "number" && Number.isFinite(val)) {
        return `**Calculated locally:** \`${trimmed} = ${val}\`\n\n> *Note: ${reason}*`;
      }
    } catch {
      // ignore
    }
  }

  return `I'm running in **100% Independent On-Device Mode** (zero third-party AI APIs), and your browser could not activate WebGPU right now:\n\n> ${reason}\n\n**How to unlock Buddy's full on-device neural brain:**\n1. Open Buddy in **Google Chrome** or **Microsoft Edge** with hardware acceleration enabled so WebGPU runs open-source models right on your GPU.\n2. Or open **Engine Settings** (bottom left) and point Buddy to **your own local Ollama / llama.cpp server** (\`http://localhost:11434/v1/chat/completions\`).\n\nMeanwhile, **Image Creator**, **10s Video Creator**, and **Buddy Voice** all work locally right now!`;
}

async function streamSelfHostedServer(params: {
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  settings: BuddySettings;
  signal?: AbortSignal;
  onChunk: (fullText: string) => void;
}): Promise<string> {
  const { messages, settings, signal, onChunk } = params;
  const endpoint = settings.selfHostedLlmUrl.trim();
  if (!endpoint) {
    throw new Error("Enter your own local server URL (e.g. http://localhost:11434/v1/chat/completions) in Engine Settings.");
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model: settings.selfHostedLlmModel.trim() || "llama3.2",
      messages,
      stream: true,
      temperature: 0.7,
    }),
  });

  if (!res.ok || !res.body) {
    throw new Error(`Your local server returned HTTP ${res.status}. Verify it is running with CORS enabled.`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";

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
        if (delta) {
          accumulated += delta;
          onChunk(accumulated);
        }
      } catch {
        // ignore partial frames
      }
    }
  }

  return accumulated.trim();
}

export async function generateBuddyResponse(params: {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  persona: PersonaId;
  settings: BuddySettings;
  signal?: AbortSignal;
  onLoadStatus?: (status: BrainLoadStatus) => void;
  onChunk: (fullText: string) => void;
}): Promise<string> {
  const { messages, persona, settings, signal, onLoadStatus, onChunk } = params;
  const systemPrompt = getPersona(persona).systemPrompt;
  const fullMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: systemPrompt },
    ...messages.slice(-12),
  ];

  // Mode 1: User's own self-hosted local server (Ollama / llama.cpp)
  if (settings.engineMode === "self-hosted") {
    return streamSelfHostedServer({
      messages: fullMessages,
      settings,
      signal,
      onChunk,
    });
  }

  // Mode 2: 100% On-Device Browser WebGPU Neural Engine (@mlc-ai/web-llm)
  try {
    const engine = await ensureLocalBrainLoaded(settings.localModelId, onLoadStatus);
    const completion = await engine.chat.completions.create({
      messages: fullMessages,
      temperature: 0.7,
      max_tokens: 1024,
      stream: true,
    });

    let accumulated = "";
    for await (const chunk of completion) {
      if (signal?.aborted) {
        await interruptLocalBrain();
        break;
      }
      const delta = chunk.choices?.[0]?.delta?.content ?? "";
      if (delta) {
        accumulated += delta;
        onChunk(accumulated);
      }
    }
    return accumulated.trim() || "I'm here and ready — ask me anything!";
  } catch (err) {
    const reason = err instanceof Error ? err.message : "On-device WebGPU unavailable";
    const latestUser = messages[messages.length - 1]?.content ?? "";
    const fallback = buildOfflineHelperReply(latestUser, reason);
    onChunk(fallback);
    return fallback;
  }
}
