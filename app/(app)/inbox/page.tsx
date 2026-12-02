import Link from "next/link";
import { InboxItem, type InboxItemData } from "@/components/inbox-item";
import { amountInputValue, parseCopAmount } from "@/lib/amount";
import { requireUser } from "@/lib/auth";
import { normaliseBody } from "@/lib/parser";
import { formatLocal, toDateTimeLocalValue } from "@/lib/time";
import type { InboundEmail } from "@/lib/types";

export default async function InboxPage(props: PageProps<"/inbox">) {
  const sp = await props.searchParams;
  const status = sp.status === "ignored" ? "ignored" : "unparsed";
  const { supabase } = await requireUser();

  const { data, error } = await supabase
    .from("inbound_emails")
    .select("id, from_address, subject, body, received_at, status, parse_error")
    .eq("status", status)
    .order("received_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(`Failed to load inbox: ${error.message}`);

  const items: InboxItemData[] = ((data ?? []) as InboundEmail[]).map((e) => {
    const text = normaliseBody(e.body);
    const firstAmount = /\$\s?(\d[\d.]*(?:,\d{1,2})?)/.exec(text)?.[1];
    const guess = firstAmount ? parseCopAmount(firstAmount) : null;
    const received = new Date(e.received_at);
    return {
      id: e.id,
      subject: e.subject,
      from: e.from_address,
      received: formatLocal(received),
      receivedInput: toDateTimeLocalValue(received),
      preview: text.slice(0, 4000),
      amountGuess: guess ? amountInputValue(guess) : "",
      parseError: e.parse_error,
      status: e.status === "ignored" ? "ignored" : "unparsed",
    };
  });

  const tab = (value: "unparsed" | "ignored", label: string) => (
    <Link
      href={value === "unparsed" ? "/inbox" : "/inbox?status=ignored"}
      className={`btn-ghost px-3 py-1 ${status === value ? "bg-black/5 font-semibold dark:bg-white/10" : ""}`}
    >
      {label}
    </Link>
  );

  return (
    <>
      <div>
        <h1 className="text-lg font-semibold">Inbox</h1>
        <p className="text-sm text-neutral-500">
          Bank emails the parser couldn&apos;t turn into an expense. Create one from them, or ignore them.
        </p>
      </div>
      <div className="flex gap-1">
        {tab("unparsed", "Needs review")}
        {tab("ignored", "Ignored")}
      </div>
      <section className="card overflow-hidden">
        {items.length === 0 ? (
          <p className="p-6 text-center text-sm text-neutral-500">
            {status === "unparsed" ? "Nothing to review. 🎉" : "No ignored emails."}
          </p>
        ) : (
          <ul className="divide-y divide-black/5 dark:divide-white/10">
            {items.map((item) => (
              <InboxItem key={item.id} item={item} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
