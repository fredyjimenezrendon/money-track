/** Only same-site relative paths are allowed as post-login destinations. */
export function safeNext(next: unknown, fallback = "/"): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  if (next.startsWith("/login") || next.startsWith("/mfa")) return fallback;
  return next;
}
