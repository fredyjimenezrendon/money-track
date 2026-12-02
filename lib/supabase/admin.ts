import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Privileged client (secret key, bypasses RLS). Server-only: used by the
 * ingest endpoint, the health ping and the MCP tools after they verify the
 * caller themselves. Never import this from a Client Component.
 */
export function createAdminClient() {
  return createClient(env.supabaseUrl(), env.supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
