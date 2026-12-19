"use client";

import React from "react";
import { Hand, Mic, Send, X } from "lucide-react";

export type VoicePhase = "idle" | "listening" | "thinking" | "speaking";

interface VoiceOverlayProps {
  open: boolean;
  phase: VoicePhase;
  micLevel: number;
  liveTranscript: string;
  replyCaption: string;
  statusNote: string;
  error: string | null;
  reduceMotion: boolean;
  onStartListen: () => void;
  onInterruptAndListen: () => void;
  onReplyNow: () => void;
  onClose: () => void;
}

const BAR_WEIGHTS = [0.42, 0.65, 0.88, 1.0, 0.92, 1.0, 0.82, 0.62, 0.4];

export default function VoiceOverlay({
  open,
  phase,
  micLevel,
  liveTranscript,
  replyCaption,
  statusNote,
  error,
  reduceMotion,
  onStartListen,
  onInterruptAndListen,
  onReplyNow,
  onClose,
}: VoiceOverlayProps) {
  if (!open) return null;

  const isListening = phase === "listening";
  const isSpeaking = phase === "speaking";
  const isThinking = phase === "thinking";

  const accentGlow = isListening
    ? "rgba(16, 185, 129, 0.28)"
    : isSpeaking
    ? "rgba(249, 115, 22, 0.30)"
    : "rgba(245, 158, 11, 0.20)";

  const barGradient = isListening
    ? "from-emerald-400 via-teal-300 to-emerald-500"
    : isSpeaking
    ? "from-amber-300 via-orange-400 to-rose-500"
    : "from-amber-200 via-orange-300 to-amber-500";

  return (
    <div
      role="dialog"
      aria-label="Voice conversation"
      className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#100f0e]/96 px-6 py-7 text-[#f5f1ea] backdrop-blur-2xl"
    >
      {/* Top Bar */}
      <div className="flex w-full max-w-2xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              isListening
                ? "bg-emerald-400 shadow-[0_0_10px_#34d399]"
                : isSpeaking
                ? "bg-orange-400 shadow-[0_0_10px_#fb923c]"
                : isThinking
                ? "bg-amber-300 animate-pulse"
                : "bg-stone-500"
            }`}
          />
          <span className="text-sm font-medium tracking-tight text-stone-200">
            Buddy Voice
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-stone-300 transition hover:bg-white/15 hover:text-white"
        >
          <span>Close</span>
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
            Esc
          </kbd>
        </button>
      </div>

      {/* Distinct 9-Bar Sunset/Emerald Acoustic Equalizer + Warm Halo */}
      <div className="flex flex-col items-center text-center">
        <button
          type="button"
          onClick={() => {
            if (isSpeaking || isThinking) onInterruptAndListen();
            else if (isListening && liveTranscript.trim()) onReplyNow();
            else onStartListen();
          }}
          className="group relative flex h-52 w-52 items-center justify-center rounded-[2.75rem] border border-white/10 bg-[#1a1816]/90 shadow-2xl transition hover:border-amber-400/35 focus:outline-none sm:h-60 sm:w-60"
          aria-label="Talk or interrupt Buddy"
        >
          {/* Ambient radial halo */}
          <span
            className="pointer-events-none absolute -inset-8 rounded-full blur-3xl transition-all duration-300"
            style={{
              background: accentGlow,
              transform: reduceMotion
                ? "scale(1)"
                : `scale(${1 + (isListening ? micLevel * 0.4 : isSpeaking ? 0.16 : 0)})`,
            }}
          />

          {/* 9-Bar Equalizer */}
          <div className="relative flex h-28 items-center justify-center gap-2">
            {BAR_WEIGHTS.map((weight, idx) => {
              const dynamicScale = isListening
                ? Math.max(0.24, Math.min(1.18, weight * (0.32 + micLevel * 1.35)))
                : isThinking
                ? 0.35 + (idx % 3) * 0.14
                : weight;
              return (
                <span
                  key={idx}
                  className={`w-2.5 rounded-full bg-gradient-to-t ${barGradient} transition-transform duration-100 ${
                    isSpeaking && !reduceMotion
                      ? "buddy-bar-speak"
                      : phase === "idle" && !reduceMotion
                      ? "buddy-bar-idle"
                      : ""
                  }`}
                  style={{
                    height: `${Math.round(weight * 88)}px`,
                    transform: isListening || isThinking ? `scaleY(${dynamicScale})` : undefined,
                    animationDelay: `${idx * 90}ms`,
                  }}
                />
              );
            })}
          </div>
        </button>

        {/* Status Copy */}
        <p className="mt-7 text-sm font-medium text-stone-200">
          {isListening
            ? "Listening… take your time, I’ll wait until you finish"
            : isThinking
            ? statusNote || "Thinking…"
            : isSpeaking
            ? "Speaking… start talking or press Space to interrupt"
            : "Tap the equalizer or press Space to talk"}
        </p>

        {/* Live Transcript Bubble */}
        {liveTranscript && (
          <div className="mt-4 max-w-xl rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-5 py-3 text-base leading-relaxed text-emerald-50">
            “{liveTranscript}”
          </div>
        )}

        {/* Spoken Reply Caption */}
        {isSpeaking && replyCaption && (
          <p className="mt-4 max-w-xl line-clamp-4 text-sm leading-relaxed text-stone-400">
            {replyCaption}
          </p>
        )}

        {error && (
          <p className="mt-4 max-w-md rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            {error}
          </p>
        )}
      </div>

      {/* Bottom Voice Controls */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        {isListening && liveTranscript.trim() ? (
          <button
            type="button"
            onClick={onReplyNow}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 px-5 py-3 text-sm font-semibold text-stone-950 shadow-lg shadow-orange-500/25 transition hover:brightness-110"
          >
            <Send className="h-4 w-4" />
            Reply now
          </button>
        ) : isSpeaking || isThinking ? (
          <button
            type="button"
            onClick={onInterruptAndListen}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-3 text-sm font-semibold text-stone-950 shadow-lg shadow-orange-500/25 transition hover:brightness-110"
          >
            <Hand className="h-4 w-4" />
            Stop & Listen
          </button>
        ) : (
          <button
            type="button"
            onClick={onStartListen}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-400 to-teal-400 px-5 py-3 text-sm font-semibold text-stone-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110"
          >
            <Mic className="h-4 w-4" />
            Talk
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="flex h-12 w-12 items-center justify-center rounded-full border border-rose-500/35 bg-rose-500/15 text-rose-300 transition hover:bg-rose-500 hover:text-white"
          title="End voice conversation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
