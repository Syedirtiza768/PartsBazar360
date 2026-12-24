"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { buttonClasses } from "@repo/ui/button";
import { AuthPage } from "@/components/AuthPage";
import { API_BASE_URL } from "@/lib/api";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [status, setStatus] = useState<"loading" | "success" | "error">(
    "loading",
  );

  useEffect(() => {
    if (!token) {
      setStatus("error");
      return;
    }

    (async () => {
      try {
        const res = await fetch(
          `${API_BASE_URL}/auth/verify-email?token=${encodeURIComponent(token)}`,
        );
        if (res.ok) {
          setStatus("success");
        } else {
          setStatus("error");
        }
      } catch {
        setStatus("error");
      }
    })();
  }, [token]);

  if (status === "loading") return <AuthPage title="Confirming your email…" />;
  if (status === "success") {
    return (
      <AuthPage title="Email confirmed" intro="Your account is ready.">
        <Link href="/account" className={`${buttonClasses({ size: "lg" })} w-full`}>Open your account</Link>
      </AuthPage>
    );
  }
  return (
    <AuthPage title="We couldn't confirm your email" intro="The link may be old, or already used. If you've confirmed your email before, just sign in.">
      <Link href="/login" className={`${buttonClasses({ size: "lg" })} w-full`}>Sign in</Link>
    </AuthPage>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={<p className="gutter py-16">Opening…</p>}
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
