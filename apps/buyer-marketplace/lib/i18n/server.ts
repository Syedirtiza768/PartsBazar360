import { cookies } from "next/headers";
import { ARABIC_ENABLED, LANG_COOKIE, parseLang, translator, type Lang, type T } from "./index";

/**
 * The language of this request, for server components. Reading the cookie
 * makes a page render per request, so it is only read when Arabic is on.
 */
export async function getLang(): Promise<Lang> {
  if (!ARABIC_ENABLED) return "en";
  try {
    return parseLang((await cookies()).get(LANG_COOKIE)?.value);
  } catch {
    // Outside a request (a build-time render): English.
    return "en";
  }
}

export async function getT(): Promise<T> {
  return translator(await getLang());
}
