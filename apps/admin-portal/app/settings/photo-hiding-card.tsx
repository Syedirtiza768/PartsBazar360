"use client";

import { useEffect, useState } from "react";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { PageBody } from "@repo/ui/container";
import { useAdminAuth } from "@/lib/auth-context";
import { API_BASE_URL, apiFetch } from "@/lib/api";

type PhotoHidingSettings = {
  enabled: boolean;
  unusableCount: number;
  updatedAt: string | null;
  updatedBy: string | null;
};

const ENDPOINT = `${API_BASE_URL}/operations/settings/photo-hiding`;

export function PhotoHidingCard() {
  const { token } = useAdminAuth();
  const [settings, setSettings] = useState<PhotoHidingSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      try {
        const res = await apiFetch(token, ENDPOINT);
        if (!res.ok) throw new Error();
        const data = (await res.json()) as PhotoHidingSettings;
        if (active) setSettings(data);
      } catch {
        if (active) setError("Could not load the photo setting.");
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const count = settings?.unusableCount.toLocaleString() ?? "";

  const toggle = async () => {
    if (!settings) return;
    const enabled = !settings.enabled;
    if (
      !confirm(
        enabled
          ? `Hide ${count} listings that have no usable photo? They leave search, category pages and sitemaps within a few minutes.`
          : "Show listings without a usable photo again?",
      )
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch(token!, ENDPOINT, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw new Error();
      setSettings((await res.json()) as PhotoHidingSettings);
    } catch {
      setError("Could not save the photo setting.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageBody className="space-y-4">
      <section className="max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-slate-950">
            Listings without a usable photo
          </h2>
          <Badge
            tone={!settings ? "neutral" : settings.enabled ? "success" : "danger"}
            size="sm"
          >
            {!settings ? "Loading" : settings.enabled ? "Hidden" : "Shown"}
          </Badge>
        </div>
        <p className="text-sm text-graphite-600">
          A listing is hidden only when none of its photos shows the part: they
          are missing, broken, catalogue diagrams, or drawings of a used part. If
          any photo does, it moves to the front and the listing stays. Nothing is
          deleted, and a direct link still opens.
        </p>
        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-graphite-600">
            {settings
              ? `${count} listings had no usable photo at the last daily check.`
              : ""}
          </p>
          <Button
            type="button"
            loading={saving}
            disabled={!settings || (!settings.enabled && !settings.unusableCount)}
            onClick={toggle}
          >
            {settings?.enabled ? "Show them again" : "Hide them"}
          </Button>
        </div>
      </section>
    </PageBody>
  );
}
