"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { PageBody } from "@repo/ui/container";
import { PageHeader } from "@repo/ui/page-header";
import { useAdminAuth } from "@/lib/auth-context";
import { API_BASE_URL, apiFetch } from "@/lib/api";

type Status = "PENDING" | "APPROVED" | "REJECTED";

type TradeAccount = {
  id: string;
  companyName: string;
  tradeLicenceNo: string | null;
  taxNumber: string | null;
  contactName: string | null;
  city: string | null;
  country: string | null;
  status: Status;
  reviewNote: string | null;
  createdAt: string;
  user: { id: string; email: string | null; phone: string | null; name: string | null } | null;
};

const FILTERS: Array<{ value: Status | ""; label: string }> = [
  { value: "PENDING", label: "To review" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Not approved" },
  { value: "", label: "All" },
];

/**
 * Trade account applications from the storefront. Approving one records who
 * the company is: its name and tax number are then printed on its order
 * documents. It changes no price.
 */
export default function TradeAccountsPage() {
  const { token } = useAdminAuth();
  const [filter, setFilter] = useState<Status | "">("PENDING");
  const [accounts, setAccounts] = useState<TradeAccount[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const res = await apiFetch(token, `${API_BASE_URL}/trade/admin/accounts${filter ? `?status=${filter}` : ""}`);
      if (!res.ok) throw new Error("Could not load trade accounts.");
      setAccounts((await res.json()) as TradeAccount[]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load trade accounts.");
    }
  }, [token, filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (id: string, status: "APPROVED" | "REJECTED") => {
    setBusy(id);
    setError(null);
    try {
      const res = await apiFetch(token, `${API_BASE_URL}/trade/admin/accounts/${id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, note: notes[id] ?? "" }),
      });
      if (!res.ok) throw new Error("The decision was not saved. Try again.");
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "The decision was not saved.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Trade accounts"
        description="Workshops and traders who gave their company details on the storefront. Approving one prints its company name and tax number on its order documents. It changes no price."
      />
      <PageBody>
        <div className="mb-4 flex flex-wrap gap-2">
          {FILTERS.map((option) => (
            <Button key={option.label} variant={filter === option.value ? "primary" : "outline"} size="sm" onClick={() => setFilter(option.value)}>
              {option.label}
            </Button>
          ))}
        </div>
        {error && <p role="alert" className="mb-4 font-medium text-red-700">{error}</p>}
        {!accounts ? (
          <p role="status">Loading…</p>
        ) : accounts.length === 0 ? (
          <p>No trade accounts here.</p>
        ) : (
          <ul className="space-y-4">
            {accounts.map((account) => (
              <li key={account.id} className="rounded-lg border border-slate-300 bg-white p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="text-lg font-semibold">{account.companyName}</h2>
                  <Badge tone={account.status === "APPROVED" ? "success" : account.status === "REJECTED" ? "danger" : "warning"}>
                    {account.status === "APPROVED" ? "Approved" : account.status === "REJECTED" ? "Not approved" : "To review"}
                  </Badge>
                </div>
                <dl className="mt-2 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
                  <div><dt className="inline text-slate-600">Trade licence: </dt><dd className="inline">{account.tradeLicenceNo ?? "not given"}</dd></div>
                  <div><dt className="inline text-slate-600">Tax number: </dt><dd className="inline">{account.taxNumber ?? "not given"}</dd></div>
                  <div><dt className="inline text-slate-600">Contact: </dt><dd className="inline">{[account.contactName ?? account.user?.name, account.user?.phone, account.user?.email].filter(Boolean).join(", ") || "not given"}</dd></div>
                  <div><dt className="inline text-slate-600">Place: </dt><dd className="inline">{[account.city, account.country].filter(Boolean).join(", ") || "not given"}</dd></div>
                  <div><dt className="inline text-slate-600">Applied: </dt><dd className="inline">{new Date(account.createdAt).toLocaleDateString("en-GB")}</dd></div>
                  {account.reviewNote && <div><dt className="inline text-slate-600">Note to the buyer: </dt><dd className="inline">{account.reviewNote}</dd></div>}
                </dl>
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <label className="min-w-[16rem] flex-1 text-sm">
                    <span className="mb-1 block text-slate-700">Note the buyer will see (optional)</span>
                    <input
                      className="h-10 w-full rounded-md border border-slate-400 px-3"
                      maxLength={300}
                      value={notes[account.id] ?? ""}
                      onChange={(event) => setNotes({ ...notes, [account.id]: event.target.value })}
                    />
                  </label>
                  {account.status !== "APPROVED" && (
                    <Button onClick={() => void decide(account.id, "APPROVED")} loading={busy === account.id}>Approve</Button>
                  )}
                  {account.status !== "REJECTED" && (
                    <Button variant="outline" onClick={() => void decide(account.id, "REJECTED")} loading={busy === account.id}>Do not approve</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </PageBody>
    </>
  );
}
