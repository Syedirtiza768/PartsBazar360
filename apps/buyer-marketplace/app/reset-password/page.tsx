"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { AuthPage, FormError } from "@/components/AuthPage";
import { API_BASE_URL } from "@/lib/api";
import { useT } from "@/lib/i18n/client";

function ResetPasswordForm() {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError(t("account.resetMismatch"));
      return;
    }
    if (password.length < 8) {
      setError(t("account.resetTooShort"));
      return;
    }
    if (!token) {
      setError(t("account.resetNoToken"));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(
          typeof data.message === "string"
            ? data.message
            : t("account.requestFailed"),
        );
      }
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("account.resetFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <AuthPage title={t("account.resetDoneTitle")} intro={t("account.resetDoneIntro")}>
        <Button size="lg" fullWidth onClick={() => router.push("/login")}>{t("common.signIn")}</Button>
      </AuthPage>
    );
  }

  if (!token) {
    return (
      <AuthPage title={t("account.resetBadLinkTitle")} intro={t("account.resetBadLinkIntro")}>
        <Button size="lg" fullWidth onClick={() => router.push("/forgot-password")}>{t("account.resetGetNewLink")}</Button>
      </AuthPage>
    );
  }

  return (
    <AuthPage title={t("account.chooseNewPassword")}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Input label={t("account.resetNewPassword")} type="password" autoComplete="new-password" required hint={t("account.passwordHint")} value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} />
        <Input label={t("account.resetNewPasswordAgain")} type="password" autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" fullWidth loading={submitting}>{t("account.resetSubmit")}</Button>
      </form>
    </AuthPage>
  );
}

export default function ResetPasswordPage() {
  const t = useT();
  return (
    <Suspense
      fallback={<p className="gutter py-16">{t("account.opening")}</p>}
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
