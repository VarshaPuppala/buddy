"use client";

import React, { useState } from "react";
import {
  Sparkles,
  Download,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { BuddySettings, MediaAsset } from "@/lib/types";
import { generateBuddyImageLocal } from "@/lib/buddyVisualEngine";

interface ImageStudioProps {
  settings: BuddySettings;
  onAssetCreated: (asset: MediaAsset) => void;
  recentImages: MediaAsset[];
}

const STYLES = [
  { id: "cinematic", label: "Cinematic" },
  { id: "photoreal", label: "Atmospheric" },
  { id: "anime", label: "Anime" },
  { id: "3d-render", label: "3D Studio" },
  { id: "oil-painting", label: "Painterly" },
  { id: "minimalist", label: "Minimalist" },
];

const RATIOS: Array<{ id: MediaAsset["aspectRatio"]; label: string }> = [
  { id: "1:1", label: "1:1 Square" },
  { id: "16:9", label: "16:9 Wide" },
  { id: "9:16", label: "9:16 Portrait" },
  { id: "4:3", label: "4:3 Classic" },
];

const INSPIRATIONS = [
  "Bioluminescent emerald forest under aurora borealis and starry twilight",
  "Rainy neon cyberpunk skyline with glowing highway reflections at midnight",
  "Golden sunset over serene ocean waves with glowing reflections",
  "Ringed alien planet rising over deep space mountains and cosmic nebula",
];

export default function ImageStudio({
  settings,
  onAssetCreated,
  recentImages,
}: ImageStudioProps) {
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("cinematic");
  const [aspectRatio, setAspectRatio] = useState<MediaAsset["aspectRatio"]>("16:9");
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentAsset, setCurrentAsset] = useState<MediaAsset | null>(
    recentImages[0] ?? null
  );
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async (customPrompt?: string) => {
    const activePrompt = (customPrompt ?? prompt).trim();
    if (!activePrompt || isGenerating) return;
    if (customPrompt) setPrompt(customPrompt);

    setIsGenerating(true);
    setError(null);

    try {
      const result = await generateBuddyImageLocal({
        prompt: activePrompt,
        style,
        aspectRatio,
        selfHostedSdUrl:
          settings.engineMode === "self-hosted" ? settings.selfHostedSdUrl : undefined,
      });

      const asset: MediaAsset = {
        id: crypto.randomUUID(),
        type: "image",
        prompt: activePrompt,
        url: result.dataUrl,
        style,
        aspectRatio,
        createdAt: new Date().toISOString(),
      };

      setCurrentAsset(asset);
      onAssetCreated(asset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate image locally");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = (asset: MediaAsset) => {
    const a = document.createElement("a");
    a.href = asset.url;
    a.download = `buddy-image-${asset.id.slice(0, 8)}.jpg`;
    a.click();
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-5 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-indigo-500 shadow-lg shadow-fuchsia-500/20">
              <ImageIcon className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Buddy Image Creator</h2>
              <p className="text-xs text-slate-400">
                100% self-contained on-device generative visual engine — zero external image APIs
              </p>
            </div>
          </div>
          <span className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            100% On-Device • Instant • Private
          </span>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 shadow-xl backdrop-blur-md">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleGenerate();
              }
            }}
            rows={3}
            placeholder="Describe any scene... (e.g. 'Neon cyberpunk city at midnight rain', 'Ringed planet over purple nebula', 'Golden sunset ocean')"
            className="w-full resize-none rounded-xl border border-white/10 bg-[#0b0e17] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400/60 focus:outline-none"
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStyle(s.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    style === s.id
                      ? "bg-indigo-500 text-white shadow-md shadow-indigo-500/25"
                      : "border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={aspectRatio}
                onChange={(e) =>
                  setAspectRatio(e.target.value as MediaAsset["aspectRatio"])
                }
                className="rounded-lg border border-white/10 bg-[#0d111b] px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-400 focus:outline-none"
              >
                {RATIOS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => handleGenerate()}
                disabled={!prompt.trim() || isGenerating}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-fuchsia-500 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 disabled:opacity-45"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Rendering...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Generate Image
                  </>
                )}
              </button>
            </div>
          </div>

          {error && (
            <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <div className="relative flex min-h-[360px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#0b0e17] p-4">
              {currentAsset ? (
                <div className="w-full space-y-3">
                  <div className="overflow-hidden rounded-xl border border-white/10 bg-black/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentAsset.url}
                      alt={currentAsset.prompt}
                      className="mx-auto max-h-[480px] w-auto object-contain"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <p className="line-clamp-2 flex-1 text-xs text-slate-300">
                      {currentAsset.prompt}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleGenerate(currentAsset.prompt)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        New Variation
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(currentAsset)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-slate-200"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 text-center text-slate-500">
                  <ImageIcon className="h-10 w-10 text-slate-600" />
                  <p className="text-sm text-slate-300">Your locally generated image appears here</p>
                  <p className="text-xs text-slate-500">
                    Rendered instantaneously on your own device with zero third-party calls
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Try a Scene Prompt
              </h3>
              <div className="space-y-2">
                {INSPIRATIONS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => handleGenerate(idea)}
                    className="w-full rounded-xl border border-white/8 bg-white/[0.02] p-3 text-left text-xs leading-relaxed text-slate-300 transition hover:border-fuchsia-400/40 hover:bg-white/[0.06] hover:text-white"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </div>

            {recentImages.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Recent Creations
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {recentImages.slice(0, 6).map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setCurrentAsset(img)}
                      className={`overflow-hidden rounded-lg border transition ${
                        currentAsset?.id === img.id
                          ? "border-fuchsia-400 ring-2 ring-fuchsia-400/30"
                          : "border-white/10 hover:border-white/30"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.url}
                        alt={img.prompt}
                        className="aspect-square w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
