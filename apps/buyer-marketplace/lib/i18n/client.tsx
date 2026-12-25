"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { translator, type Lang, type T } from "./index";

const LanguageContext = createContext<Lang>("en");

export function LanguageProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <LanguageContext.Provider value={lang}>{children}</LanguageContext.Provider>;
}

export function useLang(): Lang {
  return useContext(LanguageContext);
}

/** The message reader for client components. */
export function useT(): T {
  const lang = useContext(LanguageContext);
  return useMemo(() => translator(lang), [lang]);
}
