"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { AuthPage, FormError } from "@/components/AuthPage";
import { PhoneSignIn } from "@/components/PhoneSignIn";
import { useAuth } from "@/lib/auth-context";
import { safeNextPath } from "@/lib/next-path";

function LoginForm() {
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
      setError(err instanceof Error ? err.message : "We couldn't sign you in. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthPage
      title="Sign in"
      intro="Your orders, vehicles and saved parts, on any device. You can check out without an account."
      footer={<>New here? <Link href={`/signup${next !== "/account" ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-link">Create an account</Link></>}
    >
      {method === "code" ? (
        <>
          <PhoneSignIn onSignedIn={() => router.replace(next)} />
          <p className="mt-6 border-t border-slate-200 pt-4">
            <button type="button" className="text-link min-h-touch" onClick={() => setMethod("password")}>Sign in with email and password instead</button>
          </p>
        </>
      ) : (
      <form onSubmit={onSubmit} className="space-y-4">
        <Input
          label="Email or mobile number"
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
        <Input label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" fullWidth loading={submitting}>Sign in</Button>
        <p className="flex flex-wrap gap-x-5">
          <Link href="/forgot-password" className="text-link inline-flex min-h-touch items-center">Forgot your password?</Link>
          <button type="button" className="text-link min-h-touch" onClick={() => { setMethod("code"); setError(null); }}>Sign in with a texted code</button>
        </p>
      </form>
      )}
    </AuthPage>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={<p className="gutter py-16">Opening…</p>}
    >
      <LoginForm />
    </Suspense>
  );
}
