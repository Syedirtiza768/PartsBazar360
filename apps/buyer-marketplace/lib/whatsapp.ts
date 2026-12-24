import { WHATSAPP_NUMBER } from "@/lib/luxury-campaign";

/** A chat link, optionally with the first message filled in. Never pass private data. */
export function whatsappHref(message?: string): string {
  return `https://wa.me/${WHATSAPP_NUMBER}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
