"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { PageBody } from "@repo/ui/container";
import { Checkbox, Input } from "@repo/ui/field";
import { PageHeader } from "@repo/ui/page-header";
import { useAdminAuth } from "@/lib/auth-context";
import { API_BASE_URL, apiFetch } from "@/lib/api";
import { PhotoHidingCard } from "./photo-hiding-card";

type CodSettings = {
  enabled: boolean;
  maxOrderAed: number;
  updatedAt: string | null;
  updatedBy: string | null;
};

const ENDPOINT = `${API_BASE_URL}/operations/settings/cash-on-delivery`;

export default function SettingsPage() {
  return (
    <>
      <PaymentSettings />
      <PhotoHidingCard />
    </>
  );
}

function PaymentSettings() {
  const { token } = useAdminAuth();
  const [saved, setSaved] = useState<CodSettings | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [maxOrderAed, setMaxOrderAed] = useState("5000");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = (settings: CodSettings) => {
    setSaved(settings);
    setEnabled(settings.enabled);
    setMaxOrderAed(String(settings.maxOrderAed));
  };

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      try {
        const res = await apiFetch(token, ENDPOINT);
        if (!res.ok) throw new Error("Could not load payment settings.");
        const data = (await res.json()) as CodSettings;
        if (active) apply(data);
      } catch (err: unknown) {
        if (active)
          setError(
            err instanceof Error ? err.message : "Could not load settings.",
          );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const cap = Number(maxOrderAed);
  const capValid = Number.isFinite(cap) && cap >= 1 && cap <= 100000;
  const dirty =
    saved != null &&
    (enabled !== saved.enabled || (capValid && cap !== saved.maxOrderAed));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!capValid) {
      setError("Enter an order cap between AED 1 and AED 100,000.");
      return;
    }
    if (
      saved &&
      enabled !== saved.enabled &&
      !confirm(
        enabled
          ? "Turn cash on delivery ON? UAE buyers will see it at checkout within a minute."
          : "Turn cash on delivery OFF? Buyers will no longer see it at checkout. Open COD orders are not affected.",
      )
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch(token, ENDPOINT, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, maxOrderAed: Math.round(cap) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(
          Array.isArray(data.message)
            ? data.message.join(" ")
            : data.message || "Could not save payment settings.",
        );
      apply(data as CodSettings);
      setMessage(
        (data as CodSettings).enabled
          ? "Cash on delivery is on for UAE orders."
          : "Cash on delivery is off.",
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not save payment settings.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageBody className="space-y-6">
      <PageHeader
        eyebrow="Checkout"
        title="Payment settings"
        description="Switch payment options on or off for the storefront. Changes apply within a minute, with no deploy."
      />

      {message && (
        <p
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700"
        >
          {message}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}

      <form
        onSubmit={save}
        className="max-w-2xl space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-card sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-slate-950">Cash on delivery (UAE)</h2>
          {loading ? (
            <Badge tone="neutral" size="sm">
              Loading
            </Badge>
          ) : (
            <Badge tone={saved?.enabled ? "success" : "danger"} size="sm">
              {saved?.enabled ? "On" : "Off"}
            </Badge>
          )}
        </div>
        <p className="text-sm text-graphite-600">
          Buyers delivering to the UAE can pay the courier in cash. The order is
          confirmed at checkout and stock is reserved; mark the cash collected
          or the parcel refused from the order page.
        </p>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <Checkbox
            checked={enabled}
            disabled={loading || saving}
            onChange={(event) => setEnabled(event.target.checked)}
            label="Offer cash on delivery at checkout"
          />
        </div>

        <Input
          label="Largest order allowed for cash on delivery (AED)"
          type="number"
          min="1"
          max="100000"
          step="1"
          required
          disabled={loading || saving}
          value={maxOrderAed}
          onChange={(event) => setMaxOrderAed(event.target.value)}
          hint="Bigger orders must pay by card or Tamara. A refused parcel costs two-way shipping."
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-graphite-600">
            {saved?.updatedAt
              ? `Last changed ${new Date(saved.updatedAt).toLocaleString()}`
              : "Never changed: off by default."}
          </p>
          <Button type="submit" loading={saving} disabled={loading || !dirty}>
            Save
          </Button>
        </div>
      </form>
    </PageBody>
  );
}
