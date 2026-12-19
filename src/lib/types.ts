export type PersonaId =
  | "buddy"
  | "teacher"
  | "writer"
  | "coder"
  | "analyst"
  | "voice";

export type EngineMode = "browser-webgpu" | "self-hosted";

export type LocalModelId =
  | "SmolLM2-360M-Instruct-q4f16_1-MLC"
  | "Llama-3.2-1B-Instruct-q4f16_1-MLC"
  | "Qwen2.5-1.5B-Instruct-q4f16_1-MLC"
  | "Llama-3.2-3B-Instruct-q4f16_1-MLC"
  | "Qwen2.5-3B-Instruct-q4f16_1-MLC";

export type ActiveTab = "chat" | "voice" | "image" | "video" | "gallery";

export interface Persona {
  id: PersonaId;
  name: string;
  tagline: string;
  badge: string;
  accentFrom: string;
  accentTo: string;
  systemPrompt: string;
  starters: string[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  persona?: PersonaId;
  mediaUrl?: string;
  mediaType?: "image" | "video";
  mediaPrompt?: string;
  isStreaming?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  persona: PersonaId;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface VideoScene {
  index: number;
  title: string;
  caption: string;
  motion: "zoom-in" | "zoom-out" | "pan-left" | "pan-right";
  biome: string;
  timeOfDay: string;
  previewUrl?: string;
}

export interface MediaAsset {
  id: string;
  type: "image" | "video";
  prompt: string;
  url: string;
  thumbnailUrl?: string;
  style?: string;
  aspectRatio: "1:1" | "16:9" | "9:16" | "4:3";
  durationSeconds?: number;
  createdAt: string;
  scenes?: VideoScene[];
}

export interface BuddySettings {
  engineMode: EngineMode;
  localModelId: LocalModelId;
  selfHostedLlmUrl: string;
  selfHostedLlmModel: string;
  selfHostedSdUrl: string;
  voiceRate: number;
  voicePitch: number;
  autoSpeak: boolean;
}

export const DEFAULT_SETTINGS: BuddySettings = {
  engineMode: "browser-webgpu",
  localModelId: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
  selfHostedLlmUrl: "http://localhost:8000/v1/chat/completions",
  selfHostedLlmModel: "Qwen/Qwen2.5-1.5B-Instruct",
  selfHostedSdUrl: "http://localhost:8000",
  voiceRate: 1.0,
  voicePitch: 1.0,
  autoSpeak: false,
};
