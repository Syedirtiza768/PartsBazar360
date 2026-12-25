"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { brandPath, categoryGroupPath, mayBePartNumberQuery } from "@repo/catalog-contracts";
import { CarIcon, ClockIcon, PackageIcon, SearchIcon, TagIcon, XIcon } from "@repo/ui/icons";
import { cn } from "@repo/ui/cn";
import { useConditionPreference } from "@/lib/condition-context";
import { useCurrency } from "@/lib/currency-context";
import { partHeading } from "@/lib/part-view";
import { handToSupport, looksLikeVin } from "@/lib/private-handoff";
import { clearRecentSearches, getRecentSearches, pushRecentSearch } from "@/lib/recent";
import { setSearchDraft, useSearchDraft } from "@/lib/search-draft";
import { useSearchSuggestions } from "@/lib/use-search-suggestions";
import { PartImage } from "./PartImage";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import { readArabicQuery } from "@/lib/i18n/arabic-search";
import { groupLabel } from "@/lib/i18n/groups";
import { handVinToGarage } from "@/lib/vin";

interface Option {
  key: string;
  group: string;
  icon: ReactNode;
  label: ReactNode;
  detail?: ReactNode;
  end?: ReactNode;
  run: () => void;
}

const GROUP_LABEL: Record<string, MessageKey> = {
  parts: "search.groupParts",
  browse: "search.groupBrowse",
  recent: "search.groupRecent",
};

/**
 * The one search field. `hero` is the large field on the home page, `header`
 * the compact one everywhere else; both edit the same draft text.
 */
export function SearchBox({ size = "header" }: { size?: "hero" | "header" }) {
  const router = useRouter();
  const uid = useId();
  const inputId = `${uid}-input`;
  const listId = `${uid}-list`;
  const { query } = useSearchDraft();
  const { format } = useCurrency();
  const { preference } = useConditionPreference();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recents, setRecents] = useState<string[]>([]);
  const [vinTyped, setVinTyped] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const text = query.trim();
  const { status, results } = useSearchSuggestions(query, open);
  const hero = size === "hero";
  const t = useT();

  useEffect(() => {
    if (open) setRecents(getRecentSearches().slice(0, 4));
  }, [open]);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };

  const go = (href: string) => {
    close();
    inputRef.current?.blur();
    router.push(href);
  };

  const search = (value: string, force = false) => {
    // Part titles are in English, so Arabic part words are read into English first.
    const clean = readArabicQuery(value.trim()).query;
    if (!clean) {
      inputRef.current?.focus();
      return;
    }
    // A VIN identifies a person's car. It does not go into an address.
    if (!force && looksLikeVin(clean)) {
      setVinTyped(true);
      close();
      return;
    }
    setVinTyped(false);
    setSearchDraft({ query: clean });
    pushRecentSearch(clean);
    const params = new URLSearchParams({ q: clean });
    // The remembered All / New / Used choice travels with the search, but
    // never with a possible part number: a listed number must not be hidden.
    if (preference && !mayBePartNumberQuery(clean)) params.set("condition", preference);
    go(`/search?${params.toString()}`);
  };

  const options = useMemo<Option[]>(() => {
    const list: Option[] = [];
    if (text.length >= 2) {
      list.push({
        key: "search",
        group: "",
        icon: <SearchIcon className="h-5 w-5" />,
        label: <>{t("search.searchFor")} <strong className="font-semibold text-graphite-950">{text}</strong></>,
        detail: mayBePartNumberQuery(text) ? t("search.numberHint") : undefined,
        run: () => search(text),
      });
    }
    for (const part of results?.parts.slice(0, 5) ?? []) {
      list.push({
        key: `part-${part.id}`,
        group: "parts",
        icon: (
          <span className="relative block h-12 w-12 overflow-hidden rounded bg-canvas-raised">
            {part.imageUrl ? (
              <PartImage src={part.imageUrl} alt="" imageSize={300} className="object-contain p-0.5" />
            ) : (
              <PackageIcon className="m-3 h-6 w-6 text-slate-400" />
            )}
          </span>
        ),
        label: partHeading({ ...part }, t),
        detail: part.minPrice != null ? <span className="price">{format(part.minPrice, part.currency)}</span> : undefined,
        run: () => go(`/part/${part.id}`),
      });
    }
    for (const name of results?.categoryGroups.slice(0, 2) ?? [])
      list.push({ key: `g-${name}`, group: "browse", icon: <TagIcon className="h-5 w-5" />, label: t("search.namedParts", { name: groupLabel(t, name) }), run: () => go(categoryGroupPath(name)) });
    for (const name of results?.categories.slice(0, 3) ?? [])
      list.push({ key: `c-${name}`, group: "browse", icon: <TagIcon className="h-5 w-5" />, label: name, run: () => go(`/search?category=${encodeURIComponent(name)}`) });
    for (const name of results?.makes.slice(0, 2) ?? [])
      list.push({ key: `m-${name}`, group: "browse", icon: <CarIcon className="h-5 w-5" />, label: t("search.listedFor", { name }), run: () => go(`/search?make=${encodeURIComponent(name)}`) });
    for (const name of results?.brands.slice(0, 2) ?? [])
      list.push({ key: `b-${name}`, group: "browse", icon: <TagIcon className="h-5 w-5" />, label: t("search.partsBy", { name }), run: () => go(brandPath(name)) });
    if (text.length < 2)
      for (const recent of recents)
        list.push({ key: `r-${recent}`, group: "recent", icon: <ClockIcon className="h-5 w-5" />, label: recent, run: () => search(recent) });
    return list;
    // `search` and `go` only close over stable setters and the preference.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, results, recents, preference, format, t]);

  const showList = open && (options.length > 0 || status === "error");

  useEffect(() => {
    if (active < 0) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      if (showList) {
        event.preventDefault();
        close();
      }
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (!options.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (current + step + options.length + (current < 0 && step < 0 ? 1 : 0)) % options.length);
    } else if (event.key === "Enter" && active >= 0 && options[active]) {
      event.preventDefault();
      options[active].run();
    }
  };

  let lastGroup = "";

  return (
    <div
      ref={rootRef}
      className="relative min-w-0 flex-1"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
      }}
    >
      <form
        role="search"
        aria-label={hero ? t("search.formHero") : t("search.formSite")}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          search(query);
        }}
        className={cn(
          "flex items-center rounded-lg border border-slate-400 bg-white transition-colors focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/25",
          hero ? "h-14 ps-4 pe-1.5" : "h-11 ps-3 pe-1",
        )}
      >
        <label htmlFor={inputId} className="sr-only">{t("search.label")}</label>
        <SearchIcon className="h-5 w-5 shrink-0 text-graphite-600" />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          dir="auto"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={active >= 0 && showList ? `${listId}-${active}` : undefined}
          value={query}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setSearchDraft({ query: event.target.value });
            setActive(-1);
            setOpen(true);
            setVinTyped(false);
          }}
          onKeyDown={onKeyDown}
          placeholder={hero ? t("search.placeholderHero") : t("search.placeholder")}
          className="h-full min-w-0 flex-1 border-0 bg-transparent px-2.5 text-base text-graphite-950 outline-none placeholder:text-graphite-600 focus:ring-0"
        />
        {query && (
          <button
            type="button"
            aria-label={t("search.clear")}
            onClick={() => {
              setSearchDraft({ query: "" });
              setVinTyped(false);
              inputRef.current?.focus();
            }}
            className="flex h-10 w-9 shrink-0 items-center justify-center rounded text-graphite-600 hover:text-graphite-950"
          >
            <XIcon className="h-4 w-4" />
          </button>
        )}
        <button
          type="submit"
          className={cn(
            "flex shrink-0 items-center justify-center rounded-md bg-brand-600 font-semibold text-white transition-colors hover:bg-brand-700",
            hero ? "h-11 min-w-11 px-3 text-base sm:px-6" : "h-9 min-w-9 px-2.5 text-sm",
          )}
        >
          <SearchIcon className={cn("h-5 w-5", hero && "sm:hidden")} />
          <span className={hero ? "sr-only sm:not-sr-only" : "sr-only"}>{t("search.submit")}</span>
        </button>
      </form>

      {vinTyped && (
        <div role="alert" className="absolute inset-x-0 top-full z-dropdown mt-2 rounded-lg border border-slate-300 bg-white p-4 shadow-overlay">
          <p className="font-semibold text-graphite-950">{t("search.vinTitle")}</p>
          <p className="mt-1 text-sm text-graphite-700">
            {t("search.vinText")}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <button
              type="button"
              className="text-link min-h-touch"
              data-vin-to-garage
              onClick={() => {
                // The number travels in this tab's storage, never in the address.
                handVinToGarage(text);
                setSearchDraft({ query: "" });
                setVinTyped(false);
                go("/garage");
              }}
            >
              {t("search.vinGarage")}
            </button>
            <button
              type="button"
              className="text-link min-h-touch"
              onClick={() => {
                handToSupport(`VIN: ${text}\nPart I need: `);
                setSearchDraft({ query: "" });
                setVinTyped(false);
                go("/support?category=FITMENT");
              }}
            >
              {t("search.vinAsk")}
            </button>
            <button type="button" className="text-link min-h-touch" onClick={() => search(text, true)}>
              {t("search.vinIsNumber")}
            </button>
          </div>
        </div>
      )}

      <div
        id={listId}
        role="listbox"
        aria-label={t("search.suggestions")}
        hidden={!showList}
        className="absolute inset-x-0 top-full z-dropdown mt-2 max-h-[min(30rem,60dvh)] overflow-y-auto overscroll-contain rounded-lg border border-slate-300 bg-white py-1.5 text-start shadow-overlay"
      >
        {showList &&
          options.map((option, index) => {
            const heading = option.group && option.group !== lastGroup ? option.group : null;
            lastGroup = option.group;
            return (
              <div key={option.key} role="presentation">
                {heading && (
                  <div role="presentation" className="flex items-center justify-between px-4 pb-1 pt-3">
                    <span className="text-sm font-semibold text-graphite-600">{GROUP_LABEL[heading] ? t(GROUP_LABEL[heading]) : heading}</span>
                    {heading === "recent" && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          clearRecentSearches();
                          setRecents([]);
                        }}
                        className="text-link text-sm"
                      >
                        {t("search.clearRecent")}
                      </button>
                    )}
                  </div>
                )}
                <div
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={active === index}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => active !== index && setActive(index)}
                  onClick={option.run}
                  className={cn("flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2", active === index && "bg-brand-50")}
                >
                  <span className="shrink-0 text-graphite-600">{option.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 break-words text-graphite-800">{option.label}</span>
                    {option.detail && <span className="block text-sm text-graphite-600">{option.detail}</span>}
                  </span>
                </div>
              </div>
            );
          })}
        {showList && status === "error" && (
          <p className="px-4 py-3 text-sm text-graphite-700">{t("search.suggestionsFailed")}</p>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {open && status === "ready" ? t("search.suggestionCount", { count: options.length }) : ""}
      </p>
    </div>
  );
}
