import Link from "next/link";
import { buttonClasses } from "@repo/ui/button";
import { getT } from "@/lib/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return (
    <div className="mx-auto max-w-wide gutter py-14 lg:py-24">
      <h1 className="page-title">{t("account.notFoundTitle")}</h1>
      <p className="mt-3 max-w-[52ch] text-graphite-700">
        {t("account.notFoundIntro")}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/search" className={buttonClasses()}>{t("account.notFoundSeeAll")}</Link>
        <Link href="/support?category=GENERAL" className={buttonClasses({ variant: "outline" })}>{t("account.notFoundAsk")}</Link>
      </div>
    </div>
  );
}
