"use client";

import { useCallback, useState } from "react";
import { CameraIcon } from "@repo/ui/icons";

interface PartImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  sizes?: string;
  /** Prefer full-size CDN variants for LCP/hero images only. */
  priority?: boolean;
  fill?: boolean;
  /**
   * Explicit eBay-style size token. Defaults to thumbnail for cards and
   * full-size when `priority` is set (gallery hero).
   */
  imageSize?: 140 | 300 | 500 | 1600;
}

// Same-origin nginx proxy in production; override for local dev so images
// load without the docker stack (nginx requires the url param unencoded,
// so we can't route this through a Next.js rewrite).
const IMG_PROXY_BASE = process.env.NEXT_PUBLIC_IMG_PROXY_BASE || "/img-proxy/";

function resolveEbaySize(
  priority: boolean,
  imageSize: PartImageProps["imageSize"],
  sizes?: string,
): 140 | 300 | 500 | 1600 {
  if (imageSize) return imageSize;
  if (priority) return 1600;
  // Card grids pass a multi-column sizes hint — keep payloads small.
  if (sizes && /25vw|33vw|50vw/.test(sizes)) return 300;
  return 500;
}

/** eBay's own codes for photos up to 140, 300, 500, 800 and 1600 px wide. */
const EBAY_CODE = { 140: 26, 300: 35, 500: 12, 800: 3, 1600: 57 } as const;
/** The other naming has no 800 px file; 960 is the next one up. */
const S_SIZE = { 140: 140, 300: 300, 500: 500, 800: 960, 1600: 1600 } as const;

function proxyUrl(
  src: string,
  size: keyof typeof EBAY_CODE,
): string {
  if (src.startsWith("http://") || src.startsWith("https://")) {
    // eBay names sizes in two ways: ".../s-l500.jpg" and ".../$_12.JPG?set_id=…".
    const url = src
      .replace(/\/s-l\d+\.(jpg|jpeg|png|webp)$/i, `/s-l${S_SIZE[size]}.$1`)
      .replace(/(i\.ebayimg\.com\/.*\/)\$_\d+\.(?=jpe?g|png|webp)/i, (_all, path: string) => `${path}$_${EBAY_CODE[size]}.`);
    return `${IMG_PROXY_BASE}?url=${url}`;
  }
  return src;
}

/**
 * Real listing photos come from many third-party seller CDNs, so we can't
 * guarantee every URL stays reachable. Routes external images through the
 * nginx proxy to bypass hotlinking restrictions. Falls back to a placeholder.
 *
 * Card/thumbnail callers should pass `sizes` (or `imageSize={300}`) so we do
 * not pull full `s-l1600` assets into grid layouts.
 */
function isSvgUrl(url: string): boolean {
  return /\.svg(?:\?.*)?$/i.test(url);
}

/**
 * Real listing photos come from many third-party seller CDNs, so we can't
 * guarantee every URL stays reachable. Routes external images through the
 * nginx proxy to bypass hotlinking restrictions. Falls back to a placeholder.
 *
 * Card/thumbnail callers should pass `sizes` (or `imageSize={300}`) so we do
 * not pull full `s-l1600` assets into grid layouts.
 */
export function PartImage({
  src,
  alt,
  className,
  sizes,
  priority = false,
  fill = true,
  imageSize,
}: PartImageProps) {
  const [errored, setErrored] = useState(false);
  // A photo can fail before React is ready to hear its error event.
  const checkEarlyFailure = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0 && img.currentSrc) setErrored(true);
  }, []);
  const size = resolveEbaySize(priority, imageSize, sizes);

  if (!src || errored || isSvgUrl(src)) {
    const thumbnail = imageSize === 140;
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-300 ${fill ? "absolute inset-0 h-full w-full" : ""} ${className ?? ""}`}
        role={alt ? "img" : undefined}
        aria-label={alt ? `No photo available for ${alt}` : undefined}
        aria-hidden={alt ? undefined : true}
      >
        <CameraIcon className={thumbnail ? "h-6 w-6" : "h-10 w-10"} />
        {!thumbnail && <span className="text-xs font-medium text-graphite-600">No photo</span>}
      </div>
    );
  }

  const proxied = proxyUrl(src, size);
  // The large photo on a product page: a phone needs half of the full width.
  const smaller = size === 1600 ? proxyUrl(src, 800) : proxied;
  const srcSet = smaller !== proxied ? `${smaller} 800w, ${proxied} 1600w` : undefined;

  return (
    // The marketplace proxy handles heterogeneous seller-CDN images and fallbacks.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={checkEarlyFailure}
      src={proxied}
      srcSet={srcSet}
      sizes={srcSet ? sizes ?? "100vw" : undefined}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={priority ? "high" : "auto"}
      referrerPolicy="no-referrer"
      className={
        fill
          ? `absolute inset-0 h-full w-full object-contain ${className ?? ""}`
          : className
      }
      onError={() => setErrored(true)}
    />
  );
}
