"use client";

import { usePathname } from "next/navigation";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { useT } from "@/lib/i18n/client";
import { whatsappHref } from "@/lib/whatsapp";

/**
 * Floating chat link on a desktop. On phones chat is in the bottom bar
 * (MobileTabBar, StickyBuyBar), where it covers nothing.
 */
export function WhatsAppButton() {
  const pathname = usePathname() ?? "";
  const t = useT();
  if (pathname.startsWith("/checkout")) return null;

  return (
    <aside aria-label={t("account.whatsApp")} className="hidden lg:block">
      <a
        data-pb-ad="whatsapp"
        href={whatsappHref()}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t("account.whatsAppChat")}
        className="fixed bottom-6 end-6 z-sticky flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-colors hover:bg-[#1fb857]"
      >
        <WhatsAppGlyph className="h-7 w-7" />
      </a>
    </aside>
  );
}
