"use client";

import { useState } from "react";
import { deleteExpense, updateExpense } from "@/app/(app)/actions";
import { ExpenseForm } from "./expense-form";

export type ExpenseRowData = {
  id: string;
  when: string; // "2026-12-01 18:52"
  occurredAtInput: string; // datetime-local value
  amountLabel: string; // "$ 56.713,00"
  amountInput: string; // "56713"
  merchant: string;
  card: string | null;
  note: string | null;
  source: "email" | "manual";
};

export function ExpenseRow({ row }: { row: ExpenseRowData }) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <li className="bg-emerald-50/50 p-4 dark:bg-emerald-950/20">
        <ExpenseForm
          action={updateExpense}
          hidden={{ id: row.id }}
          initial={{ occurredAt: row.occurredAtInput, amount: row.amountInput, merchant: row.merchant, note: row.note ?? "" }}
          submitLabel="Save"
          onDone={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className="group flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{row.merchant}</p>
        <p className="text-xs text-neutral-500">
          {row.when}
          {row.card && <> · {row.card}</>}
          {row.source === "manual" && <> · manual</>}
        </p>
        {row.note && <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">📝 {row.note}</p>}
      </div>
      <div className="text-right">
        <p className="font-mono font-medium tabular-nums">{row.amountLabel}</p>
        <div className="mt-1 flex justify-end gap-1 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <button type="button" onClick={() => setEditing(true)} className="btn-ghost px-2 py-1 text-xs">
            Edit
          </button>
          <form
            action={deleteExpense}
            onSubmit={(e) => {
              if (!window.confirm(`Delete ${row.merchant} (${row.amountLabel})?`)) e.preventDefault();
            }}
          >
            <input type="hidden" name="id" value={row.id} />
            <button type="submit" className="btn-danger px-2 py-1 text-xs">
              Delete
            </button>
          </form>
        </div>
      </div>
    </li>
  );
}
