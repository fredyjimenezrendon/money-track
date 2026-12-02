import Link from "next/link";
import { logout } from "@/app/login/actions";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { supabase, email } = await requireUser();
  const { count } = await supabase
    .from("inbound_emails")
    .select("id", { count: "exact", head: true })
    .eq("status", "unparsed");

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-black/10 bg-white/70 backdrop-blur dark:border-white/10 dark:bg-neutral-950/70">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3">
          <Link href="/" className="font-semibold">Money Track</Link>
          <nav className="flex gap-1 text-sm">
            <Link href="/" className="btn-ghost px-2 py-1">Expenses</Link>
            <Link href="/inbox" className="btn-ghost px-2 py-1">
              Inbox
              {count ? (
                <span className="rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white">{count}</span>
              ) : null}
            </Link>
            <Link href="/security" className="btn-ghost px-2 py-1">Security</Link>
          </nav>
          <form action={logout} className="ml-auto flex items-center gap-2">
            <span className="hidden text-xs text-neutral-500 sm:inline">{email}</span>
            <button type="submit" className="btn-ghost px-2 py-1 text-xs">Sign out</button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-6">{children}</main>
    </div>
  );
}
