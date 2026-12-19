"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  RotateCcw,
  Send,
  Radio,
  Square,
} from "lucide-react";
import { FreeProviderSettings, PersonaId } from "@/lib/types";
import { PERSONAS } from "@/lib/personas";
import { streamFreeChatResponse } from "@/lib/freeClientChat";

interface AstraVoiceModeProps {
  settings: FreeProviderSettings;
  onSaveTurnToChat?: (userText: string, assistantText: string) => void;
}

interface VoiceTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

export default function AstraVoiceMode({
  settings,
  onSaveTurnToChat,
}: AstraVoiceModeProps) {
  const [status, setStatus] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [continuousMode, setContinuousMode] = useState(true);
  const [muted, setMuted] = useState(false);
  const [persona, setPersona] = useState<PersonaId>("astra");
  const [typedInput, setTypedInput] = useState("");
  const [speechSupported, setSpeechSupported] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const turnsRef = useRef<VoiceTurn[]>([]);
  const continuousRef = useRef(continuousMode);
  const mutedRef = useRef(muted);
  const personaRef = useRef(persona);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    continuousRef.current = continuousMode;
  }, [continuousMode]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    personaRef.current = persona;
  }, [persona]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const SR =
        (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown })
          .webkitSpeechRecognition;
      if (!SR) setSpeechSupported(false);
    }
    return () => {
      try {
        recognitionRef.current?.stop();
        window.speechSynthesis?.cancel();
      } catch {
        // ignore cleanup errors
      }
    };
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setStatus("idle");
  }, []);

  const startListeningRef = useRef<() => void>(() => {});

  const speakText = useCallback(
    (text: string) => {
      if (mutedRef.current || typeof window === "undefined" || !("speechSynthesis" in window)) {
        setStatus("idle");
        return;
      }

      window.speechSynthesis.cancel();
      // Strip markdown formatting for crisp natural spoken voice
      const clean = text
        .replace(/```[\s\S]*?```/g, "Here is the code I prepared for you.")
        .replace(/[#*_`>]/g, "")
        .replace(/\s+/g, " ")
        .trim();

      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = settings.voiceRate || 1.0;
      utter.pitch = settings.voicePitch || 1.0;

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /Google US English|Natural|Aria|Jenny|Samantha/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith("en")) ||
        voices[0];
      if (preferred) utter.voice = preferred;

      utter.onstart = () => setStatus("speaking");
      utter.onend = () => {
        setStatus("idle");
        if (continuousRef.current && speechSupported) {
          setTimeout(() => startListeningRef.current(), 320);
        }
      };
      utter.onerror = () => setStatus("idle");

      window.speechSynthesis.speak(utter);
    },
    [settings.voicePitch, settings.voiceRate, speechSupported]
  );

  const sendVoiceMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      setErrorMsg(null);
      setLiveTranscript("");
      const userTurn: VoiceTurn = {
        id: crypto.randomUUID(),
        role: "user",
        text: trimmed,
      };
      const updated = [...turnsRef.current, userTurn];
      setTurns(updated);
      setStatus("thinking");

      try {
        const assistantId = crypto.randomUUID();
        setTurns((prev) => [...prev, { id: assistantId, role: "assistant", text: "" }]);

        const fullReply = await streamFreeChatResponse({
          messages: updated.map((t) => ({ role: t.role, content: t.text })),
          persona: personaRef.current,
          settings,
          onChunk: (snapshot) => {
            setTurns((prev) =>
              prev.map((t) => (t.id === assistantId ? { ...t, text: snapshot } : t))
            );
          },
        });

        if (fullReply.trim()) {
          onSaveTurnToChat?.(trimmed, fullReply.trim());
          speakText(fullReply.trim());
        } else {
          setStatus("idle");
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not get voice reply");
        setStatus("idle");
      }
    },
    [onSaveTurnToChat, settings, speakText]
  );

  const startListening = useCallback(() => {
    setErrorMsg(null);
    if (typeof window === "undefined") return;

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setSpeechSupported(false);
      setErrorMsg("Browser microphone speech recognition is unavailable here—use Chrome/Edge or type below.");
      return;
    }

    try {
      window.speechSynthesis?.cancel();
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }

    const recognition = new SpeechRec();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    let finalSpoken = "";

    recognition.onstart = () => {
      setStatus("listening");
      setLiveTranscript("");
    };

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalSpoken += res[0].transcript + " ";
        } else {
          interim += res[0].transcript;
        }
      }
      setLiveTranscript((finalSpoken + interim).trim());
    };

    recognition.onerror = (ev) => {
      if (ev.error !== "no-speech" && ev.error !== "aborted") {
        setErrorMsg(`Microphone error: ${ev.error}. Check mic permissions.`);
      }
      setStatus("idle");
    };

    recognition.onend = () => {
      const captured = finalSpoken.trim();
      if (captured) {
        sendVoiceMessage(captured);
      } else {
        setStatus((prev) => (prev === "listening" ? "idle" : prev));
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [sendVoiceMessage]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  const handleOrbClick = () => {
    if (status === "listening") {
      recognitionRef.current?.stop();
      setStatus("idle");
    } else if (status === "speaking") {
      stopSpeaking();
    } else if (status === "idle") {
      startListening();
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.12),_transparent_55%),radial-gradient(ellipse_at_bottom,_rgba(168,85,247,0.10),_transparent_55%)]">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-purple-500 shadow-lg shadow-cyan-500/20">
            <Radio className="h-4.5 w-4.5 text-white" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Astra Live Voice</h2>
            <p className="text-xs text-slate-400">
              Talk naturally out loud — Buddy listens & speaks back like Gemini Live
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={persona}
            onChange={(e) => setPersona(e.target.value as PersonaId)}
            className="rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-cyan-400/60"
          >
            {PERSONAS.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#0f1320]">
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setContinuousMode((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              continuousMode
                ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
                : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-white"
            }`}
          >
            Auto-Listen: {continuousMode ? "ON" : "OFF"}
          </button>

          <button
            type="button"
            onClick={() => {
              setMuted((m) => !m);
              if (!muted) stopSpeaking();
            }}
            className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
            title={muted ? "Unmute Buddy voice" : "Mute Buddy voice"}
          >
            {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-cyan-300" />}
          </button>

          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              setTurns([]);
              setLiveTranscript("");
            }}
            className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
            title="Clear voice session"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Orb & Transcript Area */}
      <div className="flex flex-1 flex-col items-center justify-between overflow-y-auto px-6 py-8">
        {/* Interactive Astra Orb */}
        <div className="flex flex-col items-center">
          <button
            type="button"
            onClick={handleOrbClick}
            className="group relative flex h-48 w-48 items-center justify-center rounded-full focus:outline-none sm:h-56 sm:w-56"
            aria-label="Toggle Astra Live Voice"
          >
            {/* Outer ambient rings */}
            <span
              className={`absolute inset-0 rounded-full bg-gradient-to-tr from-cyan-400 via-indigo-500 to-fuchsia-500 opacity-30 blur-2xl transition duration-500 ${
                status === "listening"
                  ? "scale-125 opacity-60"
                  : status === "speaking"
                  ? "scale-120 opacity-70"
                  : "group-hover:scale-110 group-hover:opacity-45"
              }`}
            />
            {/* Core glowing orb */}
            <span
              className={`relative flex h-40 w-40 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_30%,_#67e8f9,_#6366f1_48%,_#a855f7_82%,_#1e1b4b)] shadow-2xl transition-all sm:h-44 sm:w-44 ${
                status === "listening"
                  ? "animate-astra-listen"
                  : status === "speaking"
                  ? "animate-astra-speak"
                  : "animate-astra-breathe"
              }`}
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/25 backdrop-blur-md">
                {status === "listening" ? (
                  <Mic className="h-7 w-7 text-cyan-200" />
                ) : status === "speaking" ? (
                  <Square className="h-6 w-6 fill-white text-white" />
                ) : status === "thinking" ? (
                  <Sparkles className="h-7 w-7 animate-spin text-indigo-100" />
                ) : (
                  <Mic className="h-7 w-7 text-white/90" />
                )}
              </span>
            </span>
          </button>

          <div className="mt-6 text-center">
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-cyan-300/90">
              {status === "listening"
                ? "Listening to you..."
                : status === "thinking"
                ? "Buddy is thinking..."
                : status === "speaking"
                ? "Buddy is speaking (tap orb to interrupt)"
                : "Tap the orb to start talking"}
            </p>
            {liveTranscript && (
              <p className="mt-3 max-w-xl rounded-xl border border-cyan-400/20 bg-cyan-500/10 px-4 py-2 text-sm text-cyan-100">
                “{liveTranscript}”
              </p>
            )}
            {errorMsg && (
              <p className="mt-3 max-w-lg rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
                {errorMsg}
              </p>
            )}
          </div>
        </div>

        {/* Live Transcript Feed */}
        <div className="mt-8 w-full max-w-2xl space-y-3">
          {turns.length === 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                "Teach me something fascinating about black holes",
                "Help me practice an interview answer for a developer role",
                "Give me a 30-second pep talk to stay focused today",
                "Explain how neural networks learn in plain English",
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendVoiceMessage(prompt)}
                  className="rounded-xl border border-white/8 bg-white/[0.03] px-4 py-3 text-left text-xs text-slate-300 transition hover:border-cyan-400/35 hover:bg-white/[0.06] hover:text-white"
                >
                  “{prompt}”
                </button>
              ))}
            </div>
          ) : (
            <div className="max-h-60 space-y-2.5 overflow-y-auto rounded-2xl border border-white/8 bg-black/25 p-4 backdrop-blur-md">
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex ${turn.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      turn.role === "user"
                        ? "bg-indigo-500/25 text-indigo-50 border border-indigo-400/25"
                        : "bg-white/[0.06] text-slate-100 border border-white/8"
                    }`}
                  >
                    {turn.text || "..."}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Fallback text composer for voice mode */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!typedInput.trim()) return;
            const text = typedInput;
            setTypedInput("");
            sendVoiceMessage(text);
          }}
          className="mt-6 flex w-full max-w-2xl items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2 backdrop-blur-md"
        >
          <button
            type="button"
            onClick={handleOrbClick}
            disabled={!speechSupported}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
              status === "listening"
                ? "bg-rose-500 text-white"
                : "bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 disabled:opacity-40"
            }`}
            title={speechSupported ? "Speak into microphone" : "Speech recognition not supported in this browser"}
          >
            {status === "listening" ? <MicOff className="h-4.5 w-4.5" /> : <Mic className="h-4.5 w-4.5" />}
          </button>
          <input
            type="text"
            value={typedInput}
            onChange={(e) => setTypedInput(e.target.value)}
            placeholder="Or type to speak with Astra Voice..."
            className="flex-1 bg-transparent px-2 text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!typedInput.trim() || status === "thinking"}
            className="flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
