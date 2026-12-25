"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { AuthPage, FormError } from "@/components/AuthPage";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n/client";
import { safeNextPath } from "@/lib/next-path";

function SignupForm() {
  const t = useT();
  const { register, isAuthenticated, ready } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  useEffect(() => {
    if (ready && isAuthenticated) router.replace(next);
  }, [ready, isAuthenticated, router, next]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await register({
        email: email.trim(),
        password,
        name: name.trim() || undefined,
      });
      setVerificationSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("account.signupFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  if (verificationSent) {
    return (
      <AuthPage
        title={t("account.checkYourEmail")}
        intro={<>{t("account.signupSentBefore")} <strong className="break-anywhere ltr-isolate font-semibold text-graphite-950">{email}</strong>{t("account.signupSentAfter")}</>}
        footer={<>{t("account.signupDone")} <Link href="/login" className="text-link">{t("common.signIn")}</Link></>}
      />
    );
  }

  return (
    <AuthPage
      title={t("account.createAnAccount")}
      intro={t("account.signupIntro")}
      footer={<>{t("account.signupHaveOne")} <Link href={`/login${next !== "/account" ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-link">{t("account.signupUseMobile")}</Link></>}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Input label={t("account.signupName")} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        <Input label={t("account.email")} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label={t("account.password")} type="password" autoComplete="new-password" required hint={t("account.passwordHint")} value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" fullWidth loading={submitting}>{t("account.signupSubmit")}</Button>
      </form>
    </AuthPage>
  );
}

export default function SignupPage() {
  const t = useT();
  return (
    <Suspense fallback={<p className="gutter py-16">{t("account.opening")}</p>}>
      <SignupForm />
    </Suspense>
  );
}
