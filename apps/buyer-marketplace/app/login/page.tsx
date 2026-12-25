"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { AuthPage, FormError } from "@/components/AuthPage";
import { PhoneSignIn } from "@/components/PhoneSignIn";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n/client";
import { safeNextPath } from "@/lib/next-path";

function LoginForm() {
  const t = useT();
  const { login, isAuthenticated, ready } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));

  // A texted code is the first way in; a password is there for those who have one.
  const [method, setMethod] = useState<"code" | "password">("code");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (ready && isAuthenticated) router.replace(next);
  }, [ready, isAuthenticated, router, next]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(identifier.trim(), password);
      router.replace(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("account.loginFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthPage
      title={t("common.signIn")}
      intro={t("account.loginIntro")}
      footer={<>{t("account.loginNewHere")} <Link href={`/signup${next !== "/account" ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-link">{t("account.createAnAccount")}</Link></>}
    >
      {method === "code" ? (
        <>
          <PhoneSignIn onSignedIn={() => router.replace(next)} />
          <p className="mt-6 border-t border-slate-200 pt-4">
            <button type="button" className="text-link min-h-touch" onClick={() => setMethod("password")}>{t("account.loginUsePassword")}</button>
          </p>
        </>
      ) : (
      <form onSubmit={onSubmit} className="space-y-4">
        <Input
          label={t("account.loginIdentifier")}
          type="text"
          inputMode="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
        <Input label={t("account.password")} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" fullWidth loading={submitting}>{t("common.signIn")}</Button>
        <p className="flex flex-wrap gap-x-5">
          <Link href="/forgot-password" className="text-link inline-flex min-h-touch items-center">{t("account.loginForgot")}</Link>
          <button type="button" className="text-link min-h-touch" onClick={() => { setMethod("code"); setError(null); }}>{t("account.loginUseCode")}</button>
        </p>
      </form>
      )}
    </AuthPage>
  );
}

export default function LoginPage() {
  const t = useT();
  return (
    <Suspense
      fallback={<p className="gutter py-16">{t("account.opening")}</p>}
    >
      <LoginForm />
    </Suspense>
  );
}
