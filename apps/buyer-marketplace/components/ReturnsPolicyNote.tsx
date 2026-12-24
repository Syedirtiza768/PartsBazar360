import Link from "next/link";
import { cn } from "@repo/ui/cn";

/**
 * One line about returns, the same on the product page, cart and checkout.
 * It repeats the published policy and adds nothing to it.
 */
export function ReturnsPolicyNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-sm text-graphite-700", className)}>
      Eligible parts can be returned within 14 days of delivery. <Link href="/return-policy" className="text-link">Returns policy</Link>
    </p>
  );
}
