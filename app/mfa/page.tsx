import { redirect } from "next/navigation";
import { logout } from "@/app/login/actions";
import { createClient } from "@/lib/supabase/server";
import { MfaChallenge, MfaEnroll } from "./mfa-forms";

export default async function MfaPage(props: PageProps<"/mfa">) {
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims) redirect("/login");

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const verified = factors?.totp[0];

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="card w-full max-w-sm p-6">
        <h1 className="text-lg font-semibold">{verified ? "Two-step verification" : "Set up two-step verification"}</h1>
        <p className="mb-6 text-sm text-neutral-500">{String(claimsData.claims.email ?? "")}</p>
        {verified ? <MfaChallenge factorId={verified.id} next={next} /> : <MfaEnroll next={next} />}
        <form action={logout} className="mt-4 text-center">
          <button type="submit" className="text-xs text-neutral-500 underline">Sign out</button>
        </form>
      </div>
    </main>
  );
}
