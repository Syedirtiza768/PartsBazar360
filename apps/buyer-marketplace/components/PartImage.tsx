"use client";

import { useCallback, useState } from "react";
import { CameraIcon } from "@repo/ui/icons";
import { useT } from "@/lib/i18n/client";
import { lightPhoto, originalPhoto, type ImageSize } from "@/lib/listing-image";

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
  imageSize?: ImageSize;
  /** Called once the photo has loaded, or failed for good. */
  onSettled?: () => void;
}

function resolveEbaySize(
  priority: boolean,
  imageSize: PartImageProps["imageSize"],
  sizes?: string,
): ImageSize {
  if (imageSize) return imageSize;
  if (priority) return 1600;
  // Card grids pass a multi-column sizes hint — keep payloads small.
  if (sizes && /25vw|33vw|50vw/.test(sizes)) return 300;
  return 500;
}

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
  onSettled,
}: PartImageProps) {
  const t = useT();
  const size = resolveEbaySize(priority, imageSize, sizes);
  const light = src ? lightPhoto(src, size) : null;
  // The lighter file first, then the seller's own, then the placeholder.
  const [failed, setFailed] = useState(0);
  const lastTry = light ? 1 : 0;
  const errored = failed > lastTry;
  const fail = useCallback(() => {
    // Not `n + 1`: one failure can be reported twice, below and by the event.
    setFailed(failed + 1);
    if (failed >= lastTry) onSettled?.();
  }, [failed, lastTry, onSettled]);
  // A photo can load or fail before React is ready to hear the event.
  const checkEarly = useCallback((img: HTMLImageElement | null) => {
    if (!img?.complete || !img.currentSrc) return;
    if (img.naturalWidth === 0) fail(); else onSettled?.();
  }, [fail, onSettled]);

  if (!src || errored || isSvgUrl(src)) {
    const thumbnail = imageSize === 140;
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-300 ${fill ? "absolute inset-0 h-full w-full" : ""} ${className ?? ""}`}
        role={alt ? "img" : undefined}
        aria-label={alt ? t("part.noPhotoFor", { name: alt }) : undefined}
        aria-hidden={alt ? undefined : true}
      >
        <CameraIcon className={thumbnail ? "h-6 w-6" : "h-10 w-10"} />
        {!thumbnail && <span className="text-xs font-medium text-graphite-600">{t("part.noPhoto")}</span>}
      </div>
    );
  }

  const photo = light && failed === 0 ? light : originalPhoto(src, size);

  return (
    // The marketplace proxy handles heterogeneous seller-CDN images and fallbacks.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={failed}
      ref={checkEarly}
      src={photo.src}
      srcSet={photo.srcSet}
      sizes={photo.srcSet ? sizes ?? "100vw" : undefined}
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
      onLoad={onSettled}
      onError={fail}
    />
  );
}
