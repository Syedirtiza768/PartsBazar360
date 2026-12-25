import type { ReactNode } from "react";
import { translator } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";

/**
 * For pages that exist in English only: the policies, the guides and the
 * campaign page. In Arabic the page says so and keeps its text left-to-right.
 * Legal text is not machine-translated: a wrong word there binds the shop.
 */
export async function EnglishOnly({ children }: { children: ReactNode }) {
  const lang = await getLang();
  if (lang === "en") return <>{children}</>;
  return (
    <>
      <p data-english-only className="mx-auto max-w-wide gutter pt-4 text-sm font-medium text-graphite-700">
        {translator(lang)("lang.englishOnly")}
      </p>
      <div lang="en" dir="ltr">{children}</div>
    </>
  );
}
