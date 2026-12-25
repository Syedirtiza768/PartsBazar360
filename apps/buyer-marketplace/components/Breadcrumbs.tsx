import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@repo/ui/icons";
import { getT } from "@/lib/i18n/server";

export interface Crumb {
  href?: string;
  label: string;
}

/** The full trail, or on a phone one link back to the level above. */
export async function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  const t = await getT();
  const parent = crumbs.slice(0, -1).filter((crumb) => crumb.href).at(-1);
  return (
    <nav aria-label={t("listing.breadcrumb")} className="min-w-0">
      {parent?.href && (
        <Link href={parent.href} className="-ms-1 inline-flex min-h-touch max-w-full items-center gap-1 text-sm font-medium text-graphite-700 hover:text-brand-700 sm:hidden">
          <ChevronLeftIcon className="h-4 w-4 shrink-0 rtl:rotate-180" />
          <span className="truncate">{parent.label}</span>
        </Link>
      )}
      <ol className="scroll-rail items-center gap-1.5 text-sm text-graphite-600 max-sm:hidden">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={`${crumb.label}-${i}`} className="flex min-w-0 items-center gap-1.5">
              {i > 0 && <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-slate-300 rtl:rotate-180" />}
              {crumb.href && !last ? (
                <Link
                  href={crumb.href}
                  className="flex min-h-9 shrink-0 items-center whitespace-nowrap transition-colors hover:text-brand-600"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  className="max-w-[60vw] truncate font-medium text-slate-700 sm:max-w-none"
                  aria-current={last ? "page" : undefined}
                >
                  {crumb.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
