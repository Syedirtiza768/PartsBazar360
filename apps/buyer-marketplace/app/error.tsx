"use client";

import Link from "next/link";
import { Button, buttonClasses } from "@repo/ui/button";

/** The page could not be built, usually because the catalogue did not answer. */
export default function PageError() {
  return (
    <div className="mx-auto max-w-wide gutter py-14 lg:py-24">
      <h1 className="page-title">This page didn&apos;t load</h1>
      <p className="mt-3 max-w-[52ch] text-graphite-700">
        The problem is on our side. Your cart and saved parts are still here. Try again in a moment.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button onClick={() => window.location.reload()}>Try again</Button>
        <Link href="/support?category=GENERAL" className={buttonClasses({ variant: "outline" })}>Ask us for help</Link>
      </div>
    </div>
  );
}
