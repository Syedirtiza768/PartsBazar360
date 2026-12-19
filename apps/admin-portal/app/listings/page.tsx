"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { PART_TYPES, PART_TYPE_LABELS } from "@repo/catalog-contracts";
import { Badge, type BadgeTone } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { PageBody } from "@repo/ui/container";
import { Input, Select, Textarea } from "@repo/ui/field";
import { PageHeader } from "@repo/ui/page-header";
import { useAdminAuth } from "@/lib/auth-context";
import { API_BASE_URL, apiFetch } from "@/lib/api";

type Listing = {
  id: string;
  status: string;
  price: number;
  sellerBasePrice: number | null;
  currency: string;
  shippingCost: number | null;
  /** Set when staff fixed the price; RealTrack syncs and bulk reprices then keep it. */
  priceLockedAt: string | null;
  condition: string;
  partType: string;
  sellerSku: string | null;
  quantity: number;
  updatedAt: string;
  seller: { id: string; name: string };
  part: {
    id: string;
    slug: string | null;
    title: string;
    brand: string | null;
    manufacturerPartNumber: string | null;
    category: string | null;
    imageUrl: string | null;
    /** Full gallery in display order; shared by every listing of this part. */
    imageUrls: string[];
    /** RealTrack syncs keep this gallery (staff edited it). */
    imagesLocked: boolean;
    listingCount: number;
    weightKg: number | null;
  };
};

type ListingPage = {
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
  items: Listing[];
};

type Seller = { id: string; name: string };

/** Statuses staff can set from a row. */
const STATUSES = ["ACTIVE", "PAUSED", "OUT_OF_STOCK", "REVIEW"] as const;
/**
 * Statuses the list can filter by. INACTIVE ("Ended") is set when the seller
 * ends the listing in RealTrack or a sync drops it; staff can't pick it.
 */
const FILTER_STATUSES = [...STATUSES, "INACTIVE"] as const;
const STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Active",
  PAUSED: "Paused",
  OUT_OF_STOCK: "Out of stock",
  REVIEW: "In review",
  INACTIVE: "Ended",
};
const STATUS_TONES: Record<string, BadgeTone> = {
  ACTIVE: "success",
  PAUSED: "warning",
  OUT_OF_STOCK: "danger",
  REVIEW: "info",
  INACTIVE: "neutral",
};
const PAGE_SIZE = 25;

type NewListingForm = {
  sellerId: string;
  title: string;
  brand: string;
  manufacturerPartNumber: string;
  oeNumbers: string;
  category: string;
  partType: string;
  condition: string;
  price: string;
  currency: string;
  shippingCost: string;
  quantity: string;
  weightKg: string;
  sellerSku: string;
  description: string;
  status: string;
  imageUrls: string[];
};

const EMPTY_FORM: NewListingForm = {
  sellerId: "",
  title: "",
  brand: "",
  manufacturerPartNumber: "",
  oeNumbers: "",
  category: "",
  partType: "AFTERMARKET",
  condition: "NEW",
  price: "",
  currency: "USD",
  shippingCost: "",
  quantity: "1",
  weightKg: "",
  sellerSku: "",
  description: "",
  status: "ACTIVE",
  imageUrls: [],
};

async function errorMessage(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  if (typeof body?.message === "string") return body.message;
  if (Array.isArray(body?.message)) return body.message.join(", ");
  return fallback;
}

/** External photos go through the same-origin proxy (hotlink protection); uploads are same-origin already. */
function imageSrc(url: string) {
  return /^https?:\/\//i.test(url) ? `/img-proxy/?url=${url}` : url;
}

function money(amount: number, currency: string) {
  return `${currency} ${amount.toFixed(2)}`;
}

/** Price + shipping editor for one listing row. */
function ListingRow({
  listing,
  token,
  onSaved,
}: {
  listing: Listing;
  token: string;
  onSaved: (listing: Listing) => void;
}) {
  const [price, setPrice] = useState(String(listing.price));
  const [shipping, setShipping] = useState(
    listing.shippingCost == null ? "" : String(listing.shippingCost),
  );
  const [status, setStatus] = useState(listing.status);
  const [locked, setLocked] = useState(listing.priceLockedAt != null);
  const [showPhotos, setShowPhotos] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  // Show the saved values after a save (or a reload of this row) without
  // remounting the row, so an open Photos panel and its edits stay put.
  useEffect(() => {
    setPrice(String(listing.price));
    setShipping(listing.shippingCost == null ? "" : String(listing.shippingCost));
    setStatus(listing.status);
    setLocked(listing.priceLockedAt != null);
  }, [listing.price, listing.shippingCost, listing.status, listing.priceLockedAt]);

  // A status staff can't set (e.g. INACTIVE) is still shown as the current
  // choice, rather than the select silently displaying its first option.
  const statusOptions: readonly string[] = (STATUSES as readonly string[]).includes(
    listing.status,
  )
    ? STATUSES
    : [...STATUSES, listing.status];

  const priceNum = Number(price);
  const shippingValue = shipping.trim() === "" ? null : Number(shipping);
  const dirty =
    priceNum !== listing.price ||
    shippingValue !== listing.shippingCost ||
    status !== listing.status ||
    locked !== (listing.priceLockedAt != null);

  async function save() {
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setNote({ ok: false, text: "Price must be above 0." });
      return;
    }
    if (shippingValue !== null && (!Number.isFinite(shippingValue) || shippingValue < 0)) {
      setNote({ ok: false, text: "Shipping must be 0 or more, or blank." });
      return;
    }
    const body: Record<string, unknown> = {};
    if (priceNum !== listing.price) body.price = priceNum;
    if (body.price !== undefined || locked !== (listing.priceLockedAt != null)) {
      body.priceLocked = locked;
    }
    if (shippingValue !== listing.shippingCost) body.shippingCost = shippingValue;
    if (status !== listing.status) body.status = status;

    setSaving(true);
    setNote(null);
    try {
      const response = await apiFetch(
        token,
        `${API_BASE_URL}/admin/listings/${encodeURIComponent(listing.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) {
        throw new Error(await errorMessage(response, "Could not save listing."));
      }
      const saved = (await response.json()) as Listing;
      onSaved(saved);
      setNote({ ok: true, text: "Saved" });
      setTimeout(() => setNote(null), 2500);
    } catch (err) {
      setNote({
        ok: false,
        text: err instanceof Error ? err.message : "Could not save listing.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
      <div className="flex min-w-0 gap-3">
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
          {listing.part.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageSrc(listing.part.imageUrl)}
              alt=""
              className="h-full w-full object-contain"
              loading="lazy"
            />
          ) : null}
        </div>
        <div className="min-w-0">
          <p className="line-clamp-2 text-sm font-semibold text-slate-950">
            {listing.part.title}
          </p>
          <p className="mt-1 text-xs text-graphite-600">
            {[listing.part.brand, listing.part.manufacturerPartNumber, listing.sellerSku && `SKU ${listing.sellerSku}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-graphite-600">
            <Badge tone={STATUS_TONES[listing.status] ?? "neutral"} size="sm">
              {STATUS_LABELS[listing.status] ?? listing.status}
            </Badge>
            {listing.priceLockedAt && (
              <Badge tone="info" size="sm">
                Price locked
              </Badge>
            )}
            {listing.part.imagesLocked && (
              <Badge tone="info" size="sm">
                Photos locked
              </Badge>
            )}
            <button
              type="button"
              className="font-medium text-brand-700 underline-offset-2 hover:underline"
              onClick={() => setShowPhotos((open) => !open)}
              aria-expanded={showPhotos}
            >
              {showPhotos ? "Hide photos" : `Photos (${listing.part.imageUrls.length})`}
            </button>
            <span>{listing.seller.name}</span>
            <span>Qty {listing.quantity}</span>
            {listing.part.slug && (
              <a
                href={`/parts/${listing.part.slug}`}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-brand-700 underline-offset-2 hover:underline"
              >
                View on site
              </a>
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[8.5rem_8.5rem_9rem_auto] sm:items-end">
        <Input
          label={`Price (${listing.currency})`}
          type="number"
          min="0.01"
          step="0.01"
          inputMode="decimal"
          value={price}
          onChange={(event) => {
            setPrice(event.target.value);
            // A hand-typed price should survive the next RealTrack sync.
            setLocked(true);
          }}
        />
        <Input
          label="Shipping (AED)"
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          placeholder="Calculated"
          value={shipping}
          onChange={(event) => setShipping(event.target.value)}
        />
        <Select
          label="Status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          {statusOptions.map((value) => (
            <option key={value} value={value}>
              {STATUS_LABELS[value] ?? value}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <Button onClick={save} loading={saving} disabled={!dirty || saving} size="md">
            Save
          </Button>
          {note && (
            <span
              role={note.ok ? "status" : "alert"}
              className={
                "text-xs font-medium " +
                (note.ok ? "text-emerald-700" : "text-red-700")
              }
            >
              {note.text}
            </span>
          )}
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs text-graphite-700">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-slate-300"
          checked={locked}
          onChange={(event) => setLocked(event.target.checked)}
        />
        Lock price — RealTrack syncs and bulk reprices won&apos;t change it
      </label>
      </div>
      {showPhotos && (
        <ListingPhotos
          listing={listing}
          token={token}
          onSaved={onSaved}
          onClose={() => setShowPhotos(false)}
        />
      )}
    </li>
  );
}

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/**
 * Ordered photo list editor: upload (JPEG/PNG/WebP via the API), add by https
 * link, reorder and remove. The first photo is the main image.
 */
function PhotoGallery({
  urls,
  onChange,
  token,
  max,
  onError,
  onBusyChange,
}: {
  urls: string[];
  onChange: (urls: string[]) => void;
  token: string;
  max: number;
  onError: (message: string | null) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [link, setLink] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const room = max - urls.length;

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const chosen = Array.from(files).slice(0, Math.min(8, room));
    if (chosen.length === 0) return onError(`A listing can have up to ${max} photos.`);
    const tooBig = chosen.find((file) => file.size > MAX_UPLOAD_BYTES);
    if (tooBig) return onError(`${tooBig.name} is larger than 8 MB.`);
    const data = new FormData();
    chosen.forEach((file) => data.append("files", file));
    setUploading(true);
    onBusyChange?.(true);
    onError(null);
    try {
      const response = await apiFetch(token, `${API_BASE_URL}/admin/listings/images`, {
        method: "POST",
        body: data,
      });
      if (!response.ok) {
        throw new Error(await errorMessage(response, "Could not upload photos."));
      }
      const body = (await response.json()) as { urls: string[] };
      onChange([...urls, ...body.urls].slice(0, max));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not upload photos.");
    } finally {
      setUploading(false);
      onBusyChange?.(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function addLink() {
    const url = link.trim();
    if (!/^https:\/\/\S+$/i.test(url)) return onError("Photo links must start with https://");
    if (urls.includes(url)) return onError("That photo is already in the list.");
    if (room <= 0) return onError(`A listing can have up to ${max} photos.`);
    onError(null);
    onChange([...urls, url]);
    setLink("");
  }

  function move(index: number, target: number) {
    if (target < 0 || target >= urls.length) return;
    const next = [...urls];
    const [photo] = next.splice(index, 1);
    next.splice(target, 0, photo!);
    onChange(next);
  }

  return (
    <div>
      <div className="mt-3 flex flex-wrap gap-3">
        {urls.length === 0 && (
          <p className="text-xs text-graphite-600">No photos yet.</p>
        )}
        {urls.map((url, index) => (
          <div
            key={url}
            className={
              "relative h-24 w-24 overflow-hidden rounded-lg border bg-slate-50 " +
              (index === 0 ? "border-brand-500 ring-1 ring-brand-500" : "border-slate-200")
            }
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageSrc(url)}
              alt={`Photo ${index + 1}`}
              className="h-full w-full object-contain"
              loading="lazy"
            />
            {index === 0 ? (
              <span className="absolute left-0 top-0 rounded-br bg-brand-600 px-1.5 text-[10px] font-semibold text-white">
                Main
              </span>
            ) : (
              <button
                type="button"
                className="absolute left-0 top-0 rounded-br bg-white/90 px-1.5 text-[10px] font-medium text-brand-700"
                onClick={() => move(index, 0)}
                aria-label={`Make photo ${index + 1} the main image`}
              >
                Make main
              </button>
            )}
            <div className="absolute inset-x-0 bottom-0 flex justify-between bg-white/90 text-xs">
              <button
                type="button"
                className="px-1.5 py-0.5 disabled:opacity-30"
                onClick={() => move(index, index - 1)}
                disabled={index === 0}
                aria-label={`Move photo ${index + 1} earlier`}
              >
                ←
              </button>
              <button
                type="button"
                className="px-1.5 py-0.5 font-medium text-red-700"
                onClick={() => onChange(urls.filter((_, i) => i !== index))}
                aria-label={`Remove photo ${index + 1}`}
              >
                Remove
              </button>
              <button
                type="button"
                className="px-1.5 py-0.5 disabled:opacity-30"
                onClick={() => move(index, index + 1)}
                disabled={index === urls.length - 1}
                aria-label={`Move photo ${index + 1} later`}
              >
                →
              </button>
            </div>
          </div>
        ))}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="sr-only"
        aria-label="Choose photos to upload"
        onChange={(event) => void upload(event.target.files)}
      />
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Button
          type="button"
          variant="outline"
          loading={uploading}
          disabled={uploading || room <= 0}
          onClick={() => fileInput.current?.click()}
        >
          Upload photos
        </Button>
        <div className="w-72 max-w-full">
          <Input
            label="Or add a photo link"
            type="url"
            placeholder="https://…"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addLink();
              }
            }}
          />
        </div>
        <Button type="button" variant="outline" onClick={addLink} disabled={!link.trim()}>
          Add link
        </Button>
      </div>
    </div>
  );
}

/** Photo editor for an existing listing; saves the whole gallery at once. */
function ListingPhotos({
  listing,
  token,
  onSaved,
  onClose,
}: {
  listing: Listing;
  token: string;
  onSaved: (listing: Listing) => void;
  onClose: () => void;
}) {
  const [urls, setUrls] = useState(listing.part.imageUrls);
  const [locked, setLocked] = useState(listing.part.imagesLocked);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const changed =
    urls.length !== listing.part.imageUrls.length ||
    urls.some((url, index) => url !== listing.part.imageUrls[index]);
  const dirty = changed || locked !== listing.part.imagesLocked;

  function edit(next: string[]) {
    setUrls(next);
    // Hand-edited photos should survive the next RealTrack sync.
    setLocked(true);
  }

  async function save() {
    const body: Record<string, unknown> = { imagesLocked: locked };
    if (changed) body.imageUrls = urls;
    setSaving(true);
    setNote(null);
    try {
      const response = await apiFetch(
        token,
        `${API_BASE_URL}/admin/listings/${encodeURIComponent(listing.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) throw new Error(await errorMessage(response, "Could not save photos."));
      onSaved((await response.json()) as Listing);
      setNote({ ok: true, text: "Photos saved" });
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : "Could not save photos." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 lg:col-span-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">
          Photos <span className="font-normal text-graphite-600">({urls.length})</span>
        </p>
        <p className="text-xs text-graphite-600">
          JPEG, PNG or WebP up to 8 MB, or an https link. The first photo is the main image.
        </p>
      </div>
      {listing.part.listingCount > 1 && (
        <p className="mt-2 text-xs font-medium text-amber-800">
          These photos belong to the part, so all {listing.part.listingCount} listings of it
          show the change.
        </p>
      )}
      <PhotoGallery
        urls={urls}
        onChange={edit}
        token={token}
        max={1000}
        onError={(text) => setNote(text ? { ok: false, text } : null)}
        onBusyChange={setBusy}
      />
      <label className="mt-3 flex items-center gap-2 text-xs text-graphite-700">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-slate-300"
          checked={locked}
          onChange={(event) => setLocked(event.target.checked)}
        />
        Lock photos — RealTrack syncs won&apos;t replace them
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button onClick={save} loading={saving} disabled={!dirty || saving || busy}>
          Save photos
        </Button>
        <Button
          variant="outline"
          disabled={saving}
          onClick={() => {
            setUrls(listing.part.imageUrls);
            setLocked(listing.part.imagesLocked);
            setNote(null);
            onClose();
          }}
        >
          {dirty ? "Discard" : "Close"}
        </Button>
        {note && (
          <span
            role={note.ok ? "status" : "alert"}
            className={"text-xs font-medium " + (note.ok ? "text-emerald-700" : "text-red-700")}
          >
            {note.text}
          </span>
        )}
      </div>
    </div>
  );
}

function NewListingPanel({
  token,
  sellers,
  onCreated,
  onCancel,
}: {
  token: string;
  sellers: Seller[];
  onCreated: (listing: Listing) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<NewListingForm>(EMPTY_FORM);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof NewListingForm>(key: K, value: NewListingForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const price = Number(form.price);
    const quantity = Number(form.quantity);
    const shippingCost = form.shippingCost.trim() === "" ? null : Number(form.shippingCost);
    const weightKg = form.weightKg.trim() === "" ? undefined : Number(form.weightKg);
    if (!form.sellerId) return setError("Choose the seller this listing belongs to.");
    if (!form.title.trim()) return setError("Enter a title.");
    if (!Number.isFinite(price) || price <= 0) return setError("Enter a price above 0.");
    if (!Number.isInteger(quantity) || quantity < 0)
      return setError("Quantity must be a whole number, 0 or more.");
    if (shippingCost !== null && (!Number.isFinite(shippingCost) || shippingCost < 0))
      return setError("Shipping must be 0 or more, or left blank.");
    if (weightKg !== undefined && (!Number.isFinite(weightKg) || weightKg <= 0))
      return setError("Weight must be above 0 kg, or left blank.");

    setSaving(true);
    setError(null);
    try {
      const response = await apiFetch(token, `${API_BASE_URL}/admin/listings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sellerId: form.sellerId,
          title: form.title,
          brand: form.brand || undefined,
          manufacturerPartNumber: form.manufacturerPartNumber || undefined,
          oeNumbers: form.oeNumbers || undefined,
          category: form.category || undefined,
          description: form.description || undefined,
          partType: form.partType,
          condition: form.condition,
          price,
          currency: form.currency,
          shippingCost,
          quantity,
          weightKg,
          sellerSku: form.sellerSku || undefined,
          status: form.status,
          imageUrls: form.imageUrls,
        }),
      });
      if (!response.ok) {
        throw new Error(await errorMessage(response, "Could not create listing."));
      }
      onCreated((await response.json()) as Listing);
      setForm({ ...EMPTY_FORM, sellerId: form.sellerId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create listing.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-card sm:p-6"
    >
      <div>
        <h2 className="text-xl font-bold text-slate-950">New listing</h2>
        <p className="mt-1 text-sm text-graphite-600">
          Creates a catalog part and an offer for the chosen seller. It appears on
          the storefront as soon as it is saved as Active with stock.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Seller"
          required
          value={form.sellerId}
          onChange={(event) => set("sellerId", event.target.value)}
        >
          <option value="">Choose a seller</option>
          {sellers.map((seller) => (
            <option key={seller.id} value={seller.id}>
              {seller.name}
            </option>
          ))}
        </Select>
        <Select
          label="Status after saving"
          value={form.status}
          onChange={(event) => set("status", event.target.value)}
        >
          <option value="ACTIVE">Active (visible to buyers)</option>
          <option value="PAUSED">Paused (hidden)</option>
        </Select>
      </div>

      <Input
        label="Title"
        required
        maxLength={250}
        value={form.title}
        onChange={(event) => set("title", event.target.value)}
        placeholder="Front brake pad set for Toyota Land Cruiser 2016-2021"
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Input
          label="Brand"
          value={form.brand}
          onChange={(event) => set("brand", event.target.value)}
          placeholder="Bosch"
        />
        <Input
          label="Part number (MPN)"
          value={form.manufacturerPartNumber}
          onChange={(event) => set("manufacturerPartNumber", event.target.value)}
        />
        <Input
          label="Seller SKU"
          value={form.sellerSku}
          onChange={(event) => set("sellerSku", event.target.value)}
          hint="Defaults to the part number."
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Input
          label="OE numbers"
          value={form.oeNumbers}
          onChange={(event) => set("oeNumbers", event.target.value)}
          hint="Separate with commas."
        />
        <Input
          label="Category"
          value={form.category}
          onChange={(event) => set("category", event.target.value)}
          placeholder="Brake Pads"
        />
        <Select
          label="Part type"
          value={form.partType}
          onChange={(event) => set("partType", event.target.value)}
        >
          {PART_TYPES.map((value) => (
            <option key={value} value={value}>
              {PART_TYPE_LABELS[value]}
            </option>
          ))}
        </Select>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Select
          label="Condition"
          value={form.condition}
          onChange={(event) => set("condition", event.target.value)}
        >
          <option value="NEW">New</option>
          <option value="USED">Used</option>
          <option value="REFURBISHED">Refurbished</option>
        </Select>
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
          <Input
            label="Price"
            required
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={form.price}
            onChange={(event) => set("price", event.target.value)}
          />
          <Select
            label="Currency"
            value={form.currency}
            onChange={(event) => set("currency", event.target.value)}
          >
            <option value="USD">USD</option>
            <option value="AED">AED</option>
          </Select>
        </div>
        <Input
          label="Shipping per item (AED)"
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          placeholder="Calculated"
          value={form.shippingCost}
          onChange={(event) => set("shippingCost", event.target.value)}
          hint="Blank = calculated from weight and destination. 0 = free."
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Input
          label="Quantity in stock"
          required
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          value={form.quantity}
          onChange={(event) => set("quantity", event.target.value)}
        />
        <Input
          label="Weight (kg)"
          type="number"
          min="0.001"
          step="0.001"
          inputMode="decimal"
          value={form.weightKg}
          onChange={(event) => set("weightKg", event.target.value)}
          hint="Used for calculated shipping."
        />
      </div>

      <Textarea
        label="Description"
        maxLength={5000}
        value={form.description}
        onChange={(event) => set("description", event.target.value)}
      />

      <div>
        <p className="text-sm font-semibold text-slate-900">Photos</p>
        <p className="mt-1 text-xs text-graphite-600">
          JPEG, PNG or WebP, up to 8 MB each and 12 per listing. The first photo is the main image.
        </p>
        <PhotoGallery
          urls={form.imageUrls}
          onChange={(urls) => set("imageUrls", urls)}
          token={token}
          max={12}
          onError={setError}
          onBusyChange={setUploading}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5">
        <Button type="submit" loading={saving} disabled={saving || uploading}>
          Create listing
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export default function ListingsPage() {
  const { token, user } = useAdminAuth();
  const isAdmin = user?.role === "ADMIN";
  const [data, setData] = useState<ListingPage | null>(null);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [search, setSearch] = useState("");
  const [sellerId, setSellerId] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function load(nextPage = page) {
    if (!token || !isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        limit: String(PAGE_SIZE),
        status,
      });
      if (search.trim()) params.set("search", search.trim());
      if (sellerId) params.set("sellerId", sellerId);
      const response = await apiFetch(token, `${API_BASE_URL}/admin/listings?${params}`);
      if (!response.ok) {
        throw new Error(await errorMessage(response, "Could not load listings."));
      }
      setData((await response.json()) as ListingPage);
      setPage(nextPage);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load listings.");
    } finally {
      setLoading(false);
    }
  }

  async function loadSellers() {
    if (!token || !isAdmin) return;
    try {
      const response = await apiFetch(token, `${API_BASE_URL}/operations/sellers/onboarding`);
      if (!response.ok) return;
      const body = await response.json().catch(() => []);
      if (!Array.isArray(body)) return;
      setSellers(
        body
          .filter((seller): seller is { id: string; name?: string | null } =>
            Boolean(seller && typeof seller.id === "string"),
          )
          .map((seller) => ({ id: seller.id, name: seller.name?.trim() || seller.id }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
    } catch {
      // The seller filter stays empty if the directory is unavailable.
    }
  }

  useEffect(() => {
    void load(1);
    void loadSellers();
    // Load once the admin session is ready; filters reload via the Search button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, isAdmin]);

  function replaceListing(updated: Listing) {
    setData((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item) => (item.id === updated.id ? updated : item)),
          }
        : current,
    );
  }

  if (user && !isAdmin) {
    return (
      <PageBody size="wide">
        <PageHeader
          eyebrow="Catalog"
          title="Listings"
          description="Listing management is restricted to platform administrators."
        />
      </PageBody>
    );
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <PageBody size="wide" className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow="Catalog"
        title="Listings"
        description="Find any seller's listing to change its price, shipping charge or status, or create a custom listing."
        actions={
          !creating && (
            <Button
              onClick={() => {
                setCreating(true);
                setMessage(null);
              }}
            >
              New listing
            </Button>
          )
        }
      />

      {message && (
        <p
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700"
        >
          {message}
        </p>
      )}

      {creating && token && (
        <NewListingPanel
          token={token}
          sellers={sellers}
          onCancel={() => setCreating(false)}
          onCreated={(listing) => {
            setCreating(false);
            setMessage(
              `Created “${listing.part.title}” for ${listing.seller.name} at ${money(listing.price, listing.currency)}.`,
            );
            setData((current) =>
              current
                ? { ...current, total: current.total + 1, items: [listing, ...current.items] }
                : current,
            );
          }}
        />
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void load(1);
        }}
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
      >
        <Input
          label="Search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Title, part number, SKU or listing ID"
        />
        <Select label="Seller" value={sellerId} onChange={(event) => setSellerId(event.target.value)}>
          <option value="">All sellers</option>
          {sellers.map((seller) => (
            <option key={seller.id} value={seller.id}>
              {seller.name}
            </option>
          ))}
        </Select>
        <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="ALL">All statuses</option>
          {FILTER_STATUSES.map((value) => (
            <option key={value} value={value}>
              {STATUS_LABELS[value]}
            </option>
          ))}
        </Select>
        <Button type="submit" loading={loading}>
          Search
        </Button>
      </form>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}

      <section className="rounded-xl border border-slate-200 bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h2 className="font-bold text-slate-950">
            {data ? `${data.total.toLocaleString()} listings` : "Listings"}
          </h2>
          <p className="text-xs text-graphite-600">
            Shipping blank = calculated at checkout from weight and destination.
          </p>
        </div>
        {loading && !data && <p className="p-4 text-sm text-graphite-600">Loading listings...</p>}
        {data && data.items.length === 0 && (
          <p className="p-4 text-sm text-graphite-600">No listings match these filters.</p>
        )}
        {data && data.items.length > 0 && token && (
          <ul className="divide-y divide-slate-200">
            {data.items.map((listing) => (
              <ListingRow
                key={listing.id}
                listing={listing}
                token={token}
                onSaved={replaceListing}
              />
            ))}
          </ul>
        )}
        {data && data.total > data.limit && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => void load(page - 1)}
            >
              Previous
            </Button>
            <span className="text-graphite-600">
              Page {page} of {totalPages.toLocaleString()}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={!data.hasMore || loading}
              onClick={() => void load(page + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </section>
    </PageBody>
  );
}
