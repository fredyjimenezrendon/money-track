"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";

const schema = z.object({
  authorizationId: z.string().min(1).max(200),
  decision: z.enum(["approve", "deny"]),
});

/** Records the consent decision in Supabase Auth and sends the browser back to the client (claude.ai). */
export async function decide(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  const parsed = schema.safeParse({
    authorizationId: formData.get("authorizationId"),
    decision: formData.get("decision"),
  });
  if (!parsed.success) redirect("/oauth/consent?error=invalid");

  const { authorizationId, decision } = parsed.data;
  const { data, error } =
    decision === "approve"
      ? await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
  if (error || !data?.redirect_url) redirect("/oauth/consent?error=failed");
  redirect(data.redirect_url);
}
