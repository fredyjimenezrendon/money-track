import { LogoMark } from "@/components/logo-mark";
import { PasskeySignIn } from "@/components/passkey-sign-in";
import { LoginForm } from "./login-form";

export default async function LoginPage(props: PageProps<"/login">) {
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="card w-full max-w-sm p-6">
        <LogoMark className="mb-4 h-8 w-auto" />
        <h1 className="text-lg font-semibold">Money Track</h1>
        <p className="mb-6 text-sm text-neutral-500">Sign in to see your expenses.</p>
        <PasskeySignIn next={next} />
        <div className="my-5 flex items-center gap-3 text-xs text-neutral-500">
          <span className="h-px flex-1 bg-black/10 dark:bg-white/10" />
          or with password and code
          <span className="h-px flex-1 bg-black/10 dark:bg-white/10" />
        </div>
        <LoginForm next={next} />
      </div>
    </main>
  );
}
