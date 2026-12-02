import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isFullySignedIn, usedPasskey } from "@/lib/session";

/**
 * Data-access gate for pages, Server Actions and Route Handlers.
 * The proxy already redirects, but every data access re-checks here
 * (and RLS checks again in Postgres).
 */
export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) redirect("/login");
  if (!isFullySignedIn(claims)) redirect("/mfa");
  return {
    supabase,
    userId: claims.sub,
    email: claims.email as string | undefined,
    /** aal2: password + code. Supabase only lets aal2 sessions add or remove passkeys. */
    aal2: claims.aal === "aal2",
    viaPasskey: usedPasskey(claims),
  };
}

/** Same check for Route Handlers, answering 401 instead of redirecting. */
export async function getUserForApi() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims || !isFullySignedIn(claims)) return null;
  return { supabase, userId: claims.sub };
}
