"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "@repo/ui/icons";
import { cn } from "@repo/ui/cn";
import { useBodyScrollLock } from "@repo/ui/use-body-scroll-lock";
import { useFocusTrap } from "@repo/ui/use-focus-trap";
import { useT } from "@/lib/i18n/client";
import { originalPhoto } from "@/lib/listing-image";
import { PartImage } from "./PartImage";

/**
 * The photo has a margin and rarely fills its frame, so a phone needs less than
 * the full width: the 640 px file, or 800 px on a very sharp screen. Tapping
 * the photo opens the full-size one.
 */
const STAGE_SIZES = "(max-width: 639px) and (min-resolution: 2.5dppx) 65vw, (max-width: 639px) 80vw, (max-width: 1023px) 100vw, 720px";

/**
 * Normalize an image URL for deduplication: strip query params, upgrade
 * eBay size tokens to a canonical size, and lower-case.
 */
function normalizeForDedup(url: string): string {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname
      .replace(/\/s-l\d+\.(jpg|jpeg|png|webp)$/i, '/s-l1600.$1')
      .replace(/\/\$_\d+\.(jpg|jpeg|png|webp)$/i, '/$_57.$1');
    return `${parsed.origin}${pathname}`.toLowerCase();
  } catch {
    return url
      .replace(/\/s-l\d+\.(jpg|jpeg|png|webp)$/i, '/s-l1600.$1')
      .replace(/\/\$_\d+\.(jpg|jpeg|png|webp)$/i, '/$_57.$1')
      .replace(/\?.*$/, '')
      .toLowerCase();
  }
}

function isSvgUrl(url: string): boolean {
  return /\.svg(?:\?.*)?$/i.test(url);
}

/**
 * Product gallery: a strip of photos that follows the finger, edge to edge on
 * a phone, with tap-to-zoom lightbox, thumbnails
 * and keyboard navigation (arrows in the lightbox, Escape to close).
 */
export function ImageGallery({
  images,
  title,
  imageAlt,
  fallback,
  caption,
}: {
  images: string[];
  title: string;
  imageAlt?: string;
  /** Shown in place of the gallery when there is no photo to show. */
  fallback: ReactNode;
  /** What to say under the photo on screen, when it needs saying. */
  caption?: (image: string) => string | null;
}) {
  const t = useT();
  // Deduplicate by normalized URL ignoring eBay size variants and query-param
  // tracking duplicates (e.g. `?set_id=8800005007`). Also drop SVGs — seller
  // listing images should never be SVGs.
  const seen = new Set<string>();
  const allImages = (images || []).filter(Boolean);
  const uniqueImages: string[] = [];
  for (const img of allImages) {
    if (isSvgUrl(img)) continue;
    const norm = normalizeForDedup(img);
    if (!seen.has(norm)) {
      seen.add(norm);
      uniqueImages.push(img);
    }
  }
  const hasImages = uniqueImages.length > 0;

  const [index, setIndex] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  // On a slow phone the small photos delay the large one, so they and the
  // neighbouring photos wait until it is there.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (document.readyState === "complete") { setLoaded(true); return; }
    const done = () => setLoaded(true);
    window.addEventListener("load", done, { once: true });
    return () => window.removeEventListener("load", done);
  }, []);
  const showRest = useCallback(() => setLoaded(true), []);
  const lightboxRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);

  const clamped = Math.min(index, Math.max(0, uniqueImages.length - 1));
  const active = hasImages ? uniqueImages[clamped] : undefined;

  const step = useCallback(
    (dir: 1 | -1) => {
      if (uniqueImages.length < 2) return;
      setIndex((i) => (i + dir + uniqueImages.length) % uniqueImages.length);
    },
    [uniqueImages.length],
  );

  // The strip follows the chosen photo (thumbnail, arrow, lightbox). A swipe
  // works the other way round: onScroll reads the photo it settled on.
  useEffect(() => {
    const track = trackRef.current;
    if (!track || Math.round(track.scrollLeft / track.clientWidth) === clamped) return;
    track.scrollTo({ left: clamped * track.clientWidth, behavior: "instant" });
  }, [clamped]);

  // Shared hooks rather than a local `body.style.overflow = "hidden"`, which
  // iOS Safari ignores for the document scroller: the page kept scrolling
  // behind the zoom and restored to the wrong offset on close.
  useBodyScrollLock(lightbox);
  useFocusTrap(lightboxRef, lightbox);

  useEffect(() => {
    if (!lightbox) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setLightbox(false);
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [lightbox, step]);

  if (!hasImages) return <>{fallback}</>;

  return (
    <div>
      {/* Main stage */}
      <div className="group relative aspect-[4/3] overflow-hidden border-slate-200 bg-white max-sm:-gutter max-sm:border-y sm:rounded-xl sm:border lg:aspect-[8/7]">
          <div
            ref={trackRef}
            dir="ltr"
            className="no-scrollbar flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
            onScroll={(event) => {
              const track = event.currentTarget;
              const at = track.scrollLeft / track.clientWidth;
              // Only once it has settled on a photo, not halfway between two.
              if (Math.abs(at - Math.round(at)) < 0.02) setIndex(Math.round(at));
            }}
          >
            {uniqueImages.map((image, i) => (
              // Only the photo on screen exists for a keyboard or screen reader.
              <div key={image} aria-hidden={i === clamped ? undefined : true} className="relative h-full w-full shrink-0 snap-center snap-always">
                {(i === clamped || (loaded && Math.abs(i - clamped) <= 1)) && (
                  <PartImage src={image} alt={i === clamped ? imageAlt || title : ""} className="object-contain p-2 sm:p-4" priority={i === 0} imageSize={1600} sizes={STAGE_SIZES} onSettled={showRest} />
                )}
                <button
                  type="button"
                  onClick={() => setLightbox(true)}
                  aria-label={t("part.enlargePhoto")}
                  tabIndex={i === clamped ? 0 : -1}
                  className="absolute inset-0 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
                />
              </div>
            ))}
          </div>

        {uniqueImages.length > 1 && (
          <>
            <span dir="ltr" className="pointer-events-none absolute bottom-3 end-3 rounded-full bg-graphite-950/80 px-2.5 py-1 text-xs font-medium tabular-nums text-white">
              {clamped + 1} / {uniqueImages.length}
            </span>
            {/* A phone has the swipe and the thumbnails. */}
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label={t("part.previousPhoto")}
              className="absolute left-2 top-1/2 hidden touch-target -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-graphite-700 transition-all hover:bg-white hover:text-slate-900 lg:flex"
            >
              <ChevronLeftIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label={t("part.nextPhoto")}
              className="absolute right-2 top-1/2 hidden touch-target -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-graphite-700 transition-all hover:bg-white hover:text-slate-900 lg:flex"
            >
              <ChevronRightIcon className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {active && caption?.(active) && <p className="mt-2 text-sm text-graphite-700">{caption(active)}</p>}

      {uniqueImages.length > 1 && (
        <div className="scroll-rail mt-2 gap-2 pb-1 sm:mt-3" role="group" aria-label={t("part.photos")}>
          {uniqueImages.slice(0, 16).map((img, i) => (
            <button
              key={img}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={t("part.photoOf", { index: i + 1, count: uniqueImages.length })}
              aria-current={i === clamped || undefined}
              className={cn(
                "relative h-14 w-14 shrink-0 sm:h-16 sm:w-16 overflow-hidden rounded-lg border bg-white transition-colors",
                i === clamped ? "border-brand-600 ring-1 ring-brand-600" : "border-slate-300 hover:border-slate-500",
              )}
            >
              {loaded && <PartImage src={img} alt="" className="object-contain p-1" imageSize={140} />}
            </button>
          ))}
        </div>
      )}

      {/* Lightbox */}
      {lightbox && active && (
        <div
          ref={lightboxRef}
          className="fixed inset-0 z-modal flex h-dvh flex-col bg-graphite-950/95 animate-fade-in"
          role="dialog"
          aria-modal="true"
          tabIndex={-1}
          aria-label={t("part.enlargedPhoto", { title })}
        >
          {/* pt-safe keeps the close control clear of the status bar / notch
              when the zoom goes edge to edge. */}
          <div className="flex shrink-0 items-center justify-between gutter py-3 pt-safe">
            <p className="text-sm font-medium tabular-nums text-slate-300">
              {clamped + 1} / {uniqueImages.length}
            </p>
            <button
              type="button"
              onClick={() => setLightbox(false)}
              aria-label={t("part.closeZoom")}
              className="flex touch-target items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <XIcon className="h-6 w-6" />
            </button>
          </div>

          <div
            className="relative min-h-0 flex-1"
            onTouchStart={(event) => { touchX.current = event.touches.length === 1 ? event.touches[0]!.clientX : null; }}
            onTouchEnd={(event) => {
              const end = event.changedTouches[0]?.clientX;
              // Not while pinch-zoomed: there a drag moves around the photo.
              const zoomed = (window.visualViewport?.scale ?? 1) > 1.05;
              if (!zoomed && touchX.current !== null && end !== undefined && Math.abs(end - touchX.current) > 40) step(end < touchX.current ? 1 : -1);
              touchX.current = null;
            }}
          >
            {/* The proxy requests the original high-resolution asset for the zoom surface. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={originalPhoto(active, 1600).src}
              referrerPolicy="no-referrer"
              onError={(event) => {
                // As in PartImage: a host may refuse our proxy and not the shopper.
                const img = event.currentTarget;
                const direct = new URL(active, window.location.href).href;
                if (img.src !== direct) img.src = direct;
              }}
              alt={imageAlt || title}
              className="absolute inset-0 h-full w-full object-contain p-4 sm:p-10"
            />
            {uniqueImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  aria-label={t("part.previousPhoto")}
                  className="absolute left-3 top-1/2 flex touch-target -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                >
                  <ChevronLeftIcon className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  aria-label={t("part.nextPhoto")}
                  className="absolute right-3 top-1/2 flex touch-target -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                >
                  <ChevronRightIcon className="h-6 w-6" />
                </button>
              </>
            )}
          </div>

          {uniqueImages.length > 1 && (
            <div className="scroll-rail shrink-0 justify-start gap-2 gutter py-4 pb-safe-b-4 sm:justify-center">
              {uniqueImages.slice(0, 16).map((img, i) => (
                <button
                  key={`lb-${img}-${i}`}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={t("part.photoNumber", { index: i + 1 })}
                  className={cn(
                    "relative h-14 w-14 shrink-0 overflow-hidden rounded-md border-2 bg-white transition-colors",
                    i === clamped ? "border-brand-400" : "border-transparent opacity-60 hover:opacity-100",
                  )}
                >
                  <PartImage src={img} alt="" className="object-contain p-0.5" imageSize={140} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
