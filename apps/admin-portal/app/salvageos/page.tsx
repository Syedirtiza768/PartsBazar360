"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge, type BadgeTone } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { PageBody } from "@repo/ui/container";
import { DataTable, type Column } from "@repo/ui/data-table";
import { EmptyState } from "@repo/ui/empty-state";
import { PageHeader } from "@repo/ui/page-header";
import { useAdminAuth } from "@/lib/auth-context";
import { API_BASE_URL, apiFetch } from "@/lib/api";

const BASE = `${API_BASE_URL}/operations/salvageos`;

type Summary = {
  switches: {
    webhooksEnabled: boolean;
    webhookSecretSet: boolean;
    ordersEnabled: boolean;
    apiConfigured: boolean;
    sellerCount: number;
    ordersSince: string | null;
  };
  orderJobs: Record<string, number>;
  cancellations: Record<string, number>;
  webhookEvents: Record<string, number>;
};

type OrderJobRow = {
  id: string;
  sellerOrderId: string;
  orderId: string | null;
  orderNumber: string | null;
  sellerName: string | null;
  sellerOrderStatus: string | null;
  status: string;
  attempts: number;
  lastError: string | null;
  cancelStatus: string | null;
  cancelError: string | null;
  updatedAt: string;
};

type EventRow = {
  id: string;
  eventId: string;
  eventType: string;
  sellerOrderId: string | null;
  lastError: string | null;
  receivedAt: string;
};

const JOB_TONE: Record<string, BadgeTone> = {
  PENDING: "info",
  SENT: "success",
  EXCEPTION: "danger",
  SKIPPED: "neutral",
};
const CANCEL_TONE: Record<string, BadgeTone> = {
  PENDING: "info",
  DONE: "success",
  REFUSED: "warning",
  FAILED: "danger",
};

function label(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");
}

function errorMessage(data: unknown, fallback: string): string {
  const message = (data as { message?: unknown } | null)?.message;
  if (Array.isArray(message)) return message.join(" ");
  return typeof message === "string" ? message : fallback;
}

function Counts({ title, counts }: { title: string; counts: Record<string, number> }) {
  const entries = Object.entries(counts);
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {entries.length === 0 ? (
        <p className="mt-2 text-sm text-graphite-600">None yet</p>
      ) : (
        <dl className="mt-2 space-y-1 text-sm">
          {entries.map(([key, count]) => (
            <div key={key} className="flex justify-between gap-4">
              <dt className="text-graphite-600">{label(key)}</dt>
              <dd className="font-semibold tabular-nums text-slate-900">{count}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function Switch({ on, children }: { on: boolean; children: string }) {
  return (
    <Badge tone={on ? "success" : "neutral"} size="sm">
      {children}: {on ? "on" : "off"}
    </Badge>
  );
}

export default function SalvageOsPage() {
  const { token } = useAdminAuth();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [jobs, setJobs] = useState<OrderJobRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [view, setView] = useState<"attention" | "all">("attention");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [summaryRes, jobsRes, eventsRes] = await Promise.all([
        apiFetch(token, `${BASE}/summary`),
        apiFetch(token, `${BASE}/order-jobs?view=${view}`),
        apiFetch(token, `${BASE}/events?status=FAILED`),
      ]);
      if (!summaryRes.ok || !jobsRes.ok || !eventsRes.ok) {
        throw new Error("Could not load the SalvageOS status.");
      }
      setSummary((await summaryRes.json()) as Summary);
      setJobs((await jobsRes.json()) as OrderJobRow[]);
      setEvents((await eventsRes.json()) as EventRow[]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load the SalvageOS status.");
    } finally {
      setLoading(false);
    }
  }, [token, view]);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = async (url: string, id: string, done: string) => {
    setBusyId(id);
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch(token, url, { method: "POST" });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) throw new Error(errorMessage(data, "Retry failed."));
      setMessage(done);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Retry failed.");
    } finally {
      setBusyId(null);
    }
  };

  const jobColumns: Column<OrderJobRow>[] = [
    {
      key: "order",
      header: "Order",
      priority: "primary",
      cell: (row) =>
        row.orderId ? (
          <Link
            href={`/orders/${row.orderId}`}
            className="font-semibold text-brand-700 hover:underline"
          >
            #{row.orderNumber ?? row.orderId.slice(0, 8)}
          </Link>
        ) : (
          <span className="text-graphite-600">{row.sellerOrderId.slice(0, 8)}</span>
        ),
    },
    {
      key: "seller",
      header: "Seller",
      priority: "secondary",
      cell: (row) => <span className="text-xs text-graphite-600">{row.sellerName ?? "—"}</span>,
    },
    {
      key: "status",
      header: "SalvageOS",
      cell: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={JOB_TONE[row.status] ?? "neutral"} size="sm">
            {label(row.status)}
          </Badge>
          {row.cancelStatus && (
            <Badge tone={CANCEL_TONE[row.cancelStatus] ?? "neutral"} size="sm">
              Cancel {label(row.cancelStatus).toLowerCase()}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "problem",
      header: "Problem",
      cell: (row) => (
        <span className="break-anywhere text-xs text-graphite-700">
          {row.cancelError ?? row.lastError ?? "—"}
        </span>
      ),
    },
    {
      key: "updated",
      header: "Updated",
      cell: (row) => new Date(row.updatedAt).toLocaleString(),
    },
  ];

  const eventColumns: Column<EventRow>[] = [
    {
      key: "type",
      header: "Event",
      priority: "primary",
      cell: (row) => <span className="font-semibold text-slate-900">{row.eventType}</span>,
    },
    {
      key: "sellerOrder",
      header: "Seller order",
      priority: "secondary",
      cell: (row) => (
        <span className="text-xs text-graphite-600">{row.sellerOrderId ?? "—"}</span>
      ),
    },
    {
      key: "error",
      header: "Why it failed",
      cell: (row) => (
        <span className="break-anywhere text-xs text-graphite-700">{row.lastError ?? "—"}</span>
      ),
    },
    {
      key: "received",
      header: "Received",
      cell: (row) => new Date(row.receivedAt).toLocaleString(),
    },
  ];

  const switches = summary?.switches;

  return (
    <PageBody size="wide" className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow="Fulfilment"
        title="SalvageOS"
        description="Orders sent to the SalvageOS warehouse, cancellations, and status updates it sends back. Rows here need a person."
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

      {switches && (
        <section className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Switch on={switches.webhooksEnabled}>Status updates</Switch>
            <Switch on={switches.webhookSecretSet}>Webhook secret</Switch>
            <Switch on={switches.ordersEnabled}>Order sending</Switch>
            <Switch on={switches.apiConfigured}>API key and URL</Switch>
            <Badge tone="outline" size="sm">
              Sellers: {switches.sellerCount}
            </Badge>
            <Badge tone="outline" size="sm">
              Orders since:{" "}
              {switches.ordersSince
                ? new Date(switches.ordersSince).toLocaleString()
                : "not set"}
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Counts title="Orders" counts={summary.orderJobs} />
            <Counts title="Cancellations" counts={summary.cancellations} />
            <Counts title="Status updates received" counts={summary.webhookEvents} />
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">
            {view === "attention" ? "Orders that need attention" : "All orders sent or queued"}
          </h2>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={view === "attention" ? "primary" : "secondary"}
              onClick={() => setView("attention")}
            >
              Needs attention
            </Button>
            <Button
              size="sm"
              variant={view === "all" ? "primary" : "secondary"}
              onClick={() => setView("all")}
            >
              All
            </Button>
          </div>
        </div>
        <p className="text-sm text-graphite-600">
          &ldquo;Exception&rdquo; means the order was not sent: fix the reason shown, then retry.
          &ldquo;Cancel refused&rdquo; means SalvageOS had already shipped it, so arrange a return.
        </p>
        <DataTable
          caption="SalvageOS orders"
          rows={jobs}
          columns={jobColumns}
          getRowKey={(row) => row.id}
          tableFrom="lg"
          actions={(row) =>
            row.status === "EXCEPTION" || row.cancelStatus === "FAILED" ? (
              <Button
                size="sm"
                variant="secondary"
                loading={busyId === row.id}
                onClick={() =>
                  void retry(
                    `${BASE}/order-jobs/${row.id}/retry`,
                    row.id,
                    row.status === "EXCEPTION"
                      ? "The order will be sent again within a minute."
                      : "The cancellation will be sent again within a minute.",
                  )
                }
              >
                {row.status === "EXCEPTION" ? "Send again" : "Retry cancel"}
              </Button>
            ) : null
          }
          empty={
            <EmptyState
              title={loading ? "Loading…" : view === "attention" ? "Nothing needs attention" : "No orders yet"}
            />
          }
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Status updates that could not be applied</h2>
        <DataTable
          caption="Failed SalvageOS status updates"
          rows={events}
          columns={eventColumns}
          getRowKey={(row) => row.id}
          tableFrom="lg"
          actions={(row) => (
            <Button
              size="sm"
              variant="secondary"
              loading={busyId === row.id}
              onClick={() =>
                void retry(
                  `${BASE}/events/${row.id}/retry`,
                  row.id,
                  "The status update will be applied again within a minute.",
                )
              }
            >
              Apply again
            </Button>
          )}
          empty={<EmptyState title={loading ? "Loading…" : "No failed status updates"} />}
        />
      </section>
    </PageBody>
  );
}
