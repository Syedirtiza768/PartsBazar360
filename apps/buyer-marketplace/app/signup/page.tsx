"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { AuthPage, FormError } from "@/components/AuthPage";
import { useAuth } from "@/lib/auth-context";
import { safeNextPath } from "@/lib/next-path";

function SignupForm() {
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
      setError(err instanceof Error ? err.message : "We couldn't create the account. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (verificationSent) {
    return (
      <AuthPage
        title="Check your email"
        intro={<>We sent a link to <strong className="break-anywhere font-semibold text-graphite-950">{email}</strong>. Open it to finish your account.</>}
        footer={<>Done? <Link href="/login" className="text-link">Sign in</Link></>}
      />
    );
  }

  return (
    <AuthPage
      title="Create an account"
      intro="Keep your orders, vehicles and saved parts in one place, on any device. It's optional: you can check out without one."
      footer={<>Already have one, or prefer no password? <Link href={`/login${next !== "/account" ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-link">Sign in with your mobile number</Link></>}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Input label="Full name (optional)" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        <Input label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Password" type="password" autoComplete="new-password" required hint="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" fullWidth loading={submitting}>Create account</Button>
      </form>
    </AuthPage>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<p className="gutter py-16">Opening…</p>}>
      <SignupForm />
    </Suspense>
  );
}
