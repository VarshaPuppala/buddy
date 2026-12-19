"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  Play,
  Download,
  Trash2,
  RotateCcw,
  Sun,
  Moon,
  CheckCircle2,
} from "lucide-react";
import {
  AnswerLength,
  BuddySettings,
  DEFAULT_SETTINGS,
  LANGUAGES,
  PersonalityId,
  ReadAloudMode,
} from "@/lib/types";

interface SettingsDrawerProps {
  open: boolean;
  settings: BuddySettings;
  healthInfo: { status: string; configured?: boolean; model?: string; tools: string } | null;
  onChange: (next: BuddySettings) => void;
  onExportChats: () => void;
  onDeleteAllChats: () => void;
  onClose: () => void;
}

const PERSONALITIES: Array<{ id: PersonalityId; title: string; desc: string }> = [
  { id: "friendly", title: "Friendly", desc: "Warm and upbeat" },
  { id: "professional", title: "Professional", desc: "Precise and composed" },
  { id: "witty", title: "Witty", desc: "Playful, light humour" },
  { id: "teacher", title: "Teacher", desc: "Step-by-step, analogies" },
  { id: "concise", title: "Concise", desc: "Zero filler" },
];

export default function SettingsDrawer({
  open,
  settings,
  healthInfo,
  onChange,
  onExportChats,
  onDeleteAllChats,
  onClose,
}: SettingsDrawerProps) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.onvoiceschanged = load;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  if (!open) return null;

  const isLight = settings.theme === "light";

  const previewVoice = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(
      "Hi! I am Buddy, your personal voice assistant. Take your time whenever you speak."
    );
    utter.lang = settings.language;
    utter.rate = settings.voiceRate;
    utter.pitch = settings.voicePitch;
    if (settings.voiceURI) {
      const found = voices.find((v) => v.voiceURI === settings.voiceURI);
      if (found) utter.voice = found;
    }
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm">
      <div
        className="flex-1"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`flex h-full w-full max-w-md flex-col border-l shadow-2xl ${
          isLight
            ? "border-stone-200 bg-[#f8f5ef] text-stone-900"
            : "border-white/10 bg-[#171614] text-[#f5f1ea]"
        }`}
      >
        {/* Drawer Header */}
        <div
          className={`flex items-center justify-between border-b px-5 py-4 ${
            isLight ? "border-stone-200" : "border-white/10"
          }`}
        >
          <div>
            <h2 className="text-base font-semibold">Settings</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Personalize Buddy’s personality, voice, and appearance
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-black/10 hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 text-xs">
          {/* Assistant Personality */}
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Personality
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {PERSONALITIES.map((p) => {
                const active = settings.personality === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChange({ ...settings, personality: p.id })}
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? "border-orange-500 bg-orange-500/15"
                        : isLight
                        ? "border-stone-200 bg-white hover:border-stone-300"
                        : "border-white/10 bg-white/[0.03] hover:border-white/20"
                    }`}
                  >
                    <p className="font-semibold">{p.title}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {p.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Answer Length */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Answer Length
            </h3>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
              {(["short", "balanced", "detailed"] as AnswerLength[]).map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => onChange({ ...settings, answerLength: len })}
                  className={`rounded-lg py-1.5 font-medium capitalize transition ${
                    settings.answerLength === len
                      ? "bg-gradient-to-r from-orange-500 to-amber-500 text-stone-950"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {len}
                </button>
              ))}
            </div>
          </section>

          {/* Voice Configuration */}
          <section className="space-y-3.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Voice & Language
            </h3>

            <div>
              <label className="mb-1 block text-[var(--text-secondary)]">
                Language (speech & replies)
              </label>
              <select
                value={settings.language}
                onChange={(e) => onChange({ ...settings, language: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[var(--text-secondary)]">
                Voice
              </label>
              <div className="flex gap-2">
                <select
                  value={settings.voiceURI}
                  onChange={(e) => onChange({ ...settings, voiceURI: e.target.value })}
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                >
                  <option value="">Best available</option>
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={previewVoice}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-medium transition hover:border-orange-500"
                  title="Preview voice"
                >
                  <Play className="h-3.5 w-3.5 text-orange-400" />
                  Test
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Speed</span>
                  <span className="font-mono text-orange-400">
                    {settings.voiceRate.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min="0.6"
                  max="1.8"
                  step="0.05"
                  value={settings.voiceRate}
                  onChange={(e) =>
                    onChange({ ...settings, voiceRate: Number(e.target.value) })
                  }
                  className="mt-1.5 w-full accent-orange-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Pitch</span>
                  <span className="font-mono text-orange-400">
                    {settings.voicePitch.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="1.6"
                  step="0.05"
                  value={settings.voicePitch}
                  onChange={(e) =>
                    onChange({ ...settings, voicePitch: Number(e.target.value) })
                  }
                  className="mt-1.5 w-full accent-orange-500"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Listening patience (wait before replying)</span>
                <span className="font-mono text-emerald-400">
                  {settings.silenceSeconds.toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                min="1.0"
                max="3.5"
                step="0.2"
                value={settings.silenceSeconds}
                onChange={(e) =>
                  onChange({ ...settings, silenceSeconds: Number(e.target.value) })
                }
                className="mt-1.5 w-full accent-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[var(--text-secondary)]">
                Read replies aloud
              </label>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
                {(
                  [
                    { id: "when_speaking", label: "When I speak" },
                    { id: "always", label: "Always" },
                    { id: "never", label: "Never" },
                  ] as Array<{ id: ReadAloudMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChange({ ...settings, readAloud: m.id })}
                    className={`rounded-lg py-1.5 text-[11px] font-medium transition ${
                      settings.readAloud === m.id
                        ? "bg-gradient-to-r from-orange-500 to-amber-500 text-stone-950"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
              <div>
                <p className="font-medium">Hands-free conversation</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Keep listening after Buddy finishes speaking
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.handsFree}
                onChange={(e) =>
                  onChange({ ...settings, handsFree: e.target.checked })
                }
                className="h-4 w-4 accent-orange-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
              <div>
                <p className="font-medium">Auto-interrupt when I talk</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Pause Buddy immediately if you speak mid-reply
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoInterrupt}
                onChange={(e) =>
                  onChange({ ...settings, autoInterrupt: e.target.checked })
                }
                className="h-4 w-4 accent-emerald-500"
              />
            </label>
          </section>

          {/* Appearance */}
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Appearance
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChange({ ...settings, theme: "dark" })}
                className={`inline-flex items-center justify-center gap-2 rounded-xl border py-2.5 font-medium transition ${
                  settings.theme === "dark"
                    ? "border-orange-500 bg-orange-500/15"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Warm Dark
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...settings, theme: "light" })}
                className={`inline-flex items-center justify-center gap-2 rounded-xl border py-2.5 font-medium transition ${
                  settings.theme === "light"
                    ? "border-orange-500 bg-orange-500/15"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                Warm Ivory
              </button>
            </div>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
              <span>Reduce motion</span>
              <input
                type="checkbox"
                checked={settings.reduceMotion}
                onChange={(e) =>
                  onChange({ ...settings, reduceMotion: e.target.checked })
                }
                className="h-4 w-4 accent-orange-500"
              />
            </label>
          </section>

          {/* Optional Fast Free Key */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Optional Free API Key
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              For instant unlimited replies (just like Nani), paste a free key from{" "}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-orange-400 underline"
              >
                Google AI Studio
              </a>{" "}
              (<code>AIza…</code>) or{" "}
              <a
                href="https://console.groq.com/keys"
                target="_blank"
                rel="noreferrer"
                className="text-orange-400 underline"
              >
                Groq Console
              </a>{" "}
              (<code>gsk_…</code>). Stored only in your browser.
            </p>
            <input
              type="password"
              value={settings.apiKey}
              onChange={(e) => onChange({ ...settings, apiKey: e.target.value })}
              placeholder="Optional key (stays in your browser)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
            />
          </section>

          {/* Keyboard Shortcuts */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Keyboard Shortcuts
            </h3>
            <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-[11px]">
              {[
                ["Ctrl + J", "Start voice conversation"],
                ["Ctrl + M", "Dictate into message box"],
                ["Ctrl + Shift + O", "New chat"],
                ["Ctrl + ,", "Open settings"],
                ["/", "Focus message box"],
                ["Esc", "Stop speaking / close panel"],
              ].map(([k, desc]) => (
                <div key={k} className="flex items-center justify-between">
                  <span className="text-[var(--text-secondary)]">{desc}</span>
                  <kbd className="rounded bg-black/15 px-1.5 py-0.5 font-mono text-[10px]">
                    {k}
                  </kbd>
                </div>
              ))}
            </div>
          </section>

          {/* Data & Server Info */}
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Data & Status
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onExportChats}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-medium hover:border-orange-500"
              >
                <Download className="h-3.5 w-3.5" />
                Export chats
              </button>
              <button
                type="button"
                onClick={onDeleteAllChats}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-medium text-rose-400 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete all
              </button>
              <button
                type="button"
                onClick={() => onChange(DEFAULT_SETTINGS)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-medium hover:border-orange-500"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>

            {healthInfo && (
              <div className="flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-[11px] text-emerald-300">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Server {healthInfo.status} ({healthInfo.configured || settings.apiKey ? "Gemini/AI ready" : "add key for full AI"})
                </span>
                <span className="font-mono opacity-80">{healthInfo.model || healthInfo.tools}</span>
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
