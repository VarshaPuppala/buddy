"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  Sliders,
  Cloud,
  CheckCircle2,
  LogOut,
  ShieldCheck,
  Sparkles,
  Loader2,
} from "lucide-react";
import { FreeProviderId, FreeProviderSettings } from "@/lib/types";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";

interface AuthSettingsModalProps {
  open: boolean;
  initialTab?: "settings" | "account";
  settings: FreeProviderSettings;
  userEmail: string | null;
  onClose: () => void;
  onSaveSettings: (next: FreeProviderSettings) => void;
  onAuthChange: (user: { id: string; email: string } | null) => void;
}

const FREE_PROVIDERS: Array<{
  id: FreeProviderId;
  name: string;
  badge: string;
  desc: string;
  keyField?: "geminiApiKey" | "groqApiKey" | "openrouterApiKey";
  keyUrl?: string;
}> = [
  {
    id: "pollinations",
    name: "Buddy Free Default (Pollinations Open AI)",
    badge: "Zero Key • Free",
    desc: "Works immediately with no account, no API key, and no payment.",
  },
  {
    id: "gemini-free",
    name: "Google Gemini 2.5 Flash (Free Tier)",
    badge: "Free Key",
    desc: "Optional free key from Google AI Studio (no credit card required).",
    keyField: "geminiApiKey",
    keyUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "groq-free",
    name: "Groq Llama 3.3 70B (Free Tier)",
    badge: "Free Key",
    desc: "Ultra-fast open-source Llama 3.3 inference on Groq's free developer tier.",
    keyField: "groqApiKey",
    keyUrl: "https://console.groq.com/keys",
  },
  {
    id: "openrouter-free",
    name: "OpenRouter Free Open Models",
    badge: "Free Key",
    desc: "Access free open-weight Llama 3.3 (:free) models via OpenRouter.",
    keyField: "openrouterApiKey",
    keyUrl: "https://openrouter.ai/keys",
  },
];

export default function AuthSettingsModal({
  open,
  initialTab = "settings",
  settings,
  userEmail,
  onClose,
  onSaveSettings,
  onAuthChange,
}: AuthSettingsModalProps) {
  const [tab, setTab] = useState<"settings" | "account">(initialTab);
  const [draft, setDraft] = useState<FreeProviderSettings>(settings);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setDraft(settings);
      setAuthError(null);
      setAuthMessage(null);
    }
  }, [open, initialTab, settings]);

  if (!open) return null;

  const supabaseReady = isSupabaseConfigured();

  const handleSave = () => {
    onSaveSettings(draft);
    onClose();
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setAuthLoading(true);
    setAuthError(null);
    setAuthMessage(null);

    try {
      if (authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (data.user && data.session) {
          onAuthChange({ id: data.user.id, email: data.user.email || email });
          setAuthMessage("Account created & synced with Supabase Cloud!");
        } else {
          setAuthMessage("Check your email inbox to confirm your Supabase account.");
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (data.user) {
          onAuthChange({ id: data.user.id, email: data.user.email || email });
          setAuthMessage("Signed in! Your chats & media are syncing across devices.");
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    onAuthChange(null);
    setAuthMessage("Signed out. Switched to local browser storage.");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/12 bg-[#0e121e] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("settings")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === "settings"
                  ? "bg-indigo-500 text-white"
                  : "text-slate-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              Free AI & Voice
            </button>
            <button
              type="button"
              onClick={() => setTab("account")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === "account"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              Supabase Cloud Sync
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[75vh] overflow-y-auto p-5">
          {tab === "settings" ? (
            <div className="space-y-5">
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  <strong>100% Free Edition:</strong> No subscriptions, no paywalls, no credit card required.
                </span>
              </div>

              <div className="space-y-2.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Free Chat Engine
                </label>
                {FREE_PROVIDERS.map((p) => {
                  const selected = draft.provider === p.id;
                  return (
                    <div
                      key={p.id}
                      onClick={() => setDraft({ ...draft, provider: p.id })}
                      className={`cursor-pointer rounded-xl border p-3.5 transition ${
                        selected
                          ? "border-indigo-400/60 bg-indigo-500/10"
                          : "border-white/10 bg-white/[0.02] hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-white">{p.name}</span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-cyan-200">
                          {p.badge}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{p.desc}</p>

                      {selected && p.keyField && (
                        <div
                          className="mt-3 space-y-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-300">Free API Key (stored locally in your browser)</span>
                            {p.keyUrl && (
                              <a
                                href={p.keyUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sky-400 underline"
                              >
                                Get free key ↗
                              </a>
                            )}
                          </div>
                          <input
                            type="password"
                            value={draft[p.keyField]}
                            onChange={(e) =>
                              setDraft({ ...draft, [p.keyField!]: e.target.value })
                            }
                            placeholder="Paste your free-tier key (optional)"
                            className="w-full rounded-lg border border-white/15 bg-[#090c15] px-3 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Voice Controls */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Voice & Speech Settings
                </h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="flex justify-between text-xs text-slate-300">
                      <span>Voice Speed</span>
                      <span className="font-mono text-sky-300">{draft.voiceRate.toFixed(1)}x</span>
                    </label>
                    <input
                      type="range"
                      min="0.7"
                      max="1.4"
                      step="0.1"
                      value={draft.voiceRate}
                      onChange={(e) =>
                        setDraft({ ...draft, voiceRate: Number(e.target.value) })
                      }
                      className="mt-1.5 w-full accent-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="flex justify-between text-xs text-slate-300">
                      <span>Voice Pitch</span>
                      <span className="font-mono text-sky-300">{draft.voicePitch.toFixed(1)}</span>
                    </label>
                    <input
                      type="range"
                      min="0.8"
                      max="1.2"
                      step="0.1"
                      value={draft.voicePitch}
                      onChange={(e) =>
                        setDraft({ ...draft, voicePitch: Number(e.target.value) })
                      }
                      className="mt-1.5 w-full accent-indigo-500"
                    />
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={draft.autoSpeak}
                    onChange={(e) =>
                      setDraft({ ...draft, autoSpeak: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-white/20 accent-indigo-500"
                  />
                  Automatically read aloud Buddy’s chat replies
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-5 py-2 text-xs font-semibold text-white hover:brightness-110"
                >
                  Save Settings
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {userEmail ? (
                <div className="space-y-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Connected to Supabase Cloud
                      </p>
                      <p className="text-xs text-emerald-200">{userEmail}</p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300">
                    Your conversations and generated media metadata sync securely with Postgres Row Level Security (RLS).
                  </p>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              ) : supabaseReady ? (
                <form onSubmit={handleAuthSubmit} className="space-y-4">
                  <div className="flex items-center gap-2 text-xs text-slate-300">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    <span>Sign in with your Supabase account to sync chats & gallery across devices.</span>
                  </div>
                  <div className="space-y-2.5">
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email address"
                      className="w-full rounded-xl border border-white/12 bg-[#090c15] px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password (min 6 characters)"
                      className="w-full rounded-xl border border-white/12 bg-[#090c15] px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  {authError && (
                    <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                      {authError}
                    </p>
                  )}
                  {authMessage && (
                    <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                      {authMessage}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {authLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                    {authMode === "signin" ? "Sign In to Cloud Sync" : "Create Free Account"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAuthMode((m) => (m === "signin" ? "signup" : "signin"))
                    }
                    className="w-full text-center text-xs text-slate-400 hover:text-white"
                  >
                    {authMode === "signin"
                      ? "Need an account? Switch to Sign Up"
                      : "Already have an account? Switch to Sign In"}
                  </button>
                </form>
              ) : (
                <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs text-slate-300">
                  <p className="text-sm font-semibold text-white">
                    Local Storage Active — Connect Free Supabase Anytime
                  </p>
                  <p className="leading-relaxed text-slate-400">
                    Buddy is already saving all your conversations and creations locally in your browser. To enable cross-device Supabase Auth & Postgres cloud sync:
                  </p>
                  <ol className="list-decimal space-y-1.5 pl-4 text-slate-300">
                    <li>Create a free project at <span className="text-emerald-300">supabase.com</span>.</li>
                    <li>Run the included SQL migration (<code className="text-sky-300">supabase/migrations/20261219000000_init_buddy.sql</code>) in the Supabase SQL Editor.</li>
                    <li>Add <code className="text-sky-300">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="text-sky-300">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in your Vercel Project Settings → Environment Variables, then redeploy.</li>
                  </ol>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
