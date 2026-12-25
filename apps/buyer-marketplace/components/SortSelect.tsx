"use client";

import { useRouter, useSearchParams } from "next/navigation";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";

const OPTIONS: Array<{ value: string; label: MessageKey }> = [
  { value: "relevance", label: "listing.sortBestMatch" },
  { value: "recommended", label: "listing.sortRecommended" },
  { value: "newest", label: "listing.sortNewest" },
  { value: "price_asc", label: "listing.sortPriceAsc" },
  { value: "price_desc", label: "listing.sortPriceDesc" },
];

/**
 * `path` is where the sorted list lives: `/search` by default, or a
 * category, brand or vehicle landing page. `keyword` says whether there is a
 * search term to rank by; without one "Best match" means nothing and the
 * list opens on "Recommended" instead.
 */
export function SortSelect({
  current,
  path = "/search",
  keyword = true,
}: {
  current: string;
  path?: string;
  keyword?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const options = OPTIONS.filter((option) => option.value !== (keyword ? "recommended" : "relevance"));

  const handleChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("sort", value);
    params.delete("page");
    router.push(`${path}?${params.toString()}`);
  };

  return (
    <label className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
      <span className="hidden text-sm text-graphite-600 sm:inline">{t("listing.sort")}</span>
      <span className="sr-only sm:hidden">{t("listing.sortResults")}</span>
      <div className="relative min-w-0 flex-1 sm:flex-none">
        <select
          value={current}
          onChange={(e) => handleChange(e.target.value)}
          className="h-11 w-full cursor-pointer appearance-none truncate rounded-lg border border-slate-400 bg-white ps-3 pe-9 text-base text-graphite-950 hover:border-graphite-600 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/25 sm:w-auto"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {t(opt.label)}
            </option>
          ))}
        </select>
        <svg
          className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-graphite-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </label>
  );
}
