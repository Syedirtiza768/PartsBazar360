"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { API_BASE_URL } from "@/lib/api";
import { useT } from "@/lib/i18n/client";

const TOKEN_KEY = "pb360_access_token";

export type AuthUser = {
  id: string;
  email: string | null;
  phone: string | null;
  name: string | null;
  role: string;
  memberships: Array<{ sellerId: string; sellerName: string; role: string }>;
};

type AuthContextValue = {
  user: AuthUser | null;
  token: string | null;
  ready: boolean;
  isAuthenticated: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  createCheckoutAccount: (
    checkoutSessionId: string,
    checkoutToken: string,
    password: string,
  ) => Promise<AuthUser | null>;
  register: (input: {
    email: string;
    password: string;
    name?: string;
  }) => Promise<AuthUser>;
  /** Text a sign-in code to a mobile number. */
  requestPhoneCode: (phone: string) => Promise<PhoneCodeSent>;
  /** Match the code and sign in. Guest orders placed with the number appear in the account. */
  verifyPhoneCode: (challengeId: string, code: string) => Promise<AuthUser>;
  logout: () => void;
  authHeaders: () => HeadersInit;
};

export type PhoneCodeSent = {
  challengeId: string;
  maskedPhone: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data.message === "string") return data.message;
    if (Array.isArray(data.message)) return data.message.join(", ");
  } catch {
    /* ignore */
  }
  return fallback;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const t = useT();

  const persist = useCallback(
    (nextToken: string | null, nextUser: AuthUser | null) => {
      setToken(nextToken);
      setUser(nextUser);
      if (typeof window === "undefined") return;
      if (nextToken) localStorage.setItem(TOKEN_KEY, nextToken);
      else localStorage.removeItem(TOKEN_KEY);
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    const existing = localStorage.getItem(TOKEN_KEY);
    if (!existing) {
      setReady(true);
      return;
    }

    (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${existing}` },
        });
        const data = await res.json();
        if (cancelled) return;
        if (res.ok && data.user) {
          persist(existing, data.user as AuthUser);
        } else {
          persist(null, null);
        }
      } catch {
        if (!cancelled) persist(null, null);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [persist]);

  const login = useCallback(
    async (identifier: string, password: string) => {
      const byEmail = identifier.includes("@");
      const res = await fetch(
        `${API_BASE_URL}/auth/${byEmail ? "login" : "login/phone"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            byEmail
              ? { email: identifier, password }
              : { phone: identifier, password },
          ),
        },
      );
      if (!res.ok) throw new Error(await parseError(res, t("account.requestFailed")));
      const data = (await res.json()) as {
        user: AuthUser;
        accessToken: string;
      };
      persist(data.accessToken, data.user);
      return data.user;
    },
    [persist, t],
  );

  const createCheckoutAccount = useCallback(
    async (
      checkoutSessionId: string,
      checkoutToken: string,
      password: string,
    ) => {
      const res = await fetch(
        `${API_BASE_URL}/checkout/sessions/${checkoutSessionId}/account`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Checkout-Token": checkoutToken,
          },
          body: JSON.stringify({ password }),
        },
      );
      if (!res.ok) throw new Error(await parseError(res, t("account.requestFailed")));
      const data = (await res.json()) as {
        user?: AuthUser;
        accessToken?: string;
      };
      if (data.user && data.accessToken) {
        persist(data.accessToken, data.user);
        return data.user;
      }
      return null;
    },
    [persist, t],
  );

  const register = useCallback(
    async (input: { email: string; password: string; name?: string }) => {
      const res = await fetch(`${API_BASE_URL}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(await parseError(res, t("account.requestFailed")));
      const data = (await res.json()) as {
        user: AuthUser;
        accessToken: string;
      };
      persist(data.accessToken, data.user);
      return data.user;
    },
    [persist, t],
  );

  const requestPhoneCode = useCallback(async (phone: string) => {
    const res = await fetch(`${API_BASE_URL}/auth/phone/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    if (!res.ok) throw new Error(await parseError(res, t("account.requestFailed")));
    return (await res.json()) as PhoneCodeSent;
  }, [t]);

  const verifyPhoneCode = useCallback(
    async (challengeId: string, code: string) => {
      const res = await fetch(`${API_BASE_URL}/auth/phone/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId, code }),
      });
      if (!res.ok) throw new Error(await parseError(res, t("account.requestFailed")));
      const data = (await res.json()) as { user: AuthUser; accessToken: string };
      persist(data.accessToken, data.user);
      return data.user;
    },
    [persist, t],
  );

  const logout = useCallback(() => persist(null, null), [persist]);

  const authHeaders = useCallback((): HeadersInit => {
    if (!token) return {};
    return { Authorization: `Bearer ${token}` };
  }, [token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      ready,
      isAuthenticated: Boolean(user && token),
      login,
      createCheckoutAccount,
      register,
      requestPhoneCode,
      verifyPhoneCode,
      logout,
      authHeaders,
    }),
    [
      user,
      token,
      ready,
      login,
      createCheckoutAccount,
      register,
      requestPhoneCode,
      verifyPhoneCode,
      logout,
      authHeaders,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
