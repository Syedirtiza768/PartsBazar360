import Link from "next/link";
import { buttonClasses } from "@repo/ui/button";

export default function MessagesPage() {
  return (
    <>
      <h1 className="page-title">Messages</h1>
      <p className="mt-2 max-w-[52ch] text-graphite-700">We answer by email, so our replies are in your inbox and not on this page.</p>
      <Link href="/support" className={`${buttonClasses()} mt-5`}>Write to us</Link>
    </>
  );
}
