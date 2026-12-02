"use client";

import { useState } from "react";
import { deletePasskey, finishPasskeyRegistration, startPasskeyRegistration } from "@/app/(app)/security/actions";
import { credentialToJSON, toCreationOptions } from "@/lib/webauthn";

export type PasskeyRow = { id: string; name: string; created: string; lastUsed: string | null };

function guessDeviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Macintosh/.test(ua)) return navigator.maxTouchPoints > 1 ? "iPad" : "Mac";
  if (/Android/.test(ua)) return "Android";
  return "This device";
}

export function PasskeyManager({ passkeys, canManage }: { passkeys: PasskeyRow[]; canManage: boolean }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function add() {
    setMessage(null);
    if (!window.PublicKeyCredential) return setMessage({ ok: false, text: "This browser doesn't support passkeys." });
    setPending(true);
    try {
      const start = await startPasskeyRegistration();
      if ("error" in start) return setMessage({ ok: false, text: start.error });
      const credential = (await navigator.credentials.create({
        publicKey: toCreationOptions(start.options),
      })) as PublicKeyCredential | null;
      if (!credential) return setMessage({ ok: false, text: "No passkey was created." });
      const result = await finishPasskeyRegistration({
        challengeId: start.challengeId,
        credential: credentialToJSON(credential),
        name: guessDeviceName(),
      });
      setMessage("error" in result ? { ok: false, text: result.error } : { ok: true, text: "Passkey added. Next time, use “Sign in with passkey”." });
    } catch (e) {
      const errName = (e as { name?: string })?.name;
      setMessage({
        ok: false,
        text:
          errName === "InvalidStateError"
            ? "This device already has a passkey for Money Track."
            : errName === "NotAllowedError"
              ? "Cancelled."
              : "Couldn't create the passkey. Try again.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      {passkeys.length === 0 ? (
        <p className="text-sm text-neutral-500">No passkeys yet.</p>
      ) : (
        <ul className="divide-y divide-black/5 dark:divide-white/10">
          {passkeys.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">🔑 {p.name}</p>
                <p className="text-xs text-neutral-500">
                  Added {p.created}
                  {p.lastUsed ? ` · last used ${p.lastUsed}` : " · never used"}
                </p>
              </div>
              {canManage && (
                <form
                  action={deletePasskey}
                  onSubmit={(e) => {
                    if (!window.confirm(`Remove the passkey “${p.name}”? That device will need your password and code again.`)) e.preventDefault();
                  }}
                >
                  <input type="hidden" name="id" value={p.id} />
                  <button type="submit" className="btn-danger px-2 py-1 text-xs">Remove</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {canManage && (
        <button type="button" onClick={add} disabled={pending} className="btn-primary">
          {pending ? "Waiting for your device…" : "+ Add a passkey on this device"}
        </button>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
