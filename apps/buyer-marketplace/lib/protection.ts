/**
 * What stands behind a purchase, as the part page states it.
 *
 * Returns repeat the published policy. Warranty is the owner's decision and
 * has not been made: while a condition's entry is null, the page says nothing
 * about warranty. Set a sentence here once the terms are agreed and the
 * policy page states them; do not write terms the business has not approved.
 */
import { translator, type T } from "./i18n";

export const WARRANTY_BY_CONDITION: Record<"new" | "used", string | null> = {
  new: null,
  used: null,
};

export function warrantyText(isUsed: boolean): string | null {
  return WARRANTY_BY_CONDITION[isUsed ? "used" : "new"];
}

/**
 * The first message of a fit check on WhatsApp. It names the part and leaves
 * the chassis number for the buyer to type: a VIN never goes into a link.
 */
export function fitCheckMessage(name: string, number?: string | null, t: T = translator("en")): string {
  const part = [name, number].filter(Boolean).join(", ");
  return t("part.fitCheckMessage", { part });
}
