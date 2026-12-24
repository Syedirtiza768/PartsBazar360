/** A page of this site to return to after signing in. Never another site. */
export function safeNextPath(value: string | null | undefined, fallback = "/account"): string {
  return value && /^\/(?![/\\])/.test(value) ? value : fallback;
}
