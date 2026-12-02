"use client";

import { useState } from "react";
import { finishPasskeySignIn, startPasskeySignIn } from "@/app/login/passkey-actions";
import { credentialToJSON, toRequestOptions } from "@/lib/webauthn";

export function PasskeySignIn({ next }: { next?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setError(null);
    if (typeof window === "undefined" || !window.PublicKeyCredential) {
      setError("This browser doesn't support passkeys. Use your password.");
      return;
    }
    setPending(true);
    try {
      const start = await startPasskeySignIn();
      if ("error" in start) return setError(start.error);
      const credential = (await navigator.credentials.get({
        publicKey: toRequestOptions(start.options),
      })) as PublicKeyCredential | null;
      if (!credential) return setError("No passkey was chosen.");
      const result = await finishPasskeySignIn({ challengeId: start.challengeId, credential: credentialToJSON(credential), next });
      if ("error" in result) return setError(result.error);
      window.location.assign(result.redirectTo);
    } catch (e) {
      const name = (e as { name?: string })?.name;
      setError(name === "NotAllowedError" ? "Cancelled, or no passkey for this site on this device." : "Passkey sign-in failed. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={signIn} disabled={pending} className="btn-primary w-full">
        {pending ? "Waiting for your device…" : "🔑 Sign in with passkey"}
      </button>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
