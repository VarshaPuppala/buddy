export type PersonalityId =
  | "friendly"
  | "professional"
  | "witty"
  | "teacher"
  | "concise";

export type AnswerLength = "short" | "balanced" | "detailed";
export type ReadAloudMode = "when_speaking" | "always" | "never";
export type ThemeMode = "dark" | "light";

export interface WeatherCardData {
  kind: "weather";
  location: string;
  tempC: string;
  tempF: string;
  feelsLikeC: string;
  condition: string;
  humidity: string;
  windKmph: string;
}

export interface PhotoCardItem {
  title: string;
  imageUrl: string;
  pageUrl: string;
}

export interface PhotosCardData {
  kind: "photos";
  query: string;
  photos: PhotoCardItem[];
}

export interface ReminderCardData {
  kind: "reminder";
  id: string;
  label: string;
  minutes: number;
  triggerAt: number;
}

export interface LinkCardData {
  kind: "link";
  title: string;
  subtitle: string;
  url: string;
}

export type RichCard =
  | WeatherCardData
  | PhotosCardData
  | ReminderCardData
  | LinkCardData;

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  imageDataUrl?: string;
  cards?: RichCard[];
  createdAt: string;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: string;
}

export interface ActiveReminder {
  id: string;
  label: string;
  triggerAt: number;
  fired: boolean;
}

export interface BuddySettings {
  personality: PersonalityId;
  answerLength: AnswerLength;
  language: string;
  voiceURI: string;
  voiceRate: number;
  voicePitch: number;
  readAloud: ReadAloudMode;
  handsFree: boolean;
  autoInterrupt: boolean;
  silenceSeconds: number;
  theme: ThemeMode;
  reduceMotion: boolean;
  apiKey: string;
}

export const DEFAULT_SETTINGS: BuddySettings = {
  personality: "friendly",
  answerLength: "balanced",
  language: "en-US",
  voiceURI: "",
  voiceRate: 1.05,
  voicePitch: 1.0,
  readAloud: "when_speaking",
  handsFree: true,
  autoInterrupt: true,
  silenceSeconds: 1.8,
  theme: "dark",
  reduceMotion: false,
  apiKey: "",
};

export const LANGUAGES: Array<{ code: string; label: string }> = [
  { code: "en-US", label: "English (US)" },
  { code: "en-IN", label: "English (India)" },
  { code: "en-GB", label: "English (UK)" },
  { code: "te-IN", label: "Telugu (తెలుగు)" },
  { code: "hi-IN", label: "Hindi (हिन्दी)" },
  { code: "ta-IN", label: "Tamil (தமிழ்)" },
  { code: "kn-IN", label: "Kannada (ಕನ್ನಡ)" },
  { code: "mr-IN", label: "Marathi (मराठी)" },
  { code: "bn-IN", label: "Bengali (বাংলা)" },
  { code: "es-ES", label: "Spanish" },
  { code: "fr-FR", label: "French" },
  { code: "de-DE", label: "German" },
  { code: "it-IT", label: "Italian" },
  { code: "pt-BR", label: "Portuguese (BR)" },
  { code: "ja-JP", label: "Japanese" },
  { code: "ko-KR", label: "Korean" },
  { code: "zh-CN", label: "Chinese" },
  { code: "ar-SA", label: "Arabic" },
];
