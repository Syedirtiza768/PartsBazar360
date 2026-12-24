"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { AuthPage, FormError } from "@/components/AuthPage";
import { API_BASE_URL } from "@/lib/api";

function ResetPasswordForm() {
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
      setError("The two passwords are different.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (!token) {
      setError("Invalid or missing reset token. Please request a new link.");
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
            : "Request failed. Please try again.",
        );
      }
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your password wasn't changed. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <AuthPage title="Password changed" intro="Sign in with your new password.">
        <Button size="lg" fullWidth onClick={() => router.push("/login")}>Sign in</Button>
      </AuthPage>
    );
  }

  if (!token) {
    return (
      <AuthPage title="This link doesn't work" intro="It may be old, or already used. Ask for a new one.">
        <Button size="lg" fullWidth onClick={() => router.push("/forgot-password")}>Get a new link</Button>
      </AuthPage>
    );
  }

  return (
    <AuthPage title="Choose a new password">
      <form onSubmit={onSubmit} className="space-y-4">
        <Input label="New password" type="password" autoComplete="new-password" required hint="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} />
        <Input label="New password again" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" fullWidth loading={submitting}>Save password</Button>
      </form>
    </AuthPage>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={<p className="gutter py-16">Opening…</p>}
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
