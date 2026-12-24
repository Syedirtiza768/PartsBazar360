"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { AuthPage, FormError } from "@/components/AuthPage";
import { API_BASE_URL } from "@/lib/api";

export default function ForgotPasswordPage() {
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
            : "Request failed. Please try again.",
        );
      }
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The link wasn't sent. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (sent) {
    return (
      <AuthPage
        title="Check your email"
        intro={<>If <strong className="break-anywhere font-semibold text-graphite-950">{email}</strong> has an account, a link to choose a new password is on its way. Look in your spam folder too.</>}
        footer={<Link href="/login" className="text-link">Back to sign in</Link>}
      />
    );
  }

  return (
    <AuthPage title="Choose a new password" intro="We'll email you a link." footer={<Link href="/login" className="text-link">Back to sign in</Link>}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Input label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" fullWidth loading={submitting}>Email me a link</Button>
      </form>
    </AuthPage>
  );
}
