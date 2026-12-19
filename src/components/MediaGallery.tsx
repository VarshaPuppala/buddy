"use client";

import React, { useState } from "react";
import { Download, Trash2, Image as ImageIcon, Film, FolderOpen } from "lucide-react";
import { MediaAsset } from "@/lib/types";

interface MediaGalleryProps {
  assets: MediaAsset[];
  onDelete: (id: string) => void;
  onOpenStudio: (tab: "image" | "video") => void;
}

export default function MediaGallery({
  assets,
  onDelete,
  onOpenStudio,
}: MediaGalleryProps) {
  const [filter, setFilter] = useState<"all" | "image" | "video">("all");

  const filtered = assets.filter((a) =>
    filter === "all" ? true : a.type === filter
  );

  const handleDownload = async (asset: MediaAsset) => {
    try {
      const res = await fetch(asset.url);
      const blob = await res.blob();
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download =
        asset.type === "video"
          ? `buddy-10s-video-${asset.id.slice(0, 8)}.webm`
          : `buddy-image-${asset.id.slice(0, 8)}.jpg`;
      a.click();
      URL.revokeObjectURL(dlUrl);
    } catch {
      window.open(asset.url, "_blank");
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-5 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">Media Vault</h2>
            <p className="text-xs text-slate-400">
              All images and 10-second AI videos created in Buddy
            </p>
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-1">
            {(["all", "image", "video"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                  filter === tab
                    ? "bg-indigo-500 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {tab === "all" ? `All (${assets.length})` : tab === "image" ? "Images" : "10s Videos"}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
            <FolderOpen className="mb-3 h-10 w-10 text-slate-600" />
            <h3 className="text-sm font-medium text-slate-200">No media created yet</h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Generate images or 10-second AI videos for free and they will automatically appear here.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => onOpenStudio("image")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-500/20 px-4 py-2 text-xs font-medium text-fuchsia-200 border border-fuchsia-400/30 hover:bg-fuchsia-500/30"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Open Image Studio
              </button>
              <button
                type="button"
                onClick={() => onOpenStudio("video")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/20 px-4 py-2 text-xs font-medium text-sky-200 border border-sky-400/30 hover:bg-sky-500/30"
              >
                <Film className="h-3.5 w-3.5" />
                Open 10s Video Studio
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((asset) => (
              <div
                key={asset.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:border-indigo-400/40"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-black/50">
                  {asset.type === "video" && asset.url.startsWith("blob:") ? (
                    <video
                      src={asset.url}
                      controls
                      muted
                      loop
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={asset.thumbnailUrl || asset.url}
                      alt={asset.prompt}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  )}
                  <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white backdrop-blur-md">
                    {asset.type === "video" ? (
                      <>
                        <Film className="h-3 w-3 text-sky-400" />
                        10s Video
                      </>
                    ) : (
                      <>
                        <ImageIcon className="h-3 w-3 text-fuchsia-400" />
                        Image
                      </>
                    )}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                  <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">
                    {asset.prompt}
                  </p>
                  <div className="flex items-center justify-between border-t border-white/8 pt-2.5">
                    <span className="text-[11px] text-slate-500">
                      {new Date(asset.createdAt).toLocaleDateString()}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDownload(asset)}
                        className="rounded-lg bg-white/[0.06] p-1.5 text-slate-300 transition hover:bg-white/15 hover:text-white"
                        title="Download"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(asset.id)}
                        className="rounded-lg bg-white/[0.06] p-1.5 text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-300"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
