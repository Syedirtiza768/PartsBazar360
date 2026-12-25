"use client";

import { useState } from "react";
import { cn } from "@repo/ui/cn";
import { CheckIcon, CopyIcon } from "@repo/ui/icons";
import { useT } from "@/lib/i18n/client";

/** A part number the buyer can copy. Always reads left to right. */
export function CopyNumber({ value, className }: { value: string; className?: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        } catch {
          // No clipboard: the number is still readable and selectable.
        }
      }}
      aria-label={copied ? t("part.numberCopied", { value }) : t("part.copyNumber", { value })}
      className={cn(
        "group/copy relative z-10 inline-flex min-h-6 max-w-full items-center gap-1.5 text-start text-graphite-950 touch-halo hover:text-brand-700",
        className,
      )}
    >
      <span className="part-number ltr-isolate break-words">{value}</span>
      {copied ? (
        <CheckIcon className="h-4 w-4 shrink-0 text-emerald-700" />
      ) : (
        <CopyIcon className="h-4 w-4 shrink-0 text-slate-400 group-hover/copy:text-brand-700" />
      )}
      <span className="sr-only" aria-live="polite">{copied ? t("part.copied") : ""}</span>
    </button>
  );
}
