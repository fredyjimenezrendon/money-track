"use client";

import { useActionState, useState, useTransition } from "react";
import { startEnrollment, verifyCode, type Enrollment, type VerifyState } from "./actions";

function CodeForm({ factorId, next, label }: { factorId: string; next?: string; label: string }) {
  const [state, action, pending] = useActionState<VerifyState, FormData>(verifyCode, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="factorId" value={factorId} />
      <input type="hidden" name="next" value={next ?? ""} />
      <div>
        <label htmlFor="code" className="label">{label}</label>
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          autoFocus
          className="input text-center font-mono text-lg tracking-[0.4em]"
        />
      </div>
      {state?.error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? "Verifying…" : "Verify"}
      </button>
    </form>
  );
}

export function MfaChallenge({ factorId, next }: { factorId: string; next?: string }) {
  return <CodeForm factorId={factorId} next={next} label="Code from your authenticator app" />;
}

export function MfaEnroll({ next }: { next?: string }) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [pending, startTransition] = useTransition();

  if (!enrollment || "error" in enrollment) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          This app requires an authenticator app (Google Authenticator, 1Password, Authy…) as a second step.
        </p>
        {enrollment && "error" in enrollment && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">{enrollment.error}</p>
        )}
        <button
          type="button"
          className="btn-primary w-full"
          disabled={pending}
          onClick={() => startTransition(async () => setEnrollment(await startEnrollment()))}
        >
          {pending ? "Preparing…" : "Set up authenticator"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-neutral-600 dark:text-neutral-400">Scan this QR code with your authenticator app.</p>
      {/* Supabase returns the QR code as an SVG data URI. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enrollment.qrCode} alt="Authenticator QR code" className="mx-auto h-48 w-48 rounded-lg bg-white p-2" />
      <details className="text-xs text-neutral-500">
        <summary className="cursor-pointer">Can&apos;t scan? Enter this key instead</summary>
        <code className="mt-2 block break-all rounded bg-black/5 p-2 font-mono dark:bg-white/10">{enrollment.secret}</code>
      </details>
      <CodeForm factorId={enrollment.factorId} next={next} label="Then enter the 6-digit code it shows" />
    </div>
  );
}
