/**
 * Hands typed text to the support form on this device only. A VIN or a parts
 * list must never travel in a URL, where analytics and logs would keep it.
 */
const KEY = "pb360_support_prefill_v1";

export function handToSupport(message: string) {
  try {
    window.sessionStorage.setItem(KEY, message.slice(0, 4000));
  } catch {
    // Storage blocked: the form simply opens empty.
  }
}

export function takeSupportHandoff(): string | null {
  try {
    const value = window.sessionStorage.getItem(KEY);
    window.sessionStorage.removeItem(KEY);
    return value;
  } catch {
    return null;
  }
}

/** 17 characters, no I, O or Q, with both letters and digits. */
export function looksLikeVin(value: string): boolean {
  const text = value.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(text) && /[A-Z]{2}/.test(text) && /\d{4}/.test(text);
}
