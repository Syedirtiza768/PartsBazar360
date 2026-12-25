"use client";

import Link from "next/link";
import { Button } from "@repo/ui/button";
import { useAuth } from "@/lib/auth-context";
import { useTradeAccount } from "@/lib/trade";

/**
 * The order as a document to print or save as a PDF, with the buyer's
 * company details when their trade account is approved.
 *
 * It is an order summary, not a tax invoice: it states no supplier tax
 * number and no VAT amount, because the business has not supplied them.
 * The print style sheet (globals.css) leaves the order on the page and takes
 * the site's menus and buttons off it.
 */
export function OrderDocument({ orderNumber }: { orderNumber?: string | null }) {
  const { isAuthenticated } = useAuth();
  const { account } = useTradeAccount();
  const approved = account?.status === "APPROVED" ? account : null;

  return (
    <div className="panel p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Order document</h2>
      {approved ? (
        <dl className="mt-2 space-y-1">
          <div><dt className="text-sm text-graphite-600">Company</dt><dd className="break-words font-semibold" dir="auto">{approved.companyName}</dd></div>
          {approved.taxNumber && <div><dt className="text-sm text-graphite-600">Tax registration number</dt><dd className="part-number ltr-isolate">{approved.taxNumber}</dd></div>}
          {approved.tradeLicenceNo && <div><dt className="text-sm text-graphite-600">Trade licence</dt><dd className="part-number ltr-isolate">{approved.tradeLicenceNo}</dd></div>}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-graphite-700 print:hidden">
          {account?.status === "PENDING"
            ? "Your company details appear here once your trade account is approved."
            : <>Buying for a company? <Link href="/account/trade" className="text-link">{isAuthenticated ? "Add your company details" : "Open a trade account"}</Link> and they are printed here.</>}
        </p>
      )}
      <p className="mt-3 hidden text-sm text-graphite-800 print:block">
        Order {orderNumber ?? ""} from PartsBazar360, operated by Superior New &amp; Used Auto Spare Parts LLC (Trade Licence No. 2115291). This is an order summary, not a tax invoice.
      </p>
      <Button variant="outline" className="mt-3 print:hidden" onClick={() => window.print()}>Print or save as PDF</Button>
    </div>
  );
}
