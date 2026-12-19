"use client";

import React, { useState } from "react";
import {
  Sparkles,
  Download,
  Wand2,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { MediaAsset } from "@/lib/types";

interface ImageStudioProps {
  onAssetCreated: (asset: MediaAsset) => void;
  recentImages: MediaAsset[];
}

const STYLES = [
  { id: "photorealistic", label: "Photorealistic" },
  { id: "cinematic", label: "Cinematic" },
  { id: "anime", label: "Anime" },
  { id: "3d-render", label: "3D Render" },
  { id: "oil-painting", label: "Oil Painting" },
  { id: "minimalist", label: "Minimalist" },
];

const RATIOS: Array<{ id: MediaAsset["aspectRatio"]; label: string }> = [
  { id: "1:1", label: "1:1 Square" },
  { id: "16:9", label: "16:9 Wide" },
  { id: "9:16", label: "9:16 Portrait" },
  { id: "4:3", label: "4:3 Classic" },
];

const INSPIRATIONS = [
  "A futuristic glass library floating above misty emerald mountains at sunrise",
  "Cozy cyberpunk ramen shop in Tokyo during neon rain, warm reflections",
  "Minimalist luxury perfume bottle resting on dark obsidian water ripples",
  "A curious golden retriever astronaut looking at Earth from a spacecraft window",
];

export default function ImageStudio({
  onAssetCreated,
  recentImages,
}: ImageStudioProps) {
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("photorealistic");
  const [aspectRatio, setAspectRatio] = useState<MediaAsset["aspectRatio"]>("1:1");
  const [enhance, setEnhance] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [currentAsset, setCurrentAsset] = useState<MediaAsset | null>(
    recentImages[0] ?? null
  );
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async (customPrompt?: string) => {
    const activePrompt = (customPrompt ?? prompt).trim();
    if (!activePrompt || isGenerating) return;
    if (customPrompt) setPrompt(customPrompt);

    setIsGenerating(true);
    setImageLoaded(false);
    setError(null);

    try {
      const res = await fetch("/api/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: activePrompt,
          style,
          aspectRatio,
          enhance,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Image generation failed");

      // Preload image through our proxy to verify it renders cleanly
      const imgRes = await fetch(data.url);
      if (!imgRes.ok) throw new Error("Free image server busy—please retry once.");

      const asset: MediaAsset = {
        id: crypto.randomUUID(),
        type: "image",
        prompt: activePrompt,
        enhancedPrompt: data.enhancedPrompt,
        url: data.url,
        style,
        aspectRatio,
        createdAt: new Date().toISOString(),
      };

      setCurrentAsset(asset);
      setImageLoaded(true);
      onAssetCreated(asset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate image");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = async (asset: MediaAsset) => {
    try {
      const res = await fetch(asset.url);
      const blob = await res.blob();
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download = `buddy-image-${asset.id.slice(0, 8)}.jpg`;
      a.click();
      URL.revokeObjectURL(dlUrl);
    } catch {
      window.open(asset.url, "_blank");
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-5 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-indigo-500 shadow-lg shadow-fuchsia-500/20">
              <ImageIcon className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Buddy Image Studio</h2>
              <p className="text-xs text-slate-400">
                100% free AI image generation with smart prompt enhancement — zero credits needed
              </p>
            </div>
          </div>
          <span className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            Free Forever • Unlimited Prompts
          </span>
        </div>

        {/* Prompt Control Panel */}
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
            placeholder="Describe any image you imagine... (e.g. 'A bioluminescent forest temple under the Milky Way, cinematic 8k')"
            className="w-full resize-none rounded-xl border border-white/10 bg-[#0b0e17] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400/60 focus:outline-none"
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            {/* Styles */}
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

            {/* Aspect ratio & enhance */}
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
                onClick={() => setEnhance((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  enhance
                    ? "border-fuchsia-400/40 bg-fuchsia-500/15 text-fuchsia-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400"
                }`}
              >
                <Wand2 className="h-3.5 w-3.5" />
                AI Enhance: {enhance ? "ON" : "OFF"}
              </button>

              <button
                type="button"
                onClick={() => handleGenerate()}
                disabled={!prompt.trim() || isGenerating}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-fuchsia-500 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 disabled:opacity-45"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Painting...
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

        {/* Result Preview */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <div className="relative flex min-h-[360px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#0b0e17] p-4">
              {isGenerating ? (
                <div className="flex flex-col items-center gap-3 text-center">
                  <div className="h-14 w-14 animate-spin rounded-full border-2 border-indigo-500/20 border-t-fuchsia-400" />
                  <p className="text-sm font-medium text-slate-200">
                    Generating high-resolution artwork...
                  </p>
                  <p className="text-xs text-slate-500">
                    Using free open-source AI diffusion — typically 4–10 seconds
                  </p>
                </div>
              ) : currentAsset ? (
                <div className="w-full space-y-3">
                  <div className="overflow-hidden rounded-xl border border-white/10 bg-black/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentAsset.url}
                      alt={currentAsset.prompt}
                      onLoad={() => setImageLoaded(true)}
                      className={`mx-auto max-h-[480px] w-auto object-contain transition duration-500 ${
                        imageLoaded ? "opacity-100" : "opacity-80"
                      }`}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <p className="line-clamp-2 flex-1 text-xs text-slate-300">
                      {currentAsset.enhancedPrompt || currentAsset.prompt}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleGenerate(currentAsset.prompt)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Variation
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
                  <p className="text-sm text-slate-300">Your generated image appears here</p>
                  <p className="text-xs text-slate-500">
                    Enter a prompt above or pick an inspiration on the right
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Inspirations & Recent */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Try an Inspiration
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
