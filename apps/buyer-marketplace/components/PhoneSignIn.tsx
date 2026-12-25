"use client";

import { withNodes } from "@/lib/i18n/rich";
import { FormEvent, useEffect, useState } from "react";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/field";
import { FormError } from "@/components/AuthPage";
import { OtpCodeInput } from "@/components/OtpCodeInput";
import { useAuth, type PhoneCodeSent } from "@/lib/auth-context";
import { useT } from "@/lib/i18n/client";

/**
 * Sign in with a mobile number and a texted code. No password: the code
 * proves the number, and the account is the one orders placed with that
 * number are filed under. A new number gets a new account.
 */
export function PhoneSignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const { requestPhoneCode, verifyPhoneCode } = useAuth();
  const t = useT();
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState<PhoneCodeSent | null>(null);
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Seconds until another code may be asked for.
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await requestPhoneCode(phone.trim());
      setSent(result);
      setCode("");
      setWait(result.resendAfterSeconds);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("checkout.signInSendFailed"));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value: string) => {
    if (!sent || value.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await verifyPhoneCode(sent.challengeId, value);
      onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("checkout.signInCheckFailed"));
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  if (!sent) {
    return (
      <form onSubmit={(event: FormEvent) => { event.preventDefault(); void send(); }} className="space-y-4">
        <Input
          label={t("checkout.mobileNumber")}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          placeholder="050 123 4567"
          hint={t("checkout.signInPhoneHint")}
          required
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" fullWidth loading={busy}>{t("checkout.textMeCode")}</Button>
        <p className="text-sm text-graphite-700">{t("checkout.signInNoPassword")}</p>
      </form>
    );
  }

  return (
    <form onSubmit={(event: FormEvent) => { event.preventDefault(); void verify(code); }} className="space-y-4">
      <p role="status" className="text-graphite-800">{withNodes(t("checkout.signInCodeSentTo"), { phone: <span className="ltr-isolate font-semibold">{sent.maskedPhone}</span> })}</p>
      <OtpCodeInput
        value={code}
        onChange={(value) => { setCode(value); if (value.length === 6) void verify(value); }}
        disabled={busy}
        error={error}
      />
      <FormError>{error}</FormError>
      <Button type="submit" size="lg" fullWidth loading={busy} disabled={code.length !== 6}>{t("common.signIn")}</Button>
      <p className="flex flex-wrap gap-x-5">
        <button type="button" className="text-link min-h-touch disabled:text-graphite-600 disabled:no-underline" disabled={wait > 0 || busy} onClick={() => void send()}>
          {wait > 0 ? t("checkout.signInResendIn", { seconds: wait }) : t("checkout.signInResend")}
        </button>
        <button type="button" className="text-link min-h-touch" onClick={() => { setSent(null); setError(null); }}>{t("checkout.signInDifferentNumber")}</button>
      </p>
    </form>
  );
}
