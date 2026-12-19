"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Sparkles,
  MessageSquare,
  Radio,
  Image as ImageIcon,
  Film,
  FolderHeart,
  Plus,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Copy,
  Check,
  Trash2,
  Cpu,
  Cloud,
  Menu,
  X,
  Download,
  Loader2,
  Square,
  BookOpen,
  Feather,
  Code2,
  Compass,
  Bot,
  ShieldCheck,
} from "lucide-react";
import {
  ActiveTab,
  BuddySettings,
  ChatMessage,
  Conversation,
  DEFAULT_SETTINGS,
  MediaAsset,
  PersonaId,
} from "@/lib/types";
import { getPersona, PERSONAS } from "@/lib/personas";
import {
  loadLocalConversations,
  loadLocalMediaAssets,
  loadSettings,
  saveLocalConversations,
  saveLocalMediaAssets,
  saveSettings,
  syncDeleteConversation,
  syncDeleteMediaAsset,
  syncLoadConversations,
  syncLoadMediaAssets,
  syncSaveMediaAsset,
  syncUpsertConversation,
} from "@/lib/storage";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  BrainLoadStatus,
  ensureLocalBrainLoaded,
  generateBuddyResponse,
  interruptLocalBrain,
  LOCAL_MODELS,
} from "@/lib/buddyBrain";
import {
  generateBuddyImageLocal,
  renderBuddyTenSecondVideo,
} from "@/lib/buddyVisualEngine";
import MarkdownRenderer from "./MarkdownRenderer";
import BuddyVoiceMode from "./BuddyVoiceMode";
import ImageStudio from "./ImageStudio";
import VideoStudio from "./VideoStudio";
import MediaGallery from "./MediaGallery";
import AuthSettingsModal from "./AuthSettingsModal";

function PersonaIcon({ id, className }: { id: PersonaId; className?: string }) {
  switch (id) {
    case "teacher":
      return <BookOpen className={className} />;
    case "writer":
      return <Feather className={className} />;
    case "coder":
      return <Code2 className={className} />;
    case "analyst":
      return <Compass className={className} />;
    case "voice":
      return <Radio className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

function detectMediaIntent(
  text: string
): { type: "image" | "video"; prompt: string } | null {
  const trimmed = text.trim();
  if (/^\/image\s+/i.test(trimmed)) {
    return { type: "image", prompt: trimmed.replace(/^\/image\s+/i, "").trim() };
  }
  if (/^\/video\s+/i.test(trimmed)) {
    return { type: "video", prompt: trimmed.replace(/^\/video\s+/i, "").trim() };
  }
  if (
    /^(generate|create|make|render)\s+(a\s+)?(10[\s-]?sec(?:ond)?s?\s+)?(ai\s+)?video\s+(of|about|showing|for)\s+/i.test(
      trimmed
    )
  ) {
    return {
      type: "video",
      prompt: trimmed.replace(
        /^(generate|create|make|render)\s+(a\s+)?(10[\s-]?sec(?:ond)?s?\s+)?(ai\s+)?video\s+(of|about|showing|for)\s+/i,
        ""
      ),
    };
  }
  if (
    /^(generate|create|draw|paint|make)\s+(an?\s+)?(ai\s+)?(image|picture|photo|illustration|artwork)\s+(of|showing|about|for)\s+/i.test(
      trimmed
    )
  ) {
    return {
      type: "image",
      prompt: trimmed.replace(
        /^(generate|create|draw|paint|make)\s+(an?\s+)?(ai\s+)?(image|picture|photo|illustration|artwork)\s+(of|showing|about|for)\s+/i,
        ""
      ),
    };
  }
  return null;
}

export default function BuddyWorkspace() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [persona, setPersona] = useState<PersonaId>("buddy");
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [settings, setSettings] = useState<BuddySettings>(DEFAULT_SETTINGS);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<"settings" | "account">("settings");
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [brainStatus, setBrainStatus] = useState<BrainLoadStatus>({
    state: "idle",
    modelId: null,
    progress: 0,
    text: "On-device neural brain ready to initialize",
  });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    setSettings(loadSettings());
    const localConvs = loadLocalConversations();
    setConversations(localConvs);
    if (localConvs[0]) {
      setActiveConvId(localConvs[0].id);
      setPersona(localConvs[0].persona);
    }
    setMediaAssets(loadLocalMediaAssets());

    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      supabase.auth.getUser().then(({ data }) => {
        if (data.user) {
          const u = { id: data.user.id, email: data.user.email || "User" };
          setUser(u);
          syncLoadConversations(u.id).then((synced) => {
            if (synced.length > 0) {
              setConversations(synced);
              setActiveConvId((prev) => prev || synced[0].id);
            }
          });
          syncLoadMediaAssets(u.id).then((syncedMedia) => {
            if (syncedMedia.length > 0) setMediaAssets(syncedMedia);
          });
        }
      });
    }
  }, []);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? null,
    [conversations, activeConvId]
  );

  const currentPersona = getPersona(persona);
  const currentModelSpec = useMemo(
    () =>
      LOCAL_MODELS.find((m) => m.id === settings.localModelId) ?? LOCAL_MODELS[1],
    [settings.localModelId]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConversation?.messages.length, isSending]);

  const persistConversations = useCallback(
    (next: Conversation[], updatedConv?: Conversation) => {
      setConversations(next);
      saveLocalConversations(next);
      if (updatedConv) {
        syncUpsertConversation(updatedConv, user?.id ?? null);
      }
    },
    [user?.id]
  );

  const handleAssetCreated = useCallback(
    (asset: MediaAsset) => {
      setMediaAssets((prev) => {
        const next = [asset, ...prev];
        saveLocalMediaAssets(next);
        return next;
      });
      syncSaveMediaAsset(asset, user?.id ?? null);
    },
    [user?.id]
  );

  const handleDeleteAsset = useCallback(
    (id: string) => {
      setMediaAssets((prev) => {
        const next = prev.filter((a) => a.id !== id);
        saveLocalMediaAssets(next);
        return next;
      });
      syncDeleteMediaAsset(id, user?.id ?? null);
    },
    [user?.id]
  );

  const handleNewChat = useCallback(
    (nextPersona?: PersonaId) => {
      const p = nextPersona ?? persona;
      setPersona(p);
      setActiveConvId(null);
      setActiveTab("chat");
      setSidebarOpen(false);
    },
    [persona]
  );

  const handleDeleteConversation = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = conversations.filter((c) => c.id !== id);
    setConversations(next);
    saveLocalConversations(next);
    syncDeleteConversation(id, user?.id ?? null);
    if (activeConvId === id) {
      setActiveConvId(next[0]?.id ?? null);
    }
  };

  const handleWarmupBrain = async () => {
    if (brainStatus.state === "loading" || brainStatus.state === "ready") return;
    try {
      await ensureLocalBrainLoaded(settings.localModelId, setBrainStatus);
    } catch {
      // status updated inside ensureLocalBrainLoaded
    }
  };

  const speakMessage = useCallback(
    (msgId: string, content: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      if (speakingMsgId === msgId) {
        window.speechSynthesis.cancel();
        setSpeakingMsgId(null);
        return;
      }
      window.speechSynthesis.cancel();
      const clean = content
        .replace(/```[\s\S]*?```/g, "Code block included.")
        .replace(/[#*_`>]/g, "")
        .trim();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = settings.voiceRate || 1.0;
      utter.pitch = settings.voicePitch || 1.0;
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /Natural|Aria|Jenny|Samantha|US English/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith("en"));
      if (preferred) utter.voice = preferred;
      utter.onend = () => setSpeakingMsgId(null);
      utter.onerror = () => setSpeakingMsgId(null);
      setSpeakingMsgId(msgId);
      window.speechSynthesis.speak(utter);
    },
    [settings.voicePitch, settings.voiceRate, speakingMsgId]
  );

  const toggleDictation = () => {
    if (isDictating) {
      recognitionRef.current?.stop();
      setIsDictating(false);
      return;
    }
    if (typeof window === "undefined") return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => Record<string, unknown> })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => Record<string, unknown> })
        .webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec() as {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
      onend: () => void;
      onerror: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.onresult = (ev) => {
      let text = "";
      for (let i = 0; i < ev.results.length; i++) {
        text += ev.results[i][0].transcript;
      }
      setInput(text);
    };
    rec.onend = () => setIsDictating(false);
    rec.onerror = () => setIsDictating(false);
    recognitionRef.current = rec;
    setIsDictating(true);
    rec.start();
  };

  const handleStopGeneration = async () => {
    abortRef.current?.abort();
    await interruptLocalBrain();
    setIsSending(false);
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || isSending) return;
    setInput("");
    setIsSending(true);

    const now = new Date().toISOString();
    let conv: Conversation;
    let convList = [...conversations];

    if (activeConversation) {
      conv = { ...activeConversation, messages: [...activeConversation.messages] };
    } else {
      conv = {
        id: crypto.randomUUID(),
        title: text.slice(0, 48) + (text.length > 48 ? "…" : ""),
        persona,
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      convList = [conv, ...convList];
      setActiveConvId(conv.id);
    }

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      persona,
      createdAt: now,
    };

    const assistantId = crypto.randomUUID();
    const mediaIntent = detectMediaIntent(text);

    const placeholderAssistant: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: mediaIntent
        ? mediaIntent.type === "image"
          ? `Rendering local image for **${mediaIntent.prompt}**...`
          : `Synthesizing 10-second HD video locally for **${mediaIntent.prompt}**...`
        : "",
      persona,
      createdAt: new Date().toISOString(),
      isStreaming: true,
    };

    conv.messages = [...conv.messages, userMsg, placeholderAssistant];
    conv.updatedAt = new Date().toISOString();
    convList = [conv, ...convList.filter((c) => c.id !== conv.id)];
    setConversations(convList);

    const updateAssistant = (patch: Partial<ChatMessage>, finalSave = false) => {
      setConversations((prev) => {
        const next = prev.map((c) => {
          if (c.id !== conv.id) return c;
          const updated: Conversation = {
            ...c,
            updatedAt: new Date().toISOString(),
            messages: c.messages.map((m) =>
              m.id === assistantId ? { ...m, ...patch } : m
            ),
          };
          if (finalSave) {
            syncUpsertConversation(updated, user?.id ?? null);
          }
          return updated;
        });
        saveLocalConversations(next);
        return next;
      });
    };

    try {
      // 100% Local Inline Image Generation
      if (mediaIntent?.type === "image") {
        const res = await generateBuddyImageLocal({
          prompt: mediaIntent.prompt,
          style: "cinematic",
          aspectRatio: "16:9",
          selfHostedSdUrl:
            settings.engineMode === "self-hosted" ? settings.selfHostedSdUrl : undefined,
        });

        const asset: MediaAsset = {
          id: crypto.randomUUID(),
          type: "image",
          prompt: mediaIntent.prompt,
          url: res.dataUrl,
          style: "cinematic",
          aspectRatio: "16:9",
          createdAt: new Date().toISOString(),
        };
        handleAssetCreated(asset);
        updateAssistant(
          {
            content: `Generated locally on your device for **“${mediaIntent.prompt}”**:`,
            mediaUrl: res.dataUrl,
            mediaType: "image",
            mediaPrompt: mediaIntent.prompt,
            isStreaming: false,
          },
          true
        );
        return;
      }

      // 100% Local Inline 10-Second Video Generation
      if (mediaIntent?.type === "video") {
        const rendered = await renderBuddyTenSecondVideo({
          prompt: mediaIntent.prompt,
          style: "cinematic",
          aspectRatio: "16:9",
          showCaptions: true,
          includeAmbientAudio: true,
          onProgress: (pct, label) => {
            updateAssistant({
              content: `**Buddy 10-Second Local Video Engine (${pct}%)**\n\n${label}`,
              isStreaming: true,
            });
          },
        });

        const asset: MediaAsset = {
          id: crypto.randomUUID(),
          type: "video",
          prompt: mediaIntent.prompt,
          url: rendered.blobUrl,
          thumbnailUrl: rendered.thumbnailUrl,
          style: "cinematic",
          aspectRatio: "16:9",
          durationSeconds: 10,
          scenes: rendered.scenes,
          createdAt: new Date().toISOString(),
        };
        handleAssetCreated(asset);
        updateAssistant(
          {
            content: `Your **10-second HD video** for **“${mediaIntent.prompt}”** was rendered 100% locally!`,
            mediaUrl: rendered.blobUrl,
            mediaType: "video",
            mediaPrompt: mediaIntent.prompt,
            isStreaming: false,
          },
          true
        );
        return;
      }

      // 100% On-Device Neural LLM Chat (zero third-party APIs)
      const controller = new AbortController();
      abortRef.current = controller;

      const historyPayload = conv.messages
        .filter((m) => m.id !== assistantId)
        .map((m) => ({ role: m.role, content: m.content }));

      const accumulated = await generateBuddyResponse({
        messages: historyPayload,
        persona,
        settings,
        signal: controller.signal,
        onLoadStatus: (st) => {
          setBrainStatus(st);
          if (st.state === "loading") {
            updateAssistant({
              content: `**Loading Buddy on-device neural weights (${st.progress}%)**\n\n${st.text}\n\n*First-time download caches locally in your browser so future chats run offline & privately.*`,
              isStreaming: true,
            });
          }
        },
        onChunk: (fullText) => {
          updateAssistant({ content: fullText, isStreaming: true });
        },
      });

      const finalContent =
        accumulated.trim() || "I'm ready whenever you are — ask me anything!";
      updateAssistant({ content: finalContent, isStreaming: false }, true);

      if (settings.autoSpeak) {
        speakMessage(assistantId, finalContent);
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        updateAssistant({ isStreaming: false }, true);
      } else {
        const msg = err instanceof Error ? err.message : "Something went wrong";
        updateAssistant(
          {
            content: `Local engine notice: ${msg}`,
            isStreaming: false,
          },
          true
        );
      }
    } finally {
      setIsSending(false);
      abortRef.current = null;
    }
  };

  const handleSaveVoiceTurn = useCallback(
    (userText: string, assistantText: string) => {
      const now = new Date().toISOString();
      const newConv: Conversation = {
        id: crypto.randomUUID(),
        title: `Voice: ${userText.slice(0, 38)}`,
        persona: "voice",
        messages: [
          {
            id: crypto.randomUUID(),
            role: "user",
            content: userText,
            persona: "voice",
            createdAt: now,
          },
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: assistantText,
            persona: "voice",
            createdAt: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      persistConversations([newConv, ...conversations], newConv);
    },
    [conversations, persistConversations]
  );

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
    badge?: string;
  }> = [
    { id: "chat", label: "Buddy Chat", icon: <MessageSquare className="h-4 w-4" /> },
    {
      id: "voice",
      label: "Buddy Voice",
      icon: <Radio className="h-4 w-4" />,
      badge: "Talk",
    },
    {
      id: "image",
      label: "Image Creator",
      icon: <ImageIcon className="h-4 w-4" />,
      badge: "Local",
    },
    {
      id: "video",
      label: "10s Video Creator",
      icon: <Film className="h-4 w-4" />,
      badge: "10s",
    },
    {
      id: "gallery",
      label: "Media Vault",
      icon: <FolderHeart className="h-4 w-4" />,
      badge: mediaAssets.length > 0 ? String(mediaAssets.length) : undefined,
    },
  ];

  const recentImages = useMemo(
    () => mediaAssets.filter((m) => m.type === "image"),
    [mediaAssets]
  );
  const recentVideos = useMemo(
    () => mediaAssets.filter((m) => m.type === "video"),
    [mediaAssets]
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#080a10] text-slate-100">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-white/8 bg-[#0b0e17]/95 backdrop-blur-xl transition-transform duration-300 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand */}
        <div className="flex items-center justify-between border-b border-white/8 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 via-indigo-500 to-fuchsia-500 shadow-lg shadow-indigo-500/25">
              <Sparkles className="h-4.5 w-4.5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-bold tracking-tight text-white">
                  Buddy
                </h1>
                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  Own AI
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                100% On-Device • Zero 3rd-Party APIs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-3.5 pt-3.5">
          <button
            type="button"
            onClick={() => handleNewChat()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-400/30 bg-gradient-to-r from-indigo-500/20 via-purple-500/20 to-sky-500/20 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-indigo-400/55 hover:brightness-110"
          >
            <Plus className="h-4 w-4" />
            New Conversation
          </button>
        </div>

        {/* Navigation */}
        <nav className="mt-4 space-y-1 px-3">
          <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
            Buddy Studios
          </p>
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                  active
                    ? "bg-white/[0.09] text-white shadow-sm ring-1 ring-white/10"
                    : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className={active ? "text-sky-400" : "text-slate-500"}>
                    {item.icon}
                  </span>
                  {item.label}
                </span>
                {item.badge && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                      active
                        ? "bg-sky-500/25 text-sky-200"
                        : "bg-white/[0.06] text-slate-400"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Recent Conversations */}
        <div className="mt-5 flex-1 overflow-y-auto px-3">
          <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
            Recent Chats
          </p>
          {conversations.length === 0 ? (
            <p className="px-2 py-3 text-xs text-slate-500">
              Start chatting with Buddy — everything stays private on your device.
            </p>
          ) : (
            <div className="space-y-1">
              {conversations.map((conv) => {
                const isSelected = activeConvId === conv.id && activeTab === "chat";
                return (
                  <div
                    key={conv.id}
                    onClick={() => {
                      setActiveConvId(conv.id);
                      setPersona(conv.persona);
                      setActiveTab("chat");
                      setSidebarOpen(false);
                    }}
                    className={`group flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-xs transition ${
                      isSelected
                        ? "border border-indigo-400/25 bg-indigo-500/15 text-white"
                        : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                    }`}
                  >
                    <span className="truncate pr-2">{conv.title}</span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteConversation(conv.id, e)}
                      className="rounded p-1 text-slate-500 opacity-0 transition hover:bg-rose-500/20 hover:text-rose-300 group-hover:opacity-100"
                      title="Delete conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Engine & Sync Footer */}
        <div className="space-y-2 border-t border-white/8 p-3">
          <button
            type="button"
            onClick={() => {
              setModalTab("account");
              setModalOpen(true);
            }}
            className="flex w-full items-center justify-between rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 text-xs transition hover:border-emerald-400/35 hover:bg-white/[0.06]"
          >
            <span className="flex items-center gap-2 truncate">
              <Cloud
                className={`h-4 w-4 shrink-0 ${
                  user ? "text-emerald-400" : "text-slate-400"
                }`}
              />
              <span className="truncate text-slate-200">
                {user
                  ? user.email
                  : isSupabaseConfigured()
                  ? "Sign in to Cloud Sync"
                  : "Local Vault • Supabase Ready"}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setModalTab("settings");
              setModalOpen(true);
            }}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs text-slate-400 transition hover:bg-white/[0.05] hover:text-white"
          >
            <span className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-sky-400" />
              Engine & Voice
            </span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
              {settings.engineMode === "self-hosted" ? "My Server" : "WebGPU"}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="relative flex flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between border-b border-white/8 bg-[#090c14]/85 px-4 py-3 backdrop-blur-xl sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/10 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            {activeTab === "chat" ? (
              <div className="flex items-center gap-2 overflow-x-auto">
                {PERSONAS.filter((p) => p.id !== "voice").map((p) => {
                  const selected = persona === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPersona(p.id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                        selected
                          ? "bg-white text-slate-950 shadow-sm"
                          : "border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08] hover:text-white"
                      }`}
                    >
                      <PersonaIcon id={p.id} className="h-3.5 w-3.5" />
                      <span>{p.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sparkles className="h-4 w-4 text-sky-400" />
                <span>
                  {activeTab === "voice"
                    ? "Buddy Live Voice"
                    : activeTab === "image"
                    ? "Buddy Image Creator"
                    : activeTab === "video"
                    ? "Buddy 10-Second Video Creator"
                    : "Media Vault"}
                </span>
              </div>
            )}
          </div>

          <div className="hidden items-center gap-2 sm:flex">
            {settings.engineMode === "browser-webgpu" && (
              <button
                type="button"
                onClick={handleWarmupBrain}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  brainStatus.state === "ready"
                    ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                    : brainStatus.state === "loading"
                    ? "border-indigo-400/35 bg-indigo-500/15 text-indigo-200"
                    : "border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                }`}
              >
                {brainStatus.state === "loading" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading Brain {brainStatus.progress}%
                  </>
                ) : brainStatus.state === "ready" ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    On-Device Ready
                  </>
                ) : (
                  <>
                    <Cpu className="h-3.5 w-3.5 text-sky-400" />
                    Load Local Brain
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab("voice")}
              className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
            >
              <Radio className="h-3.5 w-3.5" />
              Buddy Voice
            </button>
          </div>
        </header>

        {/* Live Neural Weight Load Bar */}
        {brainStatus.state === "loading" && (
          <div className="border-b border-indigo-500/20 bg-indigo-950/40 px-6 py-2">
            <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 text-xs">
              <span className="truncate text-indigo-200">{brainStatus.text}</span>
              <span className="shrink-0 font-mono text-sky-300">
                {brainStatus.progress}%
              </span>
            </div>
            <div className="mx-auto mt-1.5 h-1.5 max-w-4xl overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-fuchsia-400 transition-all duration-300"
                style={{ width: `${brainStatus.progress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-hidden">
          {activeTab === "voice" ? (
            <BuddyVoiceMode
              settings={settings}
              onBrainStatusChange={setBrainStatus}
              onSaveTurnToChat={handleSaveVoiceTurn}
            />
          ) : activeTab === "image" ? (
            <ImageStudio
              settings={settings}
              onAssetCreated={handleAssetCreated}
              recentImages={recentImages}
            />
          ) : activeTab === "video" ? (
            <VideoStudio
              onAssetCreated={handleAssetCreated}
              recentVideos={recentVideos}
            />
          ) : activeTab === "gallery" ? (
            <MediaGallery
              assets={mediaAssets}
              onDelete={handleDeleteAsset}
              onOpenStudio={(t) => setActiveTab(t)}
            />
          ) : (
            <div className="flex h-full flex-col">
              <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
                {!activeConversation || activeConversation.messages.length === 0 ? (
                  <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-center py-6 text-center">
                    <div
                      className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl shadow-2xl"
                      style={{
                        background: `linear-gradient(135deg, ${currentPersona.accentFrom}, ${currentPersona.accentTo})`,
                      }}
                    >
                      <PersonaIcon id={currentPersona.id} className="h-8 w-8 text-white" />
                    </div>
                    <h2 className="bg-gradient-to-r from-white via-sky-100 to-indigo-200 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl">
                      Hello, I’m Buddy
                    </h2>
                    <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-slate-400">
                      {currentPersona.tagline}. Powered by{" "}
                      <span className="text-sky-300 font-medium">
                        {settings.engineMode === "self-hosted"
                          ? `your local server (${settings.selfHostedLlmModel})`
                          : currentModelSpec.label}
                      </span>{" "}
                      — 100% independent, private, with zero third-party AI APIs.
                    </p>

                    <div className="mt-6 flex flex-wrap justify-center gap-2">
                      {settings.engineMode === "browser-webgpu" &&
                        brainStatus.state !== "ready" && (
                          <button
                            type="button"
                            onClick={handleWarmupBrain}
                            disabled={brainStatus.state === "loading"}
                            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-60"
                          >
                            {brainStatus.state === "loading" ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Cpu className="h-3.5 w-3.5" />
                            )}
                            {brainStatus.state === "loading"
                              ? `Loading Neural Weights (${brainStatus.progress}%)`
                              : "Load Buddy On-Device Brain"}
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => setActiveTab("voice")}
                        className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-4 py-2 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
                      >
                        <Radio className="h-3.5 w-3.5" />
                        Talk with Buddy Voice
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab("image")}
                        className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/25 bg-fuchsia-500/10 px-4 py-2 text-xs font-medium text-fuchsia-200 transition hover:bg-fuchsia-500/20"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        Create Local Image
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab("video")}
                        className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/10 px-4 py-2 text-xs font-medium text-sky-200 transition hover:bg-sky-500/20"
                      >
                        <Film className="h-3.5 w-3.5" />
                        Generate 10s Video
                      </button>
                    </div>

                    <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                      {currentPersona.starters.map((starter) => (
                        <button
                          key={starter}
                          type="button"
                          onClick={() => sendMessage(starter)}
                          className="group rounded-2xl border border-white/8 bg-white/[0.025] p-4 text-left text-xs leading-relaxed text-slate-300 transition hover:border-indigo-400/40 hover:bg-white/[0.06] hover:text-white"
                        >
                          <span className="line-clamp-2">{starter}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto max-w-3xl space-y-6 pb-4">
                    {activeConversation.messages.map((msg) => {
                      const isUser = msg.role === "user";
                      return (
                        <div
                          key={msg.id}
                          className={`flex gap-3.5 ${isUser ? "justify-end" : "justify-start"}`}
                        >
                          {!isUser && (
                            <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 via-indigo-500 to-fuchsia-500 shadow-md shadow-indigo-500/20">
                              <Bot className="h-4 w-4 text-white" />
                            </div>
                          )}

                          <div
                            className={`max-w-[88%] ${
                              isUser
                                ? "rounded-2xl rounded-tr-sm border border-indigo-400/25 bg-indigo-500/20 px-4 py-3 text-[15px] leading-relaxed text-white"
                                : "flex-1 space-y-3"
                            }`}
                          >
                            {isUser ? (
                              <p className="whitespace-pre-wrap">{msg.content}</p>
                            ) : (
                              <>
                                <div className="rounded-2xl border border-white/8 bg-white/[0.025] px-4 py-3.5">
                                  {msg.content ? (
                                    <MarkdownRenderer content={msg.content} />
                                  ) : (
                                    <div className="flex items-center gap-2 text-xs text-slate-400">
                                      <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                                      Buddy is thinking on your device...
                                    </div>
                                  )}

                                  {msg.mediaType === "image" && msg.mediaUrl && (
                                    <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-black/40">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={msg.mediaUrl}
                                        alt={msg.mediaPrompt || "Generated image"}
                                        className="max-h-[420px] w-full object-contain"
                                      />
                                      <div className="flex items-center justify-end border-t border-white/8 px-3 py-2">
                                        <a
                                          href={msg.mediaUrl}
                                          download={`buddy-image-${msg.id.slice(0, 6)}.jpg`}
                                          className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-xs text-white hover:bg-white/20"
                                        >
                                          <Download className="h-3.5 w-3.5" />
                                          Download
                                        </a>
                                      </div>
                                    </div>
                                  )}

                                  {msg.mediaType === "video" && msg.mediaUrl && (
                                    <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-black">
                                      <video
                                        src={msg.mediaUrl}
                                        controls
                                        autoPlay
                                        loop
                                        playsInline
                                        className="max-h-[400px] w-full"
                                      />
                                      <div className="flex items-center justify-end border-t border-white/10 px-3 py-2">
                                        <a
                                          href={msg.mediaUrl}
                                          download={`buddy-10s-video-${msg.id.slice(0, 6)}.webm`}
                                          className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-xs text-white hover:bg-white/20"
                                        >
                                          <Download className="h-3.5 w-3.5" />
                                          Download 10s Video
                                        </a>
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {!msg.isStreaming && msg.content && (
                                  <div className="flex items-center gap-1 px-1">
                                    <button
                                      type="button"
                                      onClick={() => speakMessage(msg.id, msg.content)}
                                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-400 transition hover:bg-white/[0.06] hover:text-cyan-300"
                                    >
                                      {speakingMsgId === msg.id ? (
                                        <>
                                          <VolumeX className="h-3.5 w-3.5 text-cyan-300" />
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
                                        setCopiedMsgId(msg.id);
                                        setTimeout(() => setCopiedMsgId(null), 1600);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
                                    >
                                      {copiedMsgId === msg.id ? (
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
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>

              {/* Composer */}
              <div className="border-t border-white/8 bg-[#080a10]/90 px-4 py-3.5 backdrop-blur-xl sm:px-8">
                <div className="mx-auto max-w-3xl">
                  <div className="flex items-end gap-2 rounded-2xl border border-white/12 bg-[#101422] p-2 shadow-xl focus-within:border-indigo-400/50">
                    <button
                      type="button"
                      onClick={toggleDictation}
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
                        isDictating
                          ? "animate-pulse bg-rose-500 text-white"
                          : "text-slate-400 hover:bg-white/10 hover:text-cyan-300"
                      }`}
                      title="Voice dictation"
                    >
                      {isDictating ? (
                        <MicOff className="h-4.5 w-4.5" />
                      ) : (
                        <Mic className="h-4.5 w-4.5" />
                      )}
                    </button>

                    <textarea
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          sendMessage();
                        }
                      }}
                      rows={1}
                      placeholder={`Ask ${currentPersona.name} anything, or type /image or /video...`}
                      className="max-h-36 flex-1 resize-none bg-transparent py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                    />

                    {isSending ? (
                      <button
                        type="button"
                        onClick={handleStopGeneration}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-300 transition hover:bg-rose-500/30"
                        title="Stop generating"
                      >
                        <Square className="h-4 w-4 fill-current" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => sendMessage()}
                        disabled={!input.trim()}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-md shadow-indigo-500/25 transition hover:brightness-110 disabled:opacity-35"
                        title="Send message"
                      >
                        <Send className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <div className="mt-2 flex items-center justify-between px-1 text-[11px] text-slate-500">
                    <span>
                      Try <code className="text-fuchsia-300">/image aurora forest</code> or{" "}
                      <code className="text-sky-300">/video neon cyber city</code>
                    </span>
                    <span className="hidden sm:inline">
                      100% On-Device Open-Source Stack • Zero External AI APIs
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      <AuthSettingsModal
        open={modalOpen}
        initialTab={modalTab}
        settings={settings}
        userEmail={user?.email ?? null}
        onClose={() => setModalOpen(false)}
        onSaveSettings={(next) => {
          setSettings(next);
          saveSettings(next);
        }}
        onAuthChange={(nextUser) => {
          setUser(nextUser);
          if (nextUser) {
            syncLoadConversations(nextUser.id).then(setConversations);
            syncLoadMediaAssets(nextUser.id).then(setMediaAssets);
          }
        }}
      />
    </div>
  );
}
