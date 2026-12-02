import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
  if (claims.aal !== "aal2") redirect("/mfa");
  return { supabase, userId: claims.sub, email: claims.email as string | undefined };
}

/** Same check for Route Handlers, answering 401 instead of redirecting. */
export async function getUserForApi() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims || claims.aal !== "aal2") return null;
  return { supabase, userId: claims.sub };
}
