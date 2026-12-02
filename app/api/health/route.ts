import { env } from "@/lib/env";
import { checkBearer } from "@/lib/ingest";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Daily keep-alive from the Apps Script: one tiny database call so the
 * Supabase free project never pauses for inactivity.
 */
export async function GET(request: Request) {
  if (!checkBearer(request.headers.get("authorization"), env.ingestSecret())) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { error } = await createAdminClient().rpc("health_check");
  if (error) {
    console.error("health_check failed", error.message);
    return Response.json({ ok: false }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
