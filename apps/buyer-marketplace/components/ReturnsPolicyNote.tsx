"use client";

import Link from "next/link";
import { cn } from "@repo/ui/cn";
import { useT } from "@/lib/i18n/client";

/**
 * One line about returns, the same on the product page, cart and checkout.
 * It repeats the published policy and adds nothing to it.
 *
 * The published returns promise is the message "part.returnsSentence". Every
 * page prints that sentence and no other.
 */
export function ReturnsPolicyNote({ className }: { className?: string }) {
  const t = useT();
  return (
    <p className={cn("text-sm text-graphite-700", className)}>
      {t("part.returnsSentence")} <Link href="/return-policy" className="text-link">{t("part.returnsPolicy")}</Link>
    </p>
  );
}
