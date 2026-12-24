"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@repo/ui/cn";

const LINKS = [
  { href: "/account", label: "Account" },
  { href: "/account/purchases", label: "Orders" },
  { href: "/account/returns", label: "Returns" },
  { href: "/garage", label: "Garage" },
  { href: "/watchlist", label: "Saved parts" },
  { href: "/account/alerts", label: "Alerts" },
  { href: "/account/quotes", label: "Quotes" },
  { href: "/account/trade", label: "Trade account" },
  { href: "/account/settings", label: "Settings" },
];

export function AccountShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  return (
    <div className="mx-auto max-w-wide gutter pb-16 pt-4 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12 lg:pt-10">
      <nav aria-label="Account" className="print:hidden -mx-4 mb-6 border-b border-slate-300 sm:-mx-6 lg:mx-0 lg:mb-0 lg:border-0">
        <ul className="no-scrollbar flex overflow-x-auto px-2 sm:px-4 lg:block lg:p-0">
          {LINKS.map(({ href, label }) => {
            const active = href === "/account" ? /^\/account\/?$/.test(pathname) : pathname.startsWith(href);
            return (
              <li key={href} className="shrink-0">
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-touch items-center border-b-2 px-2.5 lg:border-b-0 lg:border-s-2 lg:px-3",
                    active ? "border-brand-600 font-semibold text-graphite-950" : "border-transparent hover:text-brand-700",
                  )}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
