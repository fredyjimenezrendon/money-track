// Which sessions may see the app. Used by the proxy, pages, actions and route
// handlers; the database enforces the same rule in its row-level security.

type Claims = { aal?: unknown; amr?: unknown } | null | undefined;

/** The session signed in with a passkey (device + Face ID / Touch ID / device passcode). */
export function usedPasskey(claims: Claims): boolean {
  if (!claims || !Array.isArray(claims.amr)) return false;
  return claims.amr.some(
    (entry) => entry === "passkey" || (typeof entry === "object" && entry !== null && (entry as { method?: unknown }).method === "passkey"),
  );
}

/**
 * Fully signed in = password + authenticator code (Supabase "aal2"), or a passkey.
 * Supabase rates a passkey sign-in as aal1, but a passkey is already two factors
 * (the device holding the key + the biometric or passcode that unlocks it), and
 * the app only accepts passkeys whose user-verification flag is set.
 */
export function isFullySignedIn(claims: Claims): boolean {
  if (!claims) return false;
  return claims.aal === "aal2" || usedPasskey(claims);
}
