import type { Metadata } from "next";
import { PartsListForm } from "@/components/PartsListForm";
import { NOINDEX_ROBOTS } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Send a parts list | PartsBazar360",
  description: "Send part numbers and quantities in one request and get a price for all of them.",
  robots: NOINDEX_ROBOTS,
};

export default function PartsListPage() {
  return <PartsListForm />;
}
