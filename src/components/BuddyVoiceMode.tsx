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
  Hand,
} from "lucide-react";
import { BuddySettings, PersonaId } from "@/lib/types";
import { PERSONAS } from "@/lib/personas";
import {
  BrainLoadStatus,
  generateBuddyResponse,
  interruptLocalBrain,
} from "@/lib/buddyBrain";

interface BuddyVoiceModeProps {
  settings: BuddySettings;
  onBrainStatusChange?: (status: BrainLoadStatus) => void;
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
  abort?: () => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

export default function BuddyVoiceMode({
  settings,
  onBrainStatusChange,
  onSaveTurnToChat,
}: BuddyVoiceModeProps) {
  const [status, setStatus] = useState<
    "idle" | "listening" | "thinking" | "speaking"
  >("idle");
  const [sessionActive, setSessionActive] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [bargeInEnabled, setBargeInEnabled] = useState(true);
  const [sensitivity, setSensitivity] = useState(0.08); // RMS threshold for interrupting speech
  const [micLevel, setMicLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [persona, setPersona] = useState<PersonaId>("voice");
  const [typedInput, setTypedInput] = useState("");
  const [speechSupported, setSpeechSupported] = useState(true);
  const [loadBanner, setLoadBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const turnsRef = useRef<VoiceTurn[]>([]);
  const statusRef = useRef(status);
  const sessionActiveRef = useRef(sessionActive);
  const bargeInRef = useRef(bargeInEnabled);
  const sensitivityRef = useRef(sensitivity);
  const mutedRef = useRef(muted);
  const personaRef = useRef(persona);
  const abortCtrlRef = useRef<AbortController | null>(null);

  // Echo-cancelled Web Audio VAD refs (detects when user speaks while Buddy is talking)
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const speakingStartedAtRef = useRef<number>(0);
  const voiceHoldFramesRef = useRef<number>(0);

  const startListeningRef = useRef<() => void>(() => {});
  const interruptAndListenRef = useRef<() => void>(() => {});

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    sessionActiveRef.current = sessionActive;
  }, [sessionActive]);
  useEffect(() => {
    bargeInRef.current = bargeInEnabled;
  }, [bargeInEnabled]);
  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  useEffect(() => {
    personaRef.current = persona;
  }, [persona]);

  // Stop VAD mic monitor
  const stopMicMonitor = useCallback(() => {
    if (vadRafRef.current) {
      cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  // Start echo-cancelled Web Audio VAD monitor so talking interrupts Buddy immediately
  const ensureMicMonitor = useCallback(async () => {
    if (audioStreamRef.current || typeof navigator === "undefined" || !navigator.mediaDevices) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      audioStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.4;
      source.connect(analyser);

      const data = new Float32Array(analyser.fftSize);

      const pollVad = () => {
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          sum += data[i] * data[i];
        }
        const rms = Math.sqrt(sum / data.length);
        setMicLevel(Math.min(1, rms * 6));

        // Barge-In detection: if user speaks while Buddy is speaking (after 450ms grace so speaker onset doesn't self-trigger)
        const now = performance.now();
        if (
          sessionActiveRef.current &&
          bargeInRef.current &&
          statusRef.current === "speaking" &&
          now - speakingStartedAtRef.current > 450
        ) {
          if (rms > sensitivityRef.current) {
            voiceHoldFramesRef.current += 1;
            // ~9 animation frames (~150ms) of sustained user speech = genuine barge-in
            if (voiceHoldFramesRef.current >= 9) {
              voiceHoldFramesRef.current = 0;
              interruptAndListenRef.current();
            }
          } else {
            voiceHoldFramesRef.current = Math.max(0, voiceHoldFramesRef.current - 1);
          }
        } else {
          voiceHoldFramesRef.current = 0;
        }

        vadRafRef.current = requestAnimationFrame(pollVad);
      };

      vadRafRef.current = requestAnimationFrame(pollVad);
    } catch {
      // Mic permission denied or unavailable; Spacebar & tap interrupt still work
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const SR =
        (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown })
          .webkitSpeechRecognition;
      if (!SR) setSpeechSupported(false);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === "Space" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        if (statusRef.current === "speaking" || statusRef.current === "thinking") {
          e.preventDefault();
          interruptAndListenRef.current();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      try {
        recognitionRef.current?.stop();
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
      stopMicMonitor();
    };
  }, [stopMicMonitor]);

  const stopAllVoice = useCallback(async () => {
    setSessionActive(false);
    abortCtrlRef.current?.abort();
    await interruptLocalBrain();
    try {
      recognitionRef.current?.abort?.();
      recognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    stopMicMonitor();
    setStatus("idle");
  }, [stopMicMonitor]);

  const speakText = useCallback(
    (text: string) => {
      if (
        mutedRef.current ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window)
      ) {
        setStatus("idle");
        if (sessionActiveRef.current) {
          setTimeout(() => startListeningRef.current(), 250);
        }
        return;
      }

      window.speechSynthesis.cancel();
      const clean = text
        .replace(/```[\s\S]*?```/g, "I included a code snippet on screen.")
        .replace(/[#*_`>]/g, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!clean) {
        setStatus("idle");
        return;
      }

      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = settings.voiceRate || 1.0;
      utter.pitch = settings.voicePitch || 1.0;

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /Natural|Aria|Jenny|Samantha|US English/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith("en")) ||
        voices[0];
      if (preferred) utter.voice = preferred;

      utter.onstart = () => {
        speakingStartedAtRef.current = performance.now();
        voiceHoldFramesRef.current = 0;
        setStatus("speaking");
      };
      utter.onend = () => {
        if (statusRef.current === "speaking") {
          setStatus("idle");
          if (sessionActiveRef.current && speechSupported) {
            setTimeout(() => startListeningRef.current(), 220);
          }
        }
      };
      utter.onerror = () => {
        if (statusRef.current === "speaking") {
          setStatus("idle");
        }
      };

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

      const controller = new AbortController();
      abortCtrlRef.current = controller;

      try {
        const assistantId = crypto.randomUUID();
        setTurns((prev) => [...prev, { id: assistantId, role: "assistant", text: "" }]);

        const fullReply = await generateBuddyResponse({
          messages: updated.map((t) => ({ role: t.role, content: t.text })),
          persona: personaRef.current,
          settings,
          signal: controller.signal,
          onLoadStatus: (st) => {
            onBrainStatusChange?.(st);
            if (st.state === "loading") {
              setLoadBanner(`${st.text} (${st.progress}%)`);
            } else {
              setLoadBanner(null);
            }
          },
          onChunk: (snapshot) => {
            setTurns((prev) =>
              prev.map((t) => (t.id === assistantId ? { ...t, text: snapshot } : t))
            );
          },
        });

        setLoadBanner(null);
        if (controller.signal.aborted) return;

        if (fullReply.trim()) {
          onSaveTurnToChat?.(trimmed, fullReply.trim());
          speakText(fullReply.trim());
        } else {
          setStatus("idle");
        }
      } catch (err) {
        setLoadBanner(null);
        if ((err as Error)?.name !== "AbortError") {
          setErrorMsg(
            err instanceof Error ? err.message : "Could not generate local voice reply"
          );
          setStatus("idle");
        }
      } finally {
        abortCtrlRef.current = null;
      }
    },
    [onBrainStatusChange, onSaveTurnToChat, settings, speakText]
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
      setErrorMsg(
        "Microphone speech recognition requires Chrome or Edge — or type below."
      );
      return;
    }

    try {
      window.speechSynthesis?.cancel();
      recognitionRef.current?.abort?.();
    } catch {
      // ignore
    }

    ensureMicMonitor();

    const recognition = new SpeechRec();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    let finalSpoken = "";
    let interimSpoken = "";

    recognition.onstart = () => {
      setStatus("listening");
      setLiveTranscript("");
    };

    recognition.onresult = (event) => {
      interimSpoken = "";
      finalSpoken = "";
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalSpoken += res[0].transcript + " ";
        } else {
          interimSpoken += res[0].transcript;
        }
      }
      setLiveTranscript((finalSpoken + interimSpoken).trim());
    };

    recognition.onerror = (ev) => {
      if (ev.error === "no-speech" && sessionActiveRef.current) {
        // Keep listening gracefully if user paused before talking
        setTimeout(() => {
          if (sessionActiveRef.current && statusRef.current === "listening") {
            startListeningRef.current();
          }
        }, 250);
        return;
      }
      if (ev.error !== "aborted" && ev.error !== "no-speech") {
        setErrorMsg(`Microphone error: ${ev.error}. Please allow mic permission.`);
        setSessionActive(false);
      }
      setStatus("idle");
    };

    recognition.onend = () => {
      const captured = (finalSpoken || interimSpoken).trim();
      if (captured) {
        sendVoiceMessage(captured);
      } else if (sessionActiveRef.current && statusRef.current === "listening") {
        // Auto-rearm mic while voice call is active
        setTimeout(() => {
          if (sessionActiveRef.current && statusRef.current === "listening") {
            startListeningRef.current();
          }
        }, 250);
      } else {
        setStatus((prev) => (prev === "listening" ? "idle" : prev));
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      // ignore double-start race
    }
  }, [ensureMicMonitor, sendVoiceMessage]);

  const interruptAndListen = useCallback(async () => {
    // Immediately stop Buddy speaking or thinking and start listening to user!
    abortCtrlRef.current?.abort();
    await interruptLocalBrain();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSessionActive(true);
    setStatus("listening");
    setTimeout(() => startListeningRef.current(), 80);
  }, []);

  useEffect(() => {
    startListeningRef.current = startListening;
    interruptAndListenRef.current = interruptAndListen;
  }, [interruptAndListen, startListening]);

  const handleOrbClick = () => {
    if (status === "speaking" || status === "thinking") {
      interruptAndListen();
    } else if (status === "listening" || sessionActive) {
      stopAllVoice();
    } else {
      setSessionActive(true);
      startListening();
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.12),_transparent_55%),radial-gradient(ellipse_at_bottom,_rgba(168,85,247,0.10),_transparent_55%)]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-purple-500 shadow-lg shadow-cyan-500/20">
            <Radio className="h-4.5 w-4.5 text-white" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">
              Buddy Voice (Hands-Free Interrupt)
            </h2>
            <p className="text-xs text-slate-400">
              Talk anytime — Buddy pauses speaking the instant you interrupt, listens, and replies back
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
            onClick={() => setBargeInEnabled((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              bargeInEnabled
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-white"
            }`}
          >
            Auto-Interrupt: {bargeInEnabled ? "ON" : "OFF"}
          </button>

          <button
            type="button"
            onClick={() => {
              setMuted((m) => !m);
              if (!muted) window.speechSynthesis?.cancel();
            }}
            className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
            title={muted ? "Unmute Buddy voice" : "Mute Buddy voice"}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-cyan-300" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              stopAllVoice();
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

      {/* Main Orb & Live Controls */}
      <div className="flex flex-1 flex-col items-center justify-between overflow-y-auto px-6 py-6">
        <div className="flex flex-col items-center">
          <button
            type="button"
            onClick={handleOrbClick}
            className="group relative flex h-44 w-44 items-center justify-center rounded-full focus:outline-none sm:h-52 sm:w-52"
            aria-label="Toggle Buddy Voice"
          >
            <span
              className="absolute inset-0 rounded-full bg-gradient-to-tr from-cyan-400 via-indigo-500 to-fuchsia-500 opacity-35 blur-2xl transition duration-150"
              style={{
                transform: `scale(${1 + micLevel * 0.45})`,
              }}
            />
            <span
              className={`relative flex h-36 w-36 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_30%,_#67e8f9,_#6366f1_48%,_#a855f7_82%,_#1e1b4b)] shadow-2xl transition-all sm:h-42 sm:w-42 ${
                status === "listening"
                  ? "animate-buddy-listen"
                  : status === "speaking"
                  ? "animate-buddy-speak"
                  : "animate-buddy-breathe"
              }`}
            >
              <span className="flex h-15 w-15 items-center justify-center rounded-full bg-black/25 backdrop-blur-md">
                {status === "listening" ? (
                  <Mic className="h-7 w-7 text-cyan-200" />
                ) : status === "speaking" ? (
                  <Hand className="h-6 w-6 text-amber-200" />
                ) : status === "thinking" ? (
                  <Sparkles className="h-7 w-7 animate-spin text-indigo-100" />
                ) : (
                  <Mic className="h-7 w-7 text-white/90" />
                )}
              </span>
            </span>
          </button>

          {/* Live Mic Meter + Instant Interrupt Controls */}
          <div className="mt-5 flex flex-col items-center gap-3 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
              {status === "listening"
                ? "Listening — speak naturally..."
                : status === "thinking"
                ? "Buddy is thinking..."
                : status === "speaking"
                ? "Buddy is speaking — start talking to pause & interrupt"
                : "Tap the orb to start a live voice conversation"}
            </p>

            {/* Real-time Mic Level Bar */}
            {sessionActive && (
              <div className="flex items-center gap-3 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5">
                <span className="text-[11px] text-slate-400">Mic</span>
                <div className="h-2 w-28 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-fuchsia-400 transition-all duration-75"
                    style={{ width: `${Math.round(micLevel * 100)}%` }}
                  />
                </div>
                <label className="flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span>Interrupt</span>
                  <input
                    type="range"
                    min="0.03"
                    max="0.22"
                    step="0.01"
                    value={sensitivity}
                    onChange={(e) => setSensitivity(Number(e.target.value))}
                    className="w-16 accent-cyan-400"
                    title="Lower = easier to interrupt Buddy by talking"
                  />
                </label>
              </div>
            )}

            {/* Instant Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {(status === "speaking" || status === "thinking") && (
                <button
                  type="button"
                  onClick={interruptAndListen}
                  className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-4 py-1.5 text-xs font-semibold text-amber-200 border border-amber-400/40 transition hover:bg-amber-500/30"
                >
                  <Hand className="h-3.5 w-3.5" />
                  Interrupt & Listen (Space)
                </button>
              )}
              {sessionActive && (
                <button
                  type="button"
                  onClick={stopAllVoice}
                  className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-4 py-1.5 text-xs font-semibold text-rose-200 border border-rose-400/35 transition hover:bg-rose-500/30"
                >
                  <Square className="h-3 w-3 fill-current" />
                  End Voice Call
                </button>
              )}
            </div>

            {loadBanner && (
              <p className="max-w-lg rounded-lg border border-indigo-400/25 bg-indigo-500/15 px-3.5 py-2 text-xs text-indigo-100">
                {loadBanner}
              </p>
            )}
            {liveTranscript && (
              <p className="max-w-xl rounded-xl border border-cyan-400/20 bg-cyan-500/10 px-4 py-2 text-sm text-cyan-100">
                “{liveTranscript}”
              </p>
            )}
            {errorMsg && (
              <p className="max-w-lg rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
                {errorMsg}
              </p>
            )}
          </div>
        </div>

        {/* Live Transcript Feed */}
        <div className="mt-6 w-full max-w-2xl space-y-3">
          {turns.length === 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                "Teach me something fascinating about black holes",
                "Help me practice an interview answer for a developer role",
                "Explain how Python dictionaries work in simple terms",
                "Give me a 30-second pep talk to stay focused today",
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => {
                    setSessionActive(true);
                    ensureMicMonitor();
                    sendVoiceMessage(prompt);
                  }}
                  className="rounded-xl border border-white/8 bg-white/[0.03] px-4 py-3 text-left text-xs text-slate-300 transition hover:border-cyan-400/35 hover:bg-white/[0.06] hover:text-white"
                >
                  “{prompt}”
                </button>
              ))}
            </div>
          ) : (
            <div className="max-h-56 space-y-2.5 overflow-y-auto rounded-2xl border border-white/8 bg-black/25 p-4 backdrop-blur-md">
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex ${turn.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      turn.role === "user"
                        ? "border border-indigo-400/25 bg-indigo-500/25 text-indigo-50"
                        : "border border-white/8 bg-white/[0.06] text-slate-100"
                    }`}
                  >
                    {turn.text || "..."}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Text fallback bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!typedInput.trim()) return;
            const text = typedInput;
            setTypedInput("");
            setSessionActive(true);
            ensureMicMonitor();
            sendVoiceMessage(text);
          }}
          className="mt-5 flex w-full max-w-2xl items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2 backdrop-blur-md"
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
          >
            {status === "listening" ? (
              <MicOff className="h-4.5 w-4.5" />
            ) : (
              <Mic className="h-4.5 w-4.5" />
            )}
          </button>
          <input
            type="text"
            value={typedInput}
            onChange={(e) => setTypedInput(e.target.value)}
            placeholder="Or type to talk with Buddy Voice..."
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
