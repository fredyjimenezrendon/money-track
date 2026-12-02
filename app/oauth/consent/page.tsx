import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { decide } from "./actions";

const SCOPE_LABELS: Record<string, string> = {
  openid: "Confirm who you are",
  email: "See your email address",
  profile: "See your basic profile",
  phone: "See your phone number",
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="card w-full max-w-md space-y-4 p-6">{children}</div>
    </main>
  );
}

/**
 * OAuth 2.1 consent screen (Supabase Auth OAuth server → "authorization path").
 * Reached when claude.ai connects the Money Track MCP connector.
 */
export default async function ConsentPage(props: PageProps<"/oauth/consent">) {
  const sp = await props.searchParams;
  const { supabase } = await requireUser();

  if (typeof sp.error === "string") {
    return (
      <Shell>
        <h1 className="text-lg font-semibold">Authorization failed</h1>
        <p className="text-sm text-neutral-500">Start the connection again from Claude.</p>
      </Shell>
    );
  }

  const authorizationId = typeof sp.authorization_id === "string" ? sp.authorization_id : null;
  if (!authorizationId) {
    return (
      <Shell>
        <h1 className="text-lg font-semibold">Nothing to authorize</h1>
        <p className="text-sm text-neutral-500">This page is opened by Claude when you connect Money Track.</p>
      </Shell>
    );
  }

  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error || !data) {
    return (
      <Shell>
        <h1 className="text-lg font-semibold">This request expired or is invalid</h1>
        <p className="text-sm text-neutral-500">Start the connection again from Claude.</p>
      </Shell>
    );
  }
  if (!("authorization_id" in data)) {
    // Already approved before: Supabase hands back the redirect directly.
    redirect(data.redirect_url);
  }

  let redirectHost = data.redirect_uri;
  try {
    redirectHost = new URL(data.redirect_uri).host;
  } catch {}
  const scopes = data.scope.split(/\s+/).filter(Boolean);

  return (
    <Shell>
      <div>
        <h1 className="text-lg font-semibold">Connect {data.client.name || "an app"} to Money Track?</h1>
        <p className="mt-1 text-sm text-neutral-500">
          It will be able to <strong>read</strong> your recorded expenses (dates, amounts, merchants, notes). It cannot
          change or delete anything.
        </p>
      </div>
      <dl className="space-y-2 rounded-lg bg-black/5 p-3 text-sm dark:bg-white/5">
        <div className="flex justify-between gap-3">
          <dt className="text-neutral-500">Sends you back to</dt>
          <dd className="font-mono font-medium">{redirectHost}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-neutral-500">Signed in as</dt>
          <dd>{data.user.email}</dd>
        </div>
        {scopes.length > 0 && (
          <div>
            <dt className="text-neutral-500">Also requested</dt>
            <dd>
              <ul className="list-inside list-disc">
                {scopes.map((s) => (
                  <li key={s}>{SCOPE_LABELS[s] ?? s}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
      <p className="text-xs text-amber-700 dark:text-amber-400">
        Only approve if you started this from claude.ai yourself.
      </p>
      <form action={decide} className="flex gap-2">
        <input type="hidden" name="authorizationId" value={data.authorization_id} />
        <button type="submit" name="decision" value="approve" className="btn-primary flex-1">
          Allow read access
        </button>
        <button type="submit" name="decision" value="deny" className="btn-secondary flex-1">
          Deny
        </button>
      </form>
    </Shell>
  );
}
