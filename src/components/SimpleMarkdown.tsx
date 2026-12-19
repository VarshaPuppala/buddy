"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/10 bg-[#141414]">
      <div className="flex items-center justify-between bg-[#1c1c1c] px-3.5 py-2 text-xs text-neutral-400">
        <span className="font-mono">{lang || "code"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-neutral-300 transition hover:bg-white/10 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy code
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed text-neutral-200">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded bg-black/15 px-1.5 py-0.5 font-mono text-[0.86em] text-orange-400"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export default function SimpleMarkdown({ content }: { content: string }) {
  // Split fenced code blocks first
  const blocks = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2.5 text-[15px] leading-7 text-[var(--text-primary)]">
      {blocks.map((block, idx) => {
        if (block.startsWith("```") && block.endsWith("```")) {
          const inner = block.slice(3, -3);
          const firstNl = inner.indexOf("\n");
          const lang = firstNl === -1 ? "" : inner.slice(0, firstNl).trim();
          const code = firstNl === -1 ? inner : inner.slice(firstNl + 1).replace(/\n$/, "");
          return <CodeBlock key={idx} lang={lang} code={code} />;
        }

        const lines = block.split("\n");
        return (
          <div key={idx} className="space-y-2">
            {lines.map((line, li) => {
              const trimmed = line.trim();
              if (!trimmed) return null;

              if (trimmed.startsWith("### ")) {
                return (
                  <h3 key={li} className="pt-2 text-base font-semibold text-[var(--text-primary)]">
                    {renderInline(trimmed.slice(4))}
                  </h3>
                );
              }
              if (trimmed.startsWith("## ")) {
                return (
                  <h2 key={li} className="pt-2 text-lg font-semibold text-[var(--text-primary)]">
                    {renderInline(trimmed.slice(3))}
                  </h2>
                );
              }
              if (trimmed.startsWith("# ")) {
                return (
                  <h1 key={li} className="pt-2 text-xl font-bold text-[var(--text-primary)]">
                    {renderInline(trimmed.slice(2))}
                  </h1>
                );
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <div key={li} className="flex gap-2.5 pl-1">
                    <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-neutral-400" />
                    <p className="flex-1">{renderInline(trimmed.replace(/^[-*]\s+/, ""))}</p>
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const match = trimmed.match(/^(\d+\.)\s+(.*)$/);
                return (
                  <div key={li} className="flex gap-2 pl-1">
                    <span className="font-medium text-neutral-400">{match?.[1]}</span>
                    <p className="flex-1">{renderInline(match?.[2] || trimmed)}</p>
                  </div>
                );
              }
              return <p key={li}>{renderInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}
