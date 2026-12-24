import Link from "next/link";
import { buttonClasses } from "@repo/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-wide gutter py-14 lg:py-24">
      <h1 className="page-title">We can&apos;t find that page</h1>
      <p className="mt-3 max-w-[52ch] text-graphite-700">
        The part may have been sold, or the link may be wrong. Search for its number above to see what we have now.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/search" className={buttonClasses()}>See all parts</Link>
        <Link href="/support?category=GENERAL" className={buttonClasses({ variant: "outline" })}>Ask us to find a part</Link>
      </div>
    </div>
  );
}
