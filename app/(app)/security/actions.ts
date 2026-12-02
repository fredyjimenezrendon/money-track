"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import type { CreationOptionsJSON } from "@/lib/webauthn";

const NEEDS_CODE = "To add or remove passkeys, sign out and sign in with your password and authenticator code.";

type Start = { challengeId: string; options: CreationOptionsJSON } | { error: string };
type Result = { ok: true } | { error: string };

/** Step 1: registration challenge for navigator.credentials.create(). */
export async function startPasskeyRegistration(): Promise<Start> {
  const { supabase, aal2 } = await requireUser();
  if (!aal2) return { error: NEEDS_CODE };
  const { data, error } = await supabase.auth.passkey.startRegistration();
  if (error || !data) return { error: error?.message ?? "Couldn't start. Try again." };
  return { challengeId: data.challenge_id, options: data.options as unknown as CreationOptionsJSON };
}

const b64 = z.string().min(1).max(50_000).regex(/^[A-Za-z0-9_-]+$/);
const registration = z.object({
  id: z.string().min(1).max(1024),
  rawId: b64,
  type: z.literal("public-key"),
  response: z.looseObject({ clientDataJSON: b64, attestationObject: b64 }),
  authenticatorAttachment: z.string().max(50).nullish(),
  clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
});
const name = z.string().trim().min(1).max(60);

/** Step 2: Supabase verifies the new credential and stores the passkey. */
export async function finishPasskeyRegistration(input: { challengeId: unknown; credential: unknown; name: unknown }): Promise<Result> {
  const { supabase, aal2 } = await requireUser();
  if (!aal2) return { error: NEEDS_CODE };
  const challengeId = z.string().min(1).max(200).safeParse(input.challengeId);
  const credential = registration.safeParse(input.credential);
  if (!challengeId.success || !credential.success) return { error: "The device sent an unexpected answer. Try again." };

  const { data, error } = await supabase.auth.passkey.verifyRegistration({
    challengeId: challengeId.data,
    credential: credential.data as never,
  });
  if (error || !data) return { error: "Couldn't save the passkey. Try again." };

  const friendly = name.safeParse(input.name);
  if (friendly.success) await supabase.auth.passkey.update({ passkeyId: data.id, friendlyName: friendly.data });
  revalidatePath("/security");
  return { ok: true };
}

export async function deletePasskey(formData: FormData): Promise<void> {
  const { supabase, aal2 } = await requireUser();
  if (!aal2) return;
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  await supabase.auth.passkey.delete({ passkeyId: id.data });
  revalidatePath("/security");
}
