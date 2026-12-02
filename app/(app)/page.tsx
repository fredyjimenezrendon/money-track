import Link from "next/link";
import { AddExpense } from "@/components/add-expense";
import { ExpenseRow, type ExpenseRowData } from "@/components/expense-row";
import { ExportBar } from "@/components/export-bar";
import { amountInputValue, currencyFlag, formatMoney, sumAmounts } from "@/lib/amount";
import { requireUser } from "@/lib/auth";
import { fetchExpenses } from "@/lib/queries";
import { formatLocal, monthRange, toDateTimeLocalValue, APP_TIMEZONE } from "@/lib/time";

const monthLabel = (key: string) =>
  new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${key}-01T12:00:00Z`),
  );

export default async function ExpensesPage(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const range = monthRange(typeof sp.month === "string" ? sp.month : null);
  const { supabase } = await requireUser();
  const expenses = await fetchExpenses(supabase, range);

  const currency = expenses[0]?.currency ?? process.env.DEFAULT_CURRENCY ?? "COP";
  const total = sumAmounts(expenses.map((e) => e.amount));
  const rows: ExpenseRowData[] = expenses.map((e) => {
    const d = new Date(e.occurred_at);
    return {
      id: e.id,
      when: formatLocal(d),
      occurredAtInput: toDateTimeLocalValue(d),
      amountLabel: formatMoney(e.amount, e.currency),
      amountInput: amountInputValue(e.amount),
      merchant: e.merchant,
      card: e.card_last4 ? `${e.card_type ?? "Card"} *${e.card_last4}` : null,
      note: e.note,
      source: e.source,
    };
  });

  return (
    <>
      <section className="card flex items-center justify-between gap-3 p-4">
        <Link href={`/?month=${range.prev}`} className="btn-ghost" aria-label="Previous month">←</Link>
        <div className="text-center">
          <p className="text-sm font-medium text-neutral-500">{monthLabel(range.key)}</p>
          <p className="font-mono text-2xl font-semibold tabular-nums">
            {currencyFlag(currency) && (
              <span role="img" aria-label={currencyFlag(currency)!.country} className="mr-2 font-sans">
                {currencyFlag(currency)!.flag}
              </span>
            )}
            {formatMoney(total, currency)}
          </p>
          <p className="text-xs text-neutral-500">
            {expenses.length} expense{expenses.length === 1 ? "" : "s"}
          </p>
        </div>
        <Link href={`/?month=${range.next}`} className="btn-ghost" aria-label="Next month">→</Link>
      </section>

      <div className="flex">
        <AddExpense defaultOccurredAt={toDateTimeLocalValue(new Date())} />
      </div>

      <section className="card overflow-hidden">
        {rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-neutral-500">No expenses this month.</p>
        ) : (
          <ul className="divide-y divide-black/5 dark:divide-white/10">
            {rows.map((row) => (
              <ExpenseRow key={row.id} row={row} />
            ))}
          </ul>
        )}
      </section>

      <ExportBar defaultFrom={range.firstDay} defaultTo={range.lastDay} />
      <p className="text-center text-xs text-neutral-400">Times shown in {APP_TIMEZONE}</p>
    </>
  );
}
