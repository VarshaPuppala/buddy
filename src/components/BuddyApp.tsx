"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Search,
  Settings,
  Mic,
  MicOff,
  AudioLines,
  ArrowUp,
  Square,
  Paperclip,
  PanelLeft,
  X,
  Trash2,
  Volume2,
  VolumeX,
  Copy,
  Check,
  CloudSun,
  Image as ImageIcon,
  Globe,
  BookOpen,
  Bell,
  ExternalLink,
  Sun,
  Moon,
} from "lucide-react";
import {
  ActiveReminder,
  BuddySettings,
  ChatThread,
  DEFAULT_SETTINGS,
  Message,
  RichCard,
} from "@/lib/types";
import SimpleMarkdown from "./SimpleMarkdown";
import VoiceOverlay, { VoicePhase } from "./VoiceOverlay";
import SettingsDrawer from "./SettingsDrawer";

const THREADS_KEY = "buddy_v3_threads";
const SETTINGS_KEY = "buddy_v3_settings";

const QUICK_PROMPTS = [
  {
    icon: "weather",
    text: "What's the weather in Hyderabad right now?",
  },
  {
    icon: "photo",
    text: "Show me photos of the Northern Lights",
  },
  {
    icon: "web",
    text: "What are the latest breakthroughs in AI?",
  },
  {
    icon: "book",
    text: "Explain quantum computing like I am 12",
  },
  {
    icon: "bell",
    text: "Remind me in 5 minutes to take a short break",
  },
  {
    icon: "link",
    text: "Play lofi study music on YouTube",
  },
];

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

function getSpeechRecCtor(): (new () => SpeechRecLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecLike;
    webkitSpeechRecognition?: new () => SpeechRecLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning.";
  if (hr < 17) return "Good afternoon.";
  return "Good evening.";
}

function PromptIcon({ type }: { type: string }) {
  const cls = "h-4 w-4 text-orange-400";
  switch (type) {
    case "weather":
      return <CloudSun className={cls} />;
    case "photo":
      return <ImageIcon className={cls} />;
    case "web":
      return <Globe className={cls} />;
    case "book":
      return <BookOpen className={cls} />;
    case "bell":
      return <Bell className={cls} />;
    default:
      return <ExternalLink className={cls} />;
  }
}

function playReminderChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      g.gain.setValueAtTime(0.001, now + idx * 0.14);
      g.gain.linearRampToValueAtTime(0.12, now + idx * 0.14 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.5);
    });
  } catch {
    // ignore
  }
}

export default function BuddyApp() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawer, setMobileDrawer] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [settings, setSettings] = useState<BuddySettings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [healthInfo, setHealthInfo] = useState<{
    status: string;
    configured?: boolean;
    model?: string;
    tools: string;
  } | null>(null);

  const [input, setInput] = useState("");
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusLabel, setStatusLabel] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [isDictating, setIsDictating] = useState(false);
  const [greeting, setGreeting] = useState("Hello.");

  // Reminders
  const [reminders, setReminders] = useState<ActiveReminder[]>([]);
  const [firedAlert, setFiredAlert] = useState<string | null>(null);

  // Voice Conversation Mode
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voicePhase, setVoicePhase] = useState<VoicePhase>("idle");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [voiceReplyCaption, setVoiceReplyCaption] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const dictateRecRef = useRef<SpeechRecLike | null>(null);

  // Voice refs
  const voiceOpenRef = useRef(false);
  const voicePhaseRef = useRef<VoicePhase>("idle");
  const voiceRecRef = useRef<SpeechRecLike | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spokenBufferRef = useRef("");
  const settingsRef = useRef(settings);

  // Streaming sentence-by-sentence TTS queue refs
  const ttsBufferRef = useRef("");
  const ttsActiveCountRef = useRef(0);
  const speakStartTimeRef = useRef(0);
  const bargeHoldRef = useRef(0);
  const vadStreamRef = useRef<MediaStream | null>(null);
  const vadCtxRef = useRef<AudioContext | null>(null);
  const vadRafRef = useRef<number | null>(null);

  const startVoiceListenRef = useRef<() => void>(() => {});
  const interruptVoiceRef = useRef<() => void>(() => {});
  const sendMessageRef = useRef<(text?: string, fromVoice?: boolean) => Promise<void>>(
    async () => {}
  );

  useEffect(() => {
    voiceOpenRef.current = voiceOpen;
  }, [voiceOpen]);
  useEffect(() => {
    voicePhaseRef.current = voicePhase;
  }, [voicePhase]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Hydrate persisted state + health check
  useEffect(() => {
    setGreeting(getTimeGreeting());
    try {
      const savedThreads = localStorage.getItem(THREADS_KEY);
      if (savedThreads) {
        const parsed = JSON.parse(savedThreads) as ChatThread[];
        setThreads(parsed);
        if (parsed[0]) setActiveId(parsed[0].id);
      }
      const savedSettings = localStorage.getItem(SETTINGS_KEY);
      if (savedSettings) {
        setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(savedSettings) });
      }
    } catch {
      // ignore
    }

    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setHealthInfo(d))
      .catch(() => {});
  }, []);

  // Reminder ticker
  useEffect(() => {
    if (reminders.length === 0) return;
    const id = setInterval(() => {
      const now = Date.now();
      setReminders((prev) =>
        prev.map((rem) => {
          if (!rem.fired && rem.triggerAt <= now) {
            playReminderChime();
            setFiredAlert(`Reminder: ${rem.label}`);
            return { ...rem, fired: true };
          }
          return rem;
        })
      );
    }, 1000);
    return () => clearInterval(id);
  }, [reminders.length]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeId) ?? null,
    [threads, activeId]
  );

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [searchQuery, threads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeThread?.messages.length, isStreaming]);

  const persistThreads = useCallback((next: ChatThread[]) => {
    setThreads(next);
    try {
      localStorage.setItem(THREADS_KEY, JSON.stringify(next.slice(0, 40)));
    } catch {
      // ignore
    }
  }, []);

  const updateSettings = useCallback((next: BuddySettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  // Stop VAD mic monitor
  const stopVad = useCallback(() => {
    if (vadRafRef.current) {
      cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    if (vadStreamRef.current) {
      vadStreamRef.current.getTracks().forEach((t) => t.stop());
      vadStreamRef.current = null;
    }
    if (vadCtxRef.current) {
      vadCtxRef.current.close().catch(() => {});
      vadCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  // Echo-cancelled Web Audio VAD for live bar reactivity + hands-free barge-in
  const ensureVad = useCallback(async () => {
    if (vadStreamRef.current || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      vadStreamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      vadCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      const data = new Float32Array(analyser.fftSize);

      const loop = () => {
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const rms = Math.sqrt(sum / data.length);
        setMicLevel(Math.min(1, rms * 6.5));

        const now = performance.now();
        if (
          voiceOpenRef.current &&
          settingsRef.current.autoInterrupt &&
          voicePhaseRef.current === "speaking" &&
          now - speakStartTimeRef.current > 500
        ) {
          if (rms > 0.085) {
            bargeHoldRef.current += 1;
            if (bargeHoldRef.current >= 9) {
              bargeHoldRef.current = 0;
              interruptVoiceRef.current();
            }
          } else {
            bargeHoldRef.current = Math.max(0, bargeHoldRef.current - 1);
          }
        } else {
          bargeHoldRef.current = 0;
        }
        vadRafRef.current = requestAnimationFrame(loop);
      };
      vadRafRef.current = requestAnimationFrame(loop);
    } catch {
      // ignore if user blocks audio stream
    }
  }, []);

  const stopSpeech = useCallback(() => {
    ttsBufferRef.current = "";
    ttsActiveCountRef.current = 0;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  }, []);

  const enqueueSpeechSentence = useCallback(
    (sentence: string, isVoiceSession: boolean) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const clean = sentence
        .replace(/```[\s\S]*?```/g, "I included a code snippet.")
        .replace(/[#*_`>]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!clean) return;

      const utter = new SpeechSynthesisUtterance(clean);
      const s = settingsRef.current;
      utter.lang = s.language || "en-US";
      utter.rate = s.voiceRate || 1.05;
      utter.pitch = s.voicePitch || 1.0;

      const voices = window.speechSynthesis.getVoices();
      const chosen =
        (s.voiceURI ? voices.find((v) => v.voiceURI === s.voiceURI) : null) ||
        voices.find((v) => v.lang.toLowerCase() === s.language.toLowerCase()) ||
        voices.find((v) => /Natural|Google US English|Aria|Samantha/i.test(v.name)) ||
        voices[0];
      if (chosen) utter.voice = chosen;

      ttsActiveCountRef.current += 1;
      utter.onstart = () => {
        if (isVoiceSession && voiceOpenRef.current) {
          if (voicePhaseRef.current !== "speaking") {
            speakStartTimeRef.current = performance.now();
            bargeHoldRef.current = 0;
          }
          setVoicePhase("speaking");
        }
      };
      utter.onend = () => {
        ttsActiveCountRef.current = Math.max(0, ttsActiveCountRef.current - 1);
        if (
          ttsActiveCountRef.current === 0 &&
          isVoiceSession &&
          voiceOpenRef.current &&
          voicePhaseRef.current === "speaking"
        ) {
          setVoicePhase("idle");
          if (settingsRef.current.handsFree) {
            setTimeout(() => {
              if (voiceOpenRef.current) startVoiceListenRef.current();
            }, 260);
          }
        }
      };
      utter.onerror = () => {
        ttsActiveCountRef.current = Math.max(0, ttsActiveCountRef.current - 1);
      };

      window.speechSynthesis.speak(utter);
    },
    []
  );

  // Patient continuous listening with configurable silence timer
  const finalizeVoiceTurn = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    const spoken = spokenBufferRef.current.trim();
    spokenBufferRef.current = "";
    try {
      voiceRecRef.current?.stop();
    } catch {
      // ignore
    }
    if (spoken && voiceOpenRef.current) {
      setLiveTranscript(spoken);
      setVoicePhase("thinking");
      sendMessageRef.current(spoken, true);
    }
  }, []);

  const startVoiceListen = useCallback(() => {
    setVoiceError(null);
    const Ctor = getSpeechRecCtor();
    if (!Ctor) {
      setVoiceError("Voice conversation requires Chrome or Edge browser.");
      setVoicePhase("idle");
      return;
    }

    stopSpeech();
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    try {
      voiceRecRef.current?.abort?.();
    } catch {
      // ignore
    }

    ensureVad();
    spokenBufferRef.current = "";
    setLiveTranscript("");

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = settingsRef.current.language || "en-US";

    rec.onstart = () => setVoicePhase("listening");

    rec.onresult = (ev) => {
      let full = "";
      for (let i = 0; i < ev.results.length; i++) {
        full += ev.results[i][0].transcript;
      }
      const cleaned = full.trim();
      spokenBufferRef.current = cleaned;
      setLiveTranscript(cleaned);

      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      if (cleaned) {
        const waitMs = Math.max(
          1000,
          Math.round((settingsRef.current.silenceSeconds || 1.8) * 1000)
        );
        silenceTimerRef.current = setTimeout(() => {
          finalizeVoiceTurn();
        }, waitMs);
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === "no-speech" || ev.error === "aborted") return;
      setVoiceError(`Microphone error: ${ev.error}. Please allow microphone permission.`);
      setVoicePhase("idle");
    };

    rec.onend = () => {
      if (!voiceOpenRef.current) return;
      if (voicePhaseRef.current === "listening") {
        if (spokenBufferRef.current.trim()) {
          finalizeVoiceTurn();
        } else {
          setTimeout(() => {
            if (voiceOpenRef.current && voicePhaseRef.current === "listening") {
              startVoiceListenRef.current();
            }
          }, 220);
        }
      }
    };

    voiceRecRef.current = rec;
    try {
      rec.start();
    } catch {
      // ignore
    }
  }, [ensureVad, finalizeVoiceTurn, stopSpeech]);

  const interruptVoiceAndListen = useCallback(() => {
    abortRef.current?.abort();
    stopSpeech();
    setVoicePhase("listening");
    setTimeout(() => {
      if (voiceOpenRef.current) startVoiceListenRef.current();
    }, 90);
  }, [stopSpeech]);

  const openVoiceMode = useCallback(() => {
    setVoiceOpen(true);
    voiceOpenRef.current = true;
    setVoiceReplyCaption("");
    setLiveTranscript("");
    setVoiceError(null);
    setTimeout(() => startVoiceListenRef.current(), 100);
  }, []);

  const closeVoiceMode = useCallback(() => {
    setVoiceOpen(false);
    voiceOpenRef.current = false;
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    abortRef.current?.abort();
    stopSpeech();
    try {
      voiceRecRef.current?.abort?.();
    } catch {
      // ignore
    }
    stopVad();
    setVoicePhase("idle");
    setLiveTranscript("");
  }, [stopSpeech, stopVad]);

  useEffect(() => {
    startVoiceListenRef.current = startVoiceListen;
    interruptVoiceRef.current = interruptVoiceAndListen;
  }, [interruptVoiceAndListen, startVoiceListen]);

  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();
    stopSpeech();
    setActiveId(null);
    setInput("");
    setAttachedImage(null);
    setMobileDrawer(false);
    inputRef.current?.focus();
  }, [stopSpeech]);

  const toggleInlineDictation = useCallback(() => {
    if (isDictating) {
      dictateRecRef.current?.stop();
      setIsDictating(false);
      return;
    }
    const Ctor = getSpeechRecCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = settingsRef.current.language || "en-US";
    rec.onresult = (ev) => {
      let full = "";
      for (let i = 0; i < ev.results.length; i++) {
        full += ev.results[i][0].transcript;
      }
      setInput(full.trim());
    };
    rec.onend = () => setIsDictating(false);
    rec.onerror = () => setIsDictating(false);
    dictateRecRef.current = rec;
    setIsDictating(true);
    rec.start();
  }, [isDictating]);

  // Global keyboard shortcuts (Ctrl+J, Ctrl+M, Ctrl+Shift+O, Ctrl+,, /, Esc, Space)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        if (voiceOpenRef.current) closeVoiceMode();
        else openVoiceMode();
      } else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleInlineDictation();
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        handleNewChat();
      } else if (e.ctrlKey && e.key === ",") {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      } else if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        !voiceOpenRef.current
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === "Escape") {
        if (voiceOpenRef.current) closeVoiceMode();
        else if (settingsOpen) setSettingsOpen(false);
        else {
          abortRef.current?.abort();
          stopSpeech();
        }
      } else if (e.code === "Space" && voiceOpenRef.current) {
        e.preventDefault();
        if (voicePhaseRef.current === "speaking" || voicePhaseRef.current === "thinking") {
          interruptVoiceRef.current();
        } else if (voicePhaseRef.current === "listening" && spokenBufferRef.current.trim()) {
          finalizeVoiceTurn();
        } else {
          startVoiceListenRef.current();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    closeVoiceMode,
    finalizeVoiceTurn,
    handleNewChat,
    openVoiceMode,
    settingsOpen,
    stopSpeech,
    toggleInlineDictation,
  ]);

  useEffect(() => {
    return () => {
      stopVad();
      stopSpeech();
    };
  }, [stopSpeech, stopVad]);

  const sendMessage = useCallback(
    async (textOverride?: string, fromVoice = false) => {
      const text = (textOverride ?? input).trim();
      const imageForTurn = fromVoice ? undefined : attachedImage || undefined;
      if ((!text && !imageForTurn) || isStreaming) return;

      if (!fromVoice) {
        setInput("");
        setAttachedImage(null);
      }

      stopSpeech();
      setIsStreaming(true);
      setStatusLabel("Thinking…");

      const now = new Date().toISOString();
      let thread: ChatThread;
      let nextList = [...threads];

      if (activeThread) {
        thread = { ...activeThread, messages: [...activeThread.messages] };
      } else {
        const titleBase = text || "Image conversation";
        thread = {
          id: crypto.randomUUID(),
          title: titleBase.slice(0, 44) + (titleBase.length > 44 ? "…" : ""),
          messages: [],
          updatedAt: now,
        };
        nextList = [thread, ...nextList];
        setActiveId(thread.id);
      }

      const userMsg: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content: text || "What is in this image?",
        imageDataUrl: imageForTurn,
        createdAt: now,
      };
      const assistantId = crypto.randomUUID();
      const assistantMsg: Message = {
        id: assistantId,
        role: "assistant",
        content: "",
        cards: [],
        createdAt: now,
      };

      thread.messages = [...thread.messages, userMsg, assistantMsg];
      thread.updatedAt = now;
      nextList = [thread, ...nextList.filter((t) => t.id !== thread.id)];
      persistThreads(nextList);

      const patchAssistant = (content: string, cards?: RichCard[]) => {
        setThreads((prev) => {
          const updated = prev.map((t) =>
            t.id === thread.id
              ? {
                  ...t,
                  updatedAt: new Date().toISOString(),
                  messages: t.messages.map((m) =>
                    m.id === assistantId
                      ? { ...m, content, cards: cards ?? m.cards }
                      : m
                  ),
                }
              : t
          );
          try {
            localStorage.setItem(THREADS_KEY, JSON.stringify(updated.slice(0, 40)));
          } catch {
            // ignore
          }
          return updated;
        });
      };

      const shouldSpeak =
        (fromVoice && settingsRef.current.readAloud !== "never") ||
        settingsRef.current.readAloud === "always";

      ttsBufferRef.current = "";
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const history = thread.messages
          .filter((m) => m.id !== assistantId)
          .map((m) => ({
            role: m.role,
            content: m.content,
            imageDataUrl: m.imageDataUrl,
          }));

        const nowDate = new Date();
        const timeZone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const localDateTime = `${nowDate.toLocaleDateString("en-US", {
          timeZone,
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        })}, ${nowDate.toLocaleTimeString("en-US", {
          timeZone,
          hour: "2-digit",
          minute: "2-digit",
        })}`;

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            messages: history,
            voiceMode: fromVoice,
            personality: settingsRef.current.personality,
            answerLength: settingsRef.current.answerLength,
            language: settingsRef.current.language,
            apiKey: settingsRef.current.apiKey,
            timeZone,
            localDateTime,
          }),
        });

        if (!res.ok || !res.body) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || "Could not reach Buddy right now.");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let lineBuffer = "";
        let accumulatedText = "";
        let collectedCards: RichCard[] = [];

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          lineBuffer += decoder.decode(value, { stream: true });
          const lines = lineBuffer.split("\n");
          lineBuffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const trimmed = rawLine.trim();
            if (!trimmed) continue;
            try {
              const evt = JSON.parse(trimmed) as {
                type: string;
                text?: string;
                delta?: string;
                card?: RichCard;
                error?: string;
                systemPrompt?: string;
                fallbackText?: string;
                retryAfter?: number;
              };

              if (evt.type === "status" && evt.text) {
                setStatusLabel(evt.text);
              } else if (evt.type === "card" && evt.card) {
                collectedCards = [...collectedCards, evt.card];
                patchAssistant(accumulatedText, collectedCards);
                if (evt.card.kind === "reminder") {
                  const rem = evt.card;
                  setReminders((prev) => [
                    ...prev,
                    {
                      id: rem.id,
                      label: rem.label,
                      triggerAt: rem.triggerAt,
                      fired: false,
                    },
                  ]);
                }
              } else if (evt.type === "text" && evt.delta) {
                accumulatedText += evt.delta;
                patchAssistant(accumulatedText, collectedCards);
                if (fromVoice) setVoiceReplyCaption(accumulatedText);

                // Stream sentence-by-sentence to speech synthesis for low-latency voice replies
                if (shouldSpeak) {
                  ttsBufferRef.current += evt.delta;
                  const match = ttsBufferRef.current.match(/^([\s\S]*?[.!?])(?:\s+|$)/);
                  if (match && match[1].trim().length >= 12) {
                    const sentence = match[1].trim();
                    ttsBufferRef.current = ttsBufferRef.current.slice(match[0].length);
                    enqueueSpeechSentence(sentence, fromVoice);
                  }
                }
              } else if (evt.type === "client_fallback") {
                // Server hit Vercel shared-IP cooldown: try direct browser call (uses user's own IP!)
                let directReply = "";
                try {
                  const directRes = await fetch("https://text.pollinations.ai/openai", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    signal: controller.signal,
                    body: JSON.stringify({
                      model: "openai",
                      messages: [
                        ...(evt.systemPrompt
                          ? [{ role: "system", content: evt.systemPrompt }]
                          : []),
                        ...history.slice(-10).map((m) => ({
                          role: m.role,
                          content: m.content,
                        })),
                      ],
                      temperature: 0.7,
                    }),
                  });
                  if (directRes.ok) {
                    const directData = await directRes.json();
                    directReply =
                      String(directData?.choices?.[0]?.message?.content || "").trim();
                  }
                } catch {
                  // ignore direct network/cooldown failure
                }

                const resolved =
                  directReply ||
                  evt.fallbackText?.trim() ||
                  `The free AI limit is cooling down right now${
                    evt.retryAfter ? ` (${evt.retryAfter}s)` : ""
                  }. Open Settings and paste a free Google Gemini or Groq API key for instant, unlimited replies anytime.`;

                accumulatedText = resolved;
                patchAssistant(resolved, collectedCards);
                if (fromVoice) setVoiceReplyCaption(resolved);
                if (shouldSpeak) enqueueSpeechSentence(resolved, fromVoice);
              } else if (evt.type === "error" && evt.error) {
                throw new Error(evt.error);
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && !parseErr.message.includes("JSON")) {
                throw parseErr;
              }
            }
          }
        }

        // Flush any remaining trailing text to speech
        if (shouldSpeak && ttsBufferRef.current.trim()) {
          enqueueSpeechSentence(ttsBufferRef.current.trim(), fromVoice);
          ttsBufferRef.current = "";
        }

        if (!accumulatedText.trim() && collectedCards.length === 0) {
          patchAssistant("I'm ready — ask me anything!");
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          const msg = err instanceof Error ? err.message : "Something went wrong.";
          patchAssistant(msg);
          if (fromVoice && voiceOpenRef.current) {
            setVoiceError(msg);
            setVoicePhase("idle");
          }
        }
      } finally {
        setIsStreaming(false);
        setStatusLabel("");
        abortRef.current = null;
      }
    },
    [
      activeThread,
      attachedImage,
      enqueueSpeechSentence,
      input,
      isStreaming,
      persistThreads,
      stopSpeech,
      threads,
    ]
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  const handleImageFile = (file: File | null | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setAttachedImage(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleReadMessage = (msg: Message) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingMsgId === msg.id) {
      stopSpeech();
      return;
    }
    stopSpeech();
    setSpeakingMsgId(msg.id);
    enqueueSpeechSentence(msg.content, false);
  };

  const handleExportChats = () => {
    const blob = new Blob([JSON.stringify(threads, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `buddy-chats-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAllChats = () => {
    persistThreads([]);
    setActiveId(null);
  };

  const activePendingReminders = reminders.filter((r) => !r.fired);
  const hasMessages = Boolean(activeThread && activeThread.messages.length > 0);
  const isLight = settings.theme === "light";

  return (
    <div
      className={`flex h-screen w-full overflow-hidden bg-[var(--bg-base)] text-[var(--text-primary)] ${
        isLight ? "theme-light" : ""
      } ${settings.reduceMotion ? "reduce-motion" : ""}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        handleImageFile(e.dataTransfer.files?.[0]);
      }}
    >
      {/* Mobile Sidebar Backdrop */}
      {mobileDrawer && (
        <div
          className="fixed inset-0 z-30 bg-black/55 backdrop-blur-sm md:hidden"
          onClick={() => setMobileDrawer(false)}
        />
      )}

      {/* Left Conversations Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-all duration-200 md:static ${
          mobileDrawer ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } ${sidebarOpen ? "md:w-72" : "md:w-0 md:overflow-hidden md:border-r-0"}`}
      >
        <div className="space-y-2.5 p-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleNewChat}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-3.5 py-2.5 text-xs font-semibold text-stone-950 shadow-md shadow-orange-500/20 transition hover:brightness-105"
            >
              <Plus className="h-4 w-4" />
              New chat
            </button>
            <button
              type="button"
              onClick={() => setMobileDrawer(false)}
              className="rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)] md:hidden"
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-8.5 pr-3 text-xs placeholder:text-[var(--text-muted)] focus:border-orange-500/60 focus:outline-none"
            />
          </div>
        </div>

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto px-2.5 pb-4">
          {filteredThreads.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-[var(--text-muted)]">
              {searchQuery ? "No matching chats." : "Your conversations will appear here."}
            </p>
          ) : (
            <div className="space-y-1">
              {filteredThreads.map((t) => {
                const selected = t.id === activeId;
                return (
                  <div
                    key={t.id}
                    onClick={() => {
                      setActiveId(t.id);
                      setMobileDrawer(false);
                    }}
                    className={`group flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-xs transition ${
                      selected
                        ? "bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)] ring-1 ring-orange-500/35"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="truncate pr-2">{t.title}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = threads.filter((x) => x.id !== t.id);
                        persistThreads(next);
                        if (activeId === t.id) setActiveId(next[0]?.id ?? null);
                      }}
                      className="rounded p-1 text-[var(--text-muted)] opacity-0 transition hover:text-rose-400 group-hover:opacity-100"
                      title="Delete chat"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sidebar Footer */}
        <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] px-4 py-3.5">
          <div className="flex h-8 w-8 items-center justify-center gap-0.5 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 shadow-sm">
            <span className="h-2.5 w-0.5 rounded-full bg-stone-950" />
            <span className="h-4 w-0.5 rounded-full bg-stone-950" />
            <span className="h-2.5 w-0.5 rounded-full bg-stone-950" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold leading-tight">Buddy</p>
            <p className="truncate text-[11px] text-[var(--text-muted)]">
              Personal voice assistant
            </p>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <main className="relative flex flex-1 flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top_right,_rgba(249,115,22,0.08),_transparent_48%),radial-gradient(ellipse_at_bottom_left,_rgba(16,185,129,0.06),_transparent_48%)]">
        {/* Reminder Triggered Toast */}
        {firedAlert && (
          <div className="absolute right-5 top-16 z-30 flex items-center gap-3 rounded-2xl border border-amber-400/40 bg-[#1e1a16] px-4 py-3 text-xs text-amber-100 shadow-2xl">
            <Bell className="h-4 w-4 text-amber-400" />
            <span className="font-medium">{firedAlert}</span>
            <button
              type="button"
              onClick={() => setFiredAlert(null)}
              className="rounded p-1 text-stone-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Top Header */}
        <header className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 768) setMobileDrawer(true);
                else setSidebarOpen((v) => !v);
              }}
              className="rounded-xl p-2 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              title="Toggle conversations"
            >
              <PanelLeft className="h-4.5 w-4.5" />
            </button>

            <span className="text-base font-bold tracking-tight">Buddy</span>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-500">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {isStreaming ? statusLabel || "Thinking…" : "Ready"}
            </span>

            {healthInfo && !healthInfo.configured && !settings.apiKey && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="hidden items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-medium text-amber-300 transition hover:bg-amber-500/20 sm:inline-flex"
              >
                Add free Gemini key for full memory
              </button>
            )}

            {activePendingReminders.length > 0 && (
              <span className="hidden items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-400 sm:inline-flex">
                <Bell className="h-3 w-3" />
                {activePendingReminders.length} reminder
                {activePendingReminders.length > 1 ? "s" : ""}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  ...settings,
                  theme: settings.theme === "dark" ? "light" : "dark",
                })
              }
              className="rounded-xl p-2 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              title="Toggle light/dark theme"
            >
              {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={openVoiceMode}
              className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/35 bg-orange-500/12 px-3.5 py-1.5 text-xs font-semibold text-orange-400 transition hover:bg-orange-500 hover:text-stone-950"
            >
              <AudioLines className="h-3.5 w-3.5" />
              Voice
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              className="rounded-xl p-2 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              title="New chat (Ctrl+Shift+O)"
            >
              <Plus className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-xl p-2 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              title="Settings (Ctrl+,)"
            >
              <Settings className="h-4.5 w-4.5" />
            </button>
          </div>
        </header>

        {/* Scrollable Chat / Hero Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6">
          {!hasMessages ? (
            <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-center py-10 text-center">
              {/* Distinct 5-Bar Warm Sunset Acoustic Emblem */}
              <button
                type="button"
                onClick={openVoiceMode}
                className="group relative mb-6 flex h-20 w-20 items-center justify-center rounded-3xl border border-orange-500/25 bg-[var(--bg-surface)] shadow-xl transition hover:scale-105 hover:border-orange-500/55"
                title="Start voice conversation"
              >
                <span className="pointer-events-none absolute -inset-3 rounded-full bg-orange-500/15 blur-xl transition group-hover:bg-orange-500/25" />
                <div className="relative flex items-center gap-1.5">
                  {[20, 34, 46, 30, 18].map((h, i) => (
                    <span
                      key={i}
                      className="buddy-bar-idle w-1.5 rounded-full bg-gradient-to-t from-orange-500 via-amber-400 to-yellow-200"
                      style={{
                        height: `${h}px`,
                        animationDelay: `${i * 150}ms`,
                      }}
                    />
                  ))}
                </div>
              </button>

              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                <span>{greeting}</span>{" "}
                <span className="bg-gradient-to-r from-orange-400 via-amber-400 to-emerald-400 bg-clip-text text-transparent">
                  How can I help?
                </span>
              </h1>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-[var(--text-secondary)]">
                Ask anything by typing or talking. Buddy waits patiently until you finish speaking, checks live weather, finds photos, sets reminders, and answers across every topic.
              </p>

              <button
                type="button"
                onClick={openVoiceMode}
                className="mt-6 inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-orange-500 via-amber-500 to-orange-400 px-5 py-2.5 text-sm font-semibold text-stone-950 shadow-lg shadow-orange-500/25 transition hover:brightness-105"
              >
                <AudioLines className="h-4 w-4" />
                <span>Start a voice conversation</span>
                <kbd className="rounded-md bg-black/15 px-1.5 py-0.5 font-mono text-[11px] font-medium">
                  Ctrl J
                </kbd>
              </button>

              {/* 6 Quick-Prompt Cards */}
              <div className="mt-9 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q.text}
                    type="button"
                    onClick={() => sendMessage(q.text)}
                    className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-left text-xs leading-relaxed text-[var(--text-secondary)] transition hover:border-orange-500/40 hover:text-[var(--text-primary)]"
                  >
                    <span className="mt-0.5 shrink-0">
                      <PromptIcon type={q.icon} />
                    </span>
                    <span>{q.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6 py-6">
              {activeThread?.messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={`flex gap-3.5 ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    {!isUser && (
                      <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center gap-0.5 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500">
                        <span className="h-2 w-0.5 rounded-full bg-stone-950" />
                        <span className="h-3.5 w-0.5 rounded-full bg-stone-950" />
                        <span className="h-2 w-0.5 rounded-full bg-stone-950" />
                      </div>
                    )}

                    <div
                      className={
                        isUser
                          ? "max-w-[82%] space-y-2 rounded-3xl rounded-tr-md bg-gradient-to-br from-orange-500 to-amber-600 px-4 py-3 text-[15px] leading-relaxed text-stone-950 font-medium shadow-md"
                          : "min-w-0 flex-1 space-y-3"
                      }
                    >
                      {msg.imageDataUrl && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={msg.imageDataUrl}
                          alt="Attached"
                          className="max-h-56 rounded-2xl border border-black/15 object-cover"
                        />
                      )}

                      {isUser ? (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      ) : (
                        <>
                          {/* Rich Tool Cards (Weather, Photos, Reminders, YouTube Links) */}
                          {msg.cards && msg.cards.length > 0 && (
                            <div className="space-y-2.5">
                              {msg.cards.map((card, cIdx) => {
                                if (card.kind === "weather") {
                                  return (
                                    <div
                                      key={cIdx}
                                      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-orange-500/25 bg-[var(--bg-surface)] p-4"
                                    >
                                      <div>
                                        <p className="text-xs font-medium text-orange-400">
                                          Live Weather
                                        </p>
                                        <p className="text-base font-bold">
                                          {card.location}
                                        </p>
                                        <p className="text-xs text-[var(--text-secondary)]">
                                          {card.condition} · Feels like {card.feelsLikeC}°C
                                        </p>
                                      </div>
                                      <div className="text-right">
                                        <p className="text-3xl font-bold text-amber-400">
                                          {card.tempC}°C
                                        </p>
                                        <p className="text-[11px] text-[var(--text-muted)]">
                                          Humidity {card.humidity} · Wind {card.windKmph}
                                        </p>
                                      </div>
                                    </div>
                                  );
                                }
                                if (card.kind === "photos") {
                                  return (
                                    <div
                                      key={cIdx}
                                      className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                                    >
                                      {card.photos.map((ph, pIdx) => (
                                        <a
                                          key={pIdx}
                                          href={ph.pageUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="group overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                                        >
                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                          <img
                                            src={ph.imageUrl}
                                            alt={ph.title}
                                            className="aspect-square w-full object-cover transition duration-300 group-hover:scale-105"
                                          />
                                          <p className="truncate px-2 py-1.5 text-[11px] text-[var(--text-secondary)]">
                                            {ph.title}
                                          </p>
                                        </a>
                                      ))}
                                    </div>
                                  );
                                }
                                if (card.kind === "reminder") {
                                  return (
                                    <div
                                      key={cIdx}
                                      className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs"
                                    >
                                      <Bell className="h-4 w-4 shrink-0 text-emerald-400" />
                                      <div>
                                        <p className="font-semibold text-emerald-300">
                                          Reminder Scheduled
                                        </p>
                                        <p className="text-[var(--text-secondary)]">
                                          “{card.label}” · at{" "}
                                          {new Date(card.triggerAt).toLocaleTimeString([], {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                          })}
                                        </p>
                                      </div>
                                    </div>
                                  );
                                }
                                return (
                                  <a
                                    key={cIdx}
                                    href={card.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="flex items-center justify-between rounded-2xl border border-orange-500/30 bg-[var(--bg-surface)] px-4 py-3 text-xs transition hover:border-orange-500"
                                  >
                                    <div>
                                      <p className="font-semibold">{card.title}</p>
                                      <p className="text-[var(--text-muted)]">
                                        {card.subtitle}
                                      </p>
                                    </div>
                                    <ExternalLink className="h-4 w-4 text-orange-400" />
                                  </a>
                                );
                              })}
                            </div>
                          )}

                          {/* Text Reply */}
                          {msg.content ? (
                            <SimpleMarkdown content={msg.content} />
                          ) : (
                            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                              <span className="h-2 w-2 animate-pulse rounded-full bg-orange-400" />
                              {statusLabel || "Thinking…"}
                            </div>
                          )}

                          {/* Message Action Row */}
                          {msg.content && !isStreaming && (
                            <div className="flex items-center gap-1 pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleReadMessage(msg)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--text-muted)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                              >
                                {speakingMsgId === msg.id ? (
                                  <>
                                    <VolumeX className="h-3.5 w-3.5 text-orange-400" />
                                    Stop
                                  </>
                                ) : (
                                  <>
                                    <Volume2 className="h-3.5 w-3.5" />
                                    Listen
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(msg.content);
                                  setCopiedId(msg.id);
                                  setTimeout(() => setCopiedId(null), 1500);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--text-muted)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                              >
                                {copiedId === msg.id ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Bottom Composer Bar */}
        <div className="px-4 pb-4 pt-2 sm:px-6">
          <div className="mx-auto max-w-3xl">
            {attachedImage && (
              <div className="mb-2 inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 pr-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={attachedImage}
                  alt="Preview"
                  className="h-11 w-11 rounded-lg object-cover"
                />
                <span className="text-xs text-[var(--text-secondary)]">
                  Image attached
                </span>
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  className="rounded p-1 text-[var(--text-muted)] hover:text-rose-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-1.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 shadow-lg focus-within:border-orange-500/50">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageFile(e.target.files?.[0])}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                title="Attach an image"
              >
                <Paperclip className="h-4 w-4" />
              </button>

              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={(e) => {
                  const file = Array.from(e.clipboardData.items)
                    .find((i) => i.type.startsWith("image/"))
                    ?.getAsFile();
                  if (file) handleImageFile(file);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                rows={1}
                placeholder="Message Buddy…"
                className="max-h-36 flex-1 resize-none bg-transparent py-2 text-[15px] placeholder:text-[var(--text-muted)] focus:outline-none"
              />

              <button
                type="button"
                onClick={toggleInlineDictation}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                  isDictating
                    ? "bg-emerald-500 text-stone-950"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                }`}
                title="Speak your message (Ctrl+M)"
              >
                {isDictating ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </button>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => {
                    abortRef.current?.abort();
                    stopSpeech();
                    setIsStreaming(false);
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-500 text-stone-950 transition hover:brightness-110"
                  title="Stop generating"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => sendMessage()}
                  disabled={!input.trim() && !attachedImage}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-amber-500 text-stone-950 transition hover:brightness-110 disabled:opacity-30"
                  title="Send message"
                >
                  <ArrowUp className="h-4.5 w-4.5" />
                </button>
              )}
            </div>

            <div className="mt-2 hidden items-center justify-center gap-3 text-[11px] text-[var(--text-muted)] sm:flex">
              <span>Enter send</span>
              <span>·</span>
              <span>Shift + Enter new line</span>
              <span>·</span>
              <span>Ctrl + M dictate</span>
              <span>·</span>
              <span>Ctrl + J voice call</span>
              <span>·</span>
              <span>Paste or drop images</span>
            </div>
          </div>
        </div>
      </main>

      {/* Full-Screen Voice Conversation Overlay */}
      <VoiceOverlay
        open={voiceOpen}
        phase={voicePhase}
        micLevel={micLevel}
        liveTranscript={liveTranscript}
        replyCaption={voiceReplyCaption}
        statusNote={statusLabel}
        error={voiceError}
        reduceMotion={settings.reduceMotion}
        onStartListen={startVoiceListen}
        onInterruptAndListen={interruptVoiceAndListen}
        onReplyNow={finalizeVoiceTurn}
        onClose={closeVoiceMode}
      />

      {/* Slide-Over Settings Drawer */}
      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        healthInfo={healthInfo}
        onChange={updateSettings}
        onExportChats={handleExportChats}
        onDeleteAllChats={handleDeleteAllChats}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
