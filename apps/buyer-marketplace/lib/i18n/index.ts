/**
 * The storefront's two languages. English is the source: every message has an
 * English text, and the Arabic file must have the same keys (the type checks
 * it). Part titles, descriptions and category names come from the catalogue and
 * stay in English in both languages.
 *
 * Arabic is off unless the build sets NEXT_PUBLIC_ARABIC=1. While it is off no
 * page reads the language cookie, so pages are cached exactly as before.
 */
import { shellAr, shellEn } from "./messages/shell";
import { partAr, partEn } from "./messages/part";
import { listingAr, listingEn } from "./messages/listing";
import { checkoutAr, checkoutEn } from "./messages/checkout";
import { accountAr, accountEn } from "./messages/account";

export type Lang = "en" | "ar";

export const LANG_COOKIE = "pb_lang";
export const ARABIC_ENABLED = process.env.NEXT_PUBLIC_ARABIC === "1";

const EN = { ...shellEn, ...partEn, ...listingEn, ...checkoutEn, ...accountEn };
const AR: Record<keyof typeof EN, string> = { ...shellAr, ...partAr, ...listingAr, ...checkoutAr, ...accountAr };

export type MessageKey = keyof typeof EN;
export type Vars = Record<string, string | number>;
export type T = (key: MessageKey, vars?: Vars) => string;

export function parseLang(value: string | null | undefined): Lang {
  return ARABIC_ENABLED && value === "ar" ? "ar" : "en";
}

export function dirOf(lang: Lang): "ltr" | "rtl" {
  return lang === "ar" ? "rtl" : "ltr";
}

/** `{name}` in a message is replaced by `vars.name`. A missing one is left as written. */
export function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

export function translate(lang: Lang, key: MessageKey, vars?: Vars): string {
  const text = (lang === "ar" ? AR[key] : EN[key]) ?? EN[key] ?? key;
  return fill(text, vars);
}

export function translator(lang: Lang): T {
  return (key, vars) => translate(lang, key, vars);
}

/** Every message in both languages, for the review sheet and the tests. */
export function allMessages(): Array<{ key: MessageKey; en: string; ar: string }> {
  return (Object.keys(EN) as MessageKey[]).map((key) => ({ key, en: EN[key], ar: AR[key] }));
}

/**
 * Western digits in both languages: part numbers, prices and years are read
 * against labels, invoices and the old part.
 */
export function numberLocale(lang: Lang): string {
  return lang === "ar" ? "ar-AE-u-nu-latn" : "en-US";
}
