"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@repo/ui/cn";
import { ARABIC_ENABLED, LANG_COOKIE, type Lang } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";

/**
 * Changes the language of the whole site. The choice is a cookie, so the next
 * page comes from the server already in that language and direction. Draws
 * nothing while Arabic is switched off for the build.
 */
export function LanguageSwitch({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  const router = useRouter();
  const lang = useLang();
  const t = useT();
  const [pending, startTransition] = useTransition();
  if (!ARABIC_ENABLED) return null;

  const other: Lang = lang === "ar" ? "en" : "ar";
  const choose = () => {
    document.cookie = `${LANG_COOKIE}=${other}; path=/; max-age=31536000; samesite=lax`;
    startTransition(() => router.refresh());
  };

  return (
    <button
      type="button"
      onClick={choose}
      disabled={pending}
      // Each language is named in its own script, so a reader of either finds it.
      lang={other}
      data-language-switch={other}
      aria-label={`${t("lang.label")}: ${other === "ar" ? t("lang.arabic") : t("lang.english")}`}
      className={cn(
        "flex min-h-touch items-center font-medium underline underline-offset-4 transition-colors",
        tone === "dark" ? "text-slate-300 decoration-white/30 hover:text-white" : "text-graphite-700 decoration-slate-300 hover:text-brand-700",
        className,
      )}
    >
      {other === "ar" ? t("lang.arabic") : t("lang.english")}
    </button>
  );
}
