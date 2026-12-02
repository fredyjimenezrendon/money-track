import { sumAmounts } from "@/lib/amount";
import { formatLocal, APP_TIMEZONE } from "@/lib/time";
import type { Expense } from "@/lib/types";

export type ExportRow = Pick<
  Expense,
  "occurred_at" | "amount" | "currency" | "merchant" | "card_type" | "card_last4" | "note" | "source"
>;

const fixed2 = (a: number | string) => Number(a).toFixed(2);
const card = (r: ExportRow) => (r.card_last4 ? `${r.card_type ?? "Card"} *${r.card_last4}` : "");

/** Quote a CSV text field and neutralise spreadsheet formula injection. */
function csvText(value: string | null | undefined): string {
  let v = value ?? "";
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toCsv(rows: ExportRow[], timeZone = APP_TIMEZONE): string {
  const header = ["date", "amount", "currency", "merchant", "card", "note", "source"];
  const lines = rows.map((r) =>
    [
      formatLocal(new Date(r.occurred_at), timeZone),
      fixed2(r.amount),
      r.currency,
      csvText(r.merchant),
      csvText(card(r)),
      csvText(r.note),
      r.source,
    ].join(","),
  );
  // BOM so Excel opens accents correctly; harmless for everything else.
  return "﻿" + [header.join(","), ...lines].join("\r\n") + "\r\n";
}

const mdCell = (v: string | null | undefined) => (v ?? "").replace(/\|/g, "\\|").replace(/\s*[\r\n]+\s*/g, " ").trim();

/** Markdown summary + table meant to be pasted into a Claude conversation. */
export function toMarkdown(
  rows: ExportRow[],
  opts: { from: string; to: string; timeZone?: string },
): string {
  const timeZone = opts.timeZone ?? APP_TIMEZONE;
  const currencies = [...new Set(rows.map((r) => r.currency))];
  const single = currencies.length <= 1;

  const lines: string[] = [];
  lines.push(`# My expenses from ${opts.from} to ${opts.to}`);
  lines.push("");
  lines.push(
    `Source: Bancolombia purchase notifications plus manual entries. Times are local (${timeZone}).` +
      (single && currencies[0] ? ` All amounts in ${currencies[0]}.` : ""),
  );
  if (single) {
    lines.push(`Count: ${rows.length} · Total: ${sumAmounts(rows.map((r) => r.amount))}${currencies[0] ? ` ${currencies[0]}` : ""}`);
  } else {
    const totals = currencies.map(
      (c) => `${sumAmounts(rows.filter((r) => r.currency === c).map((r) => r.amount))} ${c}`,
    );
    lines.push(`Count: ${rows.length} · Totals: ${totals.join(", ")}`);
  }
  lines.push("");

  if (rows.length === 0) {
    lines.push("_No expenses in this period._");
    return lines.join("\n") + "\n";
  }

  const head = ["Date", "Amount", ...(single ? [] : ["Currency"]), "Merchant", "Card", "Note"];
  const align = ["---", "---:", ...(single ? [] : ["---"]), "---", "---", "---"];
  lines.push(`| ${head.join(" | ")} |`);
  lines.push(`| ${align.join(" | ")} |`);
  for (const r of rows) {
    const cells = [
      formatLocal(new Date(r.occurred_at), timeZone),
      fixed2(r.amount),
      ...(single ? [] : [r.currency]),
      mdCell(r.merchant),
      mdCell(card(r)),
      mdCell(r.note),
    ];
    lines.push(`| ${cells.join(" | ")} |`);
  }
  return lines.join("\n") + "\n";
}
