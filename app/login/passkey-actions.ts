"use server";

import { z } from "zod";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";
import { userVerified, type RequestOptionsJSON } from "@/lib/webauthn";

type Start = { challengeId: string; options: RequestOptionsJSON } | { error: string };
type Finish = { redirectTo: string } | { error: string };

const GENERIC = "That passkey didn't work. Try again, or sign in with your password.";

/** Step 1: get a challenge from Supabase for navigator.credentials.get(). */
export async function startPasskeySignIn(): Promise<Start> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.passkey.startAuthentication();
  if (error || !data) return { error: "Passkey sign-in isn't available right now. Use your password." };
  return { challengeId: data.challenge_id, options: data.options as unknown as RequestOptionsJSON };
}

const b64 = z.string().min(1).max(20_000).regex(/^[A-Za-z0-9_-]+$/);
const assertion = z.object({
  id: z.string().min(1).max(1024),
  rawId: b64,
  type: z.literal("public-key"),
  response: z.object({
    clientDataJSON: b64,
    authenticatorData: b64,
    signature: b64,
    userHandle: b64.nullish(),
  }),
  authenticatorAttachment: z.string().max(50).nullish(),
  clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
});

/** Step 2: Supabase checks the signed assertion and, if valid, starts the session (cookies). */
export async function finishPasskeySignIn(input: { challengeId: unknown; credential: unknown; next?: unknown }): Promise<Finish> {
  const challengeId = z.string().min(1).max(200).safeParse(input.challengeId);
  const credential = assertion.safeParse(input.credential);
  if (!challengeId.success || !credential.success) return { error: GENERIC };

  // Only passkeys unlocked with Face ID / Touch ID / passcode count as a full sign-in.
  if (!userVerified(credential.data.response.authenticatorData)) {
    return { error: "Your device didn't confirm it's you (Face ID, Touch ID or passcode). Try again." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.passkey.verifyAuthentication({
    challengeId: challengeId.data,
    credential: credential.data as never,
  });
  if (error || !data?.session) {
    const expired = (error as { code?: string } | null)?.code === "webauthn_challenge_expired";
    return { error: expired ? "That took too long. Try again." : GENERIC };
  }
  return { redirectTo: safeNext(typeof input.next === "string" ? input.next : undefined) };
}
