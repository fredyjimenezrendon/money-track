import { PasskeyManager, type PasskeyRow } from "@/components/passkey-manager";
import { requireUser } from "@/lib/auth";
import { formatLocal } from "@/lib/time";

export default async function SecurityPage() {
  const { supabase, aal2, viaPasskey } = await requireUser();
  const { data, error } = await supabase.auth.passkey.list();
  const passkeys: PasskeyRow[] = (data ?? []).map((p) => ({
    id: p.id,
    name: p.friendly_name || "Passkey",
    created: formatLocal(new Date(p.created_at)).slice(0, 10),
    lastUsed: p.last_used_at ? formatLocal(new Date(p.last_used_at)) : null,
  }));

  return (
    <section className="card space-y-4 p-5">
      <div>
        <h1 className="text-lg font-semibold">Passkeys</h1>
        <p className="text-sm text-neutral-500">
          Sign in with Face ID or Touch ID instead of your password and code. A passkey saved on your Mac with iCloud
          Keychain also works on your iPhone, and the other way around.
        </p>
      </div>
      {!aal2 ? (
        <p className="rounded-lg bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
          {viaPasskey ? "You signed in with a passkey. " : ""}
          To add or remove passkeys, sign out and sign in with your password and authenticator code.
        </p>
      ) : null}
      {error && aal2 ? <p className="text-sm text-red-700 dark:text-red-400">Couldn&apos;t load your passkeys.</p> : null}
      <PasskeyManager passkeys={passkeys} canManage={aal2} />
    </section>
  );
}
