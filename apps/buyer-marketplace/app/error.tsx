"use client";

import Link from "next/link";
import { Button, buttonClasses } from "@repo/ui/button";
import { useT } from "@/lib/i18n/client";

/** The page could not be built, usually because the catalogue did not answer. */
export default function PageError() {
  const t = useT();
  return (
    <div className="mx-auto max-w-wide gutter py-14 lg:py-24">
      <h1 className="page-title">{t("account.errorTitle")}</h1>
      <p className="mt-3 max-w-[52ch] text-graphite-700">
        {t("account.errorIntro")}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button onClick={() => window.location.reload()}>{t("common.tryAgain")}</Button>
        <Link href="/support?category=GENERAL" className={buttonClasses({ variant: "outline" })}>{t("account.errorAskHelp")}</Link>
      </div>
    </div>
  );
}
