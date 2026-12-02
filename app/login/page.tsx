import { LoginForm } from "./login-form";

export default async function LoginPage(props: PageProps<"/login">) {
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="card w-full max-w-sm p-6">
        <h1 className="text-lg font-semibold">Money Track</h1>
        <p className="mb-6 text-sm text-neutral-500">Sign in to see your expenses.</p>
        <LoginForm next={next} />
      </div>
    </main>
  );
}
