"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { buttonClasses } from "@repo/ui/button";
import { AuthPage } from "@/components/AuthPage";
import { API_BASE_URL } from "@/lib/api";
import { useT } from "@/lib/i18n/client";

function VerifyEmailContent() {
  const t = useT();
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

  if (status === "loading") return <AuthPage title={t("account.verifyLoading")} />;
  if (status === "success") {
    return (
      <AuthPage title={t("account.verifyDoneTitle")} intro={t("account.verifyDoneIntro")}>
        <Link href="/account" className={`${buttonClasses({ size: "lg" })} w-full`}>{t("account.verifyOpenAccount")}</Link>
      </AuthPage>
    );
  }
  return (
    <AuthPage title={t("account.verifyFailedTitle")} intro={t("account.verifyFailedIntro")}>
      <Link href="/login" className={`${buttonClasses({ size: "lg" })} w-full`}>{t("common.signIn")}</Link>
    </AuthPage>
  );
}

export default function VerifyEmailPage() {
  const t = useT();
  return (
    <Suspense
      fallback={<p className="gutter py-16">{t("account.opening")}</p>}
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
