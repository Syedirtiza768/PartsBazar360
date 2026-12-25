"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";

const SIZES = [75, 150, 200];

export function PageSizeSelect({ current }: { current: number }) {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();

  const handleChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("pageSize", value);
    // Changing page size resets to the first page so the range stays valid.
    params.delete("page");
    router.push(`/search?${params.toString()}`);
  };

  return (
    <label className="flex shrink-0 items-center gap-2">
      <span className="hidden text-sm text-graphite-600 sm:inline">{t("listing.perPage")}</span>
      <span className="sr-only sm:hidden">{t("listing.resultsPerPage")}</span>
      <div className="relative">
        <select
          value={String(current)}
          onChange={(e) => handleChange(e.target.value)}
          className="h-11 w-auto cursor-pointer appearance-none truncate rounded-lg border border-slate-400 bg-white ps-3 pe-9 text-base text-graphite-950 hover:border-graphite-600 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/25 sm:w-auto"
        >
          {SIZES.map((n) => (
            <option key={n} value={String(n)}>
              {n}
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
