"use client";

import { usePathname } from "next/navigation";
import { WhatsAppGlyph } from "@/components/luxury/WhatsAppGlyph";
import { WHATSAPP_NUMBER } from "@/lib/luxury-campaign";

export function WhatsAppButton() {
  // The /luxury campaign page has its own sticky WhatsApp bar with a
  // pre-filled enquiry; a second, generic bubble above it is just noise.
  if (usePathname()?.startsWith("/luxury")) return null;

  return (
    <a
      data-pb-ad="whatsapp"
      href={`https://wa.me/${WHATSAPP_NUMBER}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] right-6 z-dropdown flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-[#25D366] focus:ring-offset-2 lg:bottom-6"
    >
      <WhatsAppGlyph className="h-8 w-8" />
    </a>
  );
}
