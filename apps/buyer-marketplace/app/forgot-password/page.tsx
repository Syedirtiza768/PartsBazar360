"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { AuthPage, FormError } from "@/components/AuthPage";
import { API_BASE_URL } from "@/lib/api";
import { useT } from "@/lib/i18n/client";

export default function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(
          typeof data.message === "string"
            ? data.message
            : t("account.requestFailed"),
        );
      }
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("account.forgotFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  if (sent) {
    return (
      <AuthPage
        title={t("account.checkYourEmail")}
        intro={<>{t("account.forgotSentBefore")} <strong className="break-anywhere ltr-isolate font-semibold text-graphite-950">{email}</strong> {t("account.forgotSentAfter")}</>}
        footer={<Link href="/login" className="text-link">{t("account.backToSignIn")}</Link>}
      />
    );
  }

  return (
    <AuthPage title={t("account.chooseNewPassword")} intro={t("account.forgotIntro")} footer={<Link href="/login" className="text-link">{t("account.backToSignIn")}</Link>}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Input label={t("account.email")} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" fullWidth loading={submitting}>{t("account.forgotSubmit")}</Button>
      </form>
    </AuthPage>
  );
}
