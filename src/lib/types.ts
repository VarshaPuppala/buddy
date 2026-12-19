export type PersonaId =
  | "buddy"
  | "teacher"
  | "writer"
  | "coder"
  | "researcher"
  | "astra";

export type FreeProviderId =
  | "pollinations"
  | "gemini-free"
  | "groq-free"
  | "openrouter-free";

export type ActiveTab = "chat" | "astra" | "image" | "video" | "gallery";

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

export interface MediaAsset {
  id: string;
  type: "image" | "video";
  prompt: string;
  enhancedPrompt?: string;
  url: string;
  thumbnailUrl?: string;
  style?: string;
  aspectRatio: "1:1" | "16:9" | "9:16" | "4:3";
  durationSeconds?: number;
  createdAt: string;
  scenes?: VideoScene[];
}

export interface VideoScene {
  index: number;
  visualPrompt: string;
  caption: string;
  motion: "zoom-in" | "zoom-out" | "pan-left" | "pan-right";
  imageUrl?: string;
}

export interface FreeProviderSettings {
  provider: FreeProviderId;
  geminiApiKey: string;
  groqApiKey: string;
  openrouterApiKey: string;
  hfToken: string;
  voiceRate: number;
  voicePitch: number;
  autoSpeak: boolean;
}

export const DEFAULT_SETTINGS: FreeProviderSettings = {
  provider: "pollinations",
  geminiApiKey: "",
  groqApiKey: "",
  openrouterApiKey: "",
  hfToken: "",
  voiceRate: 1.0,
  voicePitch: 1.0,
  autoSpeak: false,
};
