"use client";

import React, { useState } from "react";
import {
  Film,
  Sparkles,
  Download,
  Loader2,
  Volume2,
  Subtitles,
  Clapperboard,
  Play,
} from "lucide-react";
import { MediaAsset, VideoScene } from "@/lib/types";
import { renderTenSecondVideo } from "@/lib/videoRenderer";

interface VideoStudioProps {
  onAssetCreated: (asset: MediaAsset) => void;
  recentVideos: MediaAsset[];
}

const VIDEO_STYLES = [
  { id: "cinematic", label: "Cinematic Film" },
  { id: "anime", label: "Anime Movie" },
  { id: "3d-render", label: "3D Unreal Engine" },
];

const VIDEO_PROMPTS = [
  "A lone astronaut discovering a glowing crystal ocean on an alien moon at twilight",
  "A sleek electric hypercar racing along a rainy neon cyberpunk highway at midnight",
  "A majestic golden dragon soaring above snowy Himalayan peaks during sunrise",
  "A serene Japanese cherry blossom garden transitioning from golden afternoon to starry night",
];

export default function VideoStudio({
  onAssetCreated,
  recentVideos,
}: VideoStudioProps) {
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("cinematic");
  const [aspectRatio, setAspectRatio] = useState<"16:9" | "9:16">("16:9");
  const [showCaptions, setShowCaptions] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [scenes, setScenes] = useState<VideoScene[]>([]);
  const [videoUrl, setVideoUrl] = useState<string | null>(
    recentVideos[0]?.url?.startsWith("blob:") ? recentVideos[0].url : null
  );
  const [activePrompt, setActivePrompt] = useState<string>(
    recentVideos[0]?.prompt ?? ""
  );
  const [error, setError] = useState<string | null>(null);

  const handleGenerateVideo = async (customPrompt?: string) => {
    const p = (customPrompt ?? prompt).trim();
    if (!p || isGenerating) return;
    if (customPrompt) setPrompt(customPrompt);

    setIsGenerating(true);
    setError(null);
    setProgress(5);
    setProgressLabel("AI Film Director writing 4-scene 10-second storyboard...");
    setScenes([]);
    setVideoUrl(null);

    try {
      const planRes = await fetch("/api/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: p,
          style,
          aspectRatio,
        }),
      });

      const plan = await planRes.json();
      if (!planRes.ok) throw new Error(plan.error || "Failed to direct video storyboard");

      setScenes(plan.scenes);

      const rendered = await renderTenSecondVideo({
        scenes: plan.scenes,
        width: plan.width,
        height: plan.height,
        durationSeconds: 10,
        showCaptions,
        includeAmbientAudio: includeAudio,
        onProgress: (pct, label) => {
          setProgress(pct);
          setProgressLabel(label);
        },
      });

      setVideoUrl(rendered.blobUrl);
      setActivePrompt(p);

      const asset: MediaAsset = {
        id: crypto.randomUUID(),
        type: "video",
        prompt: p,
        url: rendered.blobUrl,
        thumbnailUrl: rendered.thumbnailUrl,
        style,
        aspectRatio,
        durationSeconds: 10,
        scenes: plan.scenes,
        createdAt: new Date().toISOString(),
      };
      onAssetCreated(asset);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Video generation failed. Please try again."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!videoUrl) return;
    const a = document.createElement("a");
    a.href = videoUrl;
    a.download = `buddy-10s-video-${Date.now()}.webm`;
    a.click();
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-5 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 via-indigo-500 to-purple-500 shadow-lg shadow-indigo-500/25">
              <Film className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">
                Buddy 10-Second AI Video Studio
              </h2>
              <p className="text-xs text-slate-400">
                Directs a 4-shot AI storyboard, generates HD scenes, and renders a downloadable 10.0s video — 100% free
              </p>
            </div>
          </div>
          <span className="rounded-full border border-sky-400/25 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
            10.0s HD • 30fps • Free Engine
          </span>
        </div>

        {/* Prompt Composer */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 shadow-xl backdrop-blur-md">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="Describe your 10-second video scene... (e.g. 'A glowing whale swimming through clouds above a neon city at sunset')"
            className="w-full resize-none rounded-xl border border-white/10 bg-[#0b0e17] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {VIDEO_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStyle(s.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    style === s.id
                      ? "bg-sky-500 text-white shadow-md shadow-sky-500/25"
                      : "border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                  }`}
                >
                  {s.label}
                </button>
              ))}

              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as "16:9" | "9:16")}
                className="rounded-lg border border-white/10 bg-[#0d111b] px-3 py-1.5 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
              >
                <option value="16:9">16:9 Widescreen HD</option>
                <option value="9:16">9:16 Reels / Shorts</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCaptions((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  showCaptions
                    ? "border-indigo-400/40 bg-indigo-500/15 text-indigo-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400"
                }`}
              >
                <Subtitles className="h-3.5 w-3.5" />
                Captions
              </button>

              <button
                type="button"
                onClick={() => setIncludeAudio((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  includeAudio
                    ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400"
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" />
                Ambient Score
              </button>

              <button
                type="button"
                onClick={() => handleGenerateVideo()}
                disabled={!prompt.trim() || isGenerating}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-500 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 disabled:opacity-45"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Rendering 10s...
                  </>
                ) : (
                  <>
                    <Clapperboard className="h-4 w-4" />
                    Generate 10s Video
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

        {/* Video Stage */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="relative flex min-h-[360px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#0b0e17] p-4">
              {isGenerating ? (
                <div className="flex w-full max-w-md flex-col items-center gap-4 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-300">
                    <Sparkles className="h-7 w-7 animate-pulse" />
                  </div>
                  <div className="w-full">
                    <div className="mb-2 flex justify-between text-xs text-slate-300">
                      <span>{progressLabel}</span>
                      <span className="font-mono text-sky-300">{progress}%</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-fuchsia-400 transition-all duration-300"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-slate-500">
                    Rendering smooth camera pan/zoom, crossfade transitions & ambient audio
                  </p>
                </div>
              ) : videoUrl ? (
                <div className="w-full space-y-3">
                  <video
                    key={videoUrl}
                    src={videoUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="mx-auto max-h-[460px] w-full rounded-xl border border-white/10 bg-black"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <p className="line-clamp-1 flex-1 text-xs text-slate-300">
                      {activePrompt}
                    </p>
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-slate-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download 10s Video (.webm)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 text-center text-slate-500">
                  <Play className="h-10 w-10 text-slate-600" />
                  <p className="text-sm text-slate-300">
                    Your 10-second AI video plays here
                  </p>
                  <p className="max-w-sm text-xs text-slate-500">
                    Buddy directs 4 cohesive scenes with camera motion, smooth crossfades, and cinematic captions
                  </p>
                </div>
              )}
            </div>

            {/* 4-Scene Storyboard Strip */}
            {scenes.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  AI Director Storyboard (4 × 2.5s = 10.0s)
                </h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {scenes.map((scene) => (
                    <div
                      key={scene.index}
                      className="overflow-hidden rounded-xl border border-white/10 bg-[#0b0e17]"
                    >
                      {scene.imageUrl && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={scene.imageUrl}
                          alt={scene.caption}
                          className="aspect-video w-full object-cover"
                        />
                      )}
                      <div className="p-2">
                        <div className="flex items-center justify-between text-[10px] text-sky-300">
                          <span>Shot {scene.index + 1}</span>
                          <span className="uppercase">{scene.motion}</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-300">
                          {scene.caption}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Ideas Column */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                10-Second Video Prompts
              </h3>
              <div className="space-y-2">
                {VIDEO_PROMPTS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => handleGenerateVideo(idea)}
                    disabled={isGenerating}
                    className="w-full rounded-xl border border-white/8 bg-white/[0.02] p-3 text-left text-xs leading-relaxed text-slate-300 transition hover:border-sky-400/40 hover:bg-white/[0.06] hover:text-white disabled:opacity-45"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
