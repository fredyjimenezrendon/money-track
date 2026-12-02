import { sumAmounts } from "@/lib/amount";
import { toDateValue, utcToLocalParts, APP_TIMEZONE } from "@/lib/time";
import type { Expense } from "@/lib/types";

export type GroupBy = "day" | "week" | "month" | "merchant";

export type SummaryGroup = {
  key: string;
  count: number;
  total: string;
  average: string;
  currency: string;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Group key in local time. Weeks start on Monday and are labelled by that date. */
export function groupKey(e: Pick<Expense, "occurred_at" | "merchant">, groupBy: GroupBy, timeZone = APP_TIMEZONE): string {
  if (groupBy === "merchant") return e.merchant.trim().toUpperCase();
  const d = new Date(e.occurred_at);
  if (groupBy === "day") return toDateValue(d, timeZone);
  const p = utcToLocalParts(d, timeZone);
  if (groupBy === "month") return `${p.year}-${pad(p.month)}`;
  const local = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const weekday = (local.getUTCDay() + 6) % 7; // Monday = 0
  local.setUTCDate(local.getUTCDate() - weekday);
  return local.toISOString().slice(0, 10);
}

const avg = (total: string, count: number) => (count ? (Number(total) / count).toFixed(2) : "0.00");

export function summarize(rows: Expense[], groupBy: GroupBy, timeZone = APP_TIMEZONE) {
  const buckets = new Map<string, Expense[]>();
  for (const r of rows) {
    // Keep currencies apart so totals never mix COP with USD.
    const key = `${groupKey(r, groupBy, timeZone)}\u0000${r.currency}`;
    const list = buckets.get(key);
    if (list) list.push(r);
    else buckets.set(key, [r]);
  }
  const groups: SummaryGroup[] = [...buckets.entries()].map(([k, list]) => {
    const [key, currency] = k.split("\u0000");
    const total = sumAmounts(list.map((e) => e.amount));
    return { key, currency, count: list.length, total, average: avg(total, list.length) };
  });
  groups.sort((a, b) =>
    groupBy === "merchant" ? Number(b.total) - Number(a.total) || a.key.localeCompare(b.key) : a.key.localeCompare(b.key),
  );

  const byCurrency = new Map<string, Expense[]>();
  for (const r of rows) byCurrency.set(r.currency, [...(byCurrency.get(r.currency) ?? []), r]);
  const totals = [...byCurrency.entries()].map(([currency, list]) => {
    const total = sumAmounts(list.map((e) => e.amount));
    return { currency, count: list.length, total, average: avg(total, list.length) };
  });

  return { group_by: groupBy, totals, groups };
}
