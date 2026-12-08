import { ExternalLinkIcon } from "@repo/ui/icons";
import { cn } from "@repo/ui/cn";
import Image from "next/image";

export const EBAY_STORE_URL = "https://www.ebay.com/str/partsbazar360";

function EbayLogo({ size }: { size: "header" | "default" }) {
  return (
    <Image
      src="/buyer/ebay-logo.png"
      alt="eBay"
      width={1100}
      height={480}
      sizes={size === "header" ? "38px" : "66px"}
      className={cn(
        "h-auto w-auto shrink-0 object-contain",
        size === "header" ? "h-4" : "h-7",
      )}
    />
  );
}

const VARIANT_CLASSES = {
  header:
    "inline-flex min-h-7 items-center gap-2 whitespace-nowrap border border-white/25 px-3 text-[10.5px] font-medium uppercase tracking-[0.14em] text-white transition-colors hover:border-white hover:bg-white hover:text-graphite-950",
  prominent:
    "inline-flex min-h-12 items-center justify-center gap-3 border border-stone-300 px-4 py-2.5 text-xs font-medium uppercase tracking-[0.18em] text-graphite-950 transition-colors hover:border-graphite-950 sm:px-5",
  menu:
    "flex min-h-12 w-full items-center justify-between gap-3 border border-stone-300 px-3 text-xs font-medium uppercase tracking-[0.14em] text-graphite-950 transition-colors hover:border-graphite-950",
} as const;

export function EbayStoreLink({
  variant = "prominent",
  className,
}: {
  variant?: keyof typeof VARIANT_CLASSES;
  className?: string;
}) {
  return (
    <a
      data-pb-ad="ebay"
      href={EBAY_STORE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(VARIANT_CLASSES[variant], className)}
      aria-label="Visit our Ebay Store (opens in a new tab)"
    >
      <EbayLogo size={variant === "header" ? "header" : "default"} />
      <span>Visit our Ebay Store</span>
      <ExternalLinkIcon className="h-4 w-4 shrink-0" />
    </a>
  );
}
