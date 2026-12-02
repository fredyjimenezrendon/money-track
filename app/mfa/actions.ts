"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

export type Enrollment = { factorId: string; qrCode: string; secret: string } | { error: string };
export type VerifyState = { error?: string } | null;

async function requireSession() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  return supabase;
}

/** Starts TOTP enrollment (first login only). Stale unverified factors are cleared first. */
export async function startEnrollment(): Promise<Enrollment> {
  const supabase = await requireSession();
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return { error: "Could not read your authenticator setup." };
  if (factors.totp.length > 0) return { error: "An authenticator is already set up. Reload the page." };

  for (const f of factors.all) {
    if (f.factor_type === "totp" && f.status === "unverified") {
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `Money Track ${new Date().toISOString().slice(0, 16)}`,
  });
  if (error || !data) return { error: "Could not start authenticator setup." };
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

const verifySchema = z.object({
  factorId: z.string().min(1).max(100),
  code: z.string().regex(/^\d{6}$/),
  next: z.string().optional(),
});

/** Verifies a 6-digit code: completes enrollment or the login challenge (session → aal2). */
export async function verifyCode(_prev: VerifyState, formData: FormData): Promise<VerifyState> {
  const parsed = verifySchema.safeParse({
    factorId: formData.get("factorId"),
    code: String(formData.get("code") ?? "").replace(/\s/g, ""),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) return { error: "Enter the 6-digit code from your authenticator app." };

  const supabase = await requireSession();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: parsed.data.factorId,
    code: parsed.data.code,
  });
  if (error) {
    return { error: error.status === 429 ? "Too many attempts. Wait a minute." : "That code didn't work. Try the current one." };
  }
  redirect(safeNext(parsed.data.next));
}
