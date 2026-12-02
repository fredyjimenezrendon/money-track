"use client";

import { useState } from "react";
import { createExpense, setEmailStatus } from "@/app/(app)/actions";
import { ExpenseForm } from "./expense-form";

export type InboxItemData = {
  id: string;
  subject: string;
  from: string;
  received: string; // "2026-12-01 18:52"
  receivedInput: string; // datetime-local value
  preview: string; // normalised body text
  amountGuess: string;
  parseError: string | null;
  status: "unparsed" | "ignored";
};

export function InboxItem({ item }: { item: InboxItemData }) {
  const [creating, setCreating] = useState(false);
  return (
    <li className="space-y-3 p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{item.subject || "(no subject)"}</p>
          <p className="truncate text-xs text-neutral-500">
            {item.received} · {item.from}
          </p>
          {item.parseError && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{item.parseError}</p>}
        </div>
        <div className="flex shrink-0 gap-1">
          {!creating && (
            <button type="button" onClick={() => setCreating(true)} className="btn-secondary px-2 py-1 text-xs">
              Create expense
            </button>
          )}
          <form action={setEmailStatus}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="status" value={item.status === "ignored" ? "unparsed" : "ignored"} />
            <button type="submit" className="btn-ghost px-2 py-1 text-xs">
              {item.status === "ignored" ? "Restore" : "Ignore"}
            </button>
          </form>
        </div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-neutral-500">Show email text</summary>
        <p className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-black/5 p-3 text-xs dark:bg-white/5">
          {item.preview}
        </p>
      </details>
      {creating && (
        <div className="rounded-lg border border-black/10 p-3 dark:border-white/10">
          <ExpenseForm
            action={createExpense}
            hidden={{ inboundEmailId: item.id }}
            initial={{ occurredAt: item.receivedInput, amount: item.amountGuess }}
            submitLabel="Create expense"
            onDone={() => setCreating(false)}
            onCancel={() => setCreating(false)}
          />
        </div>
      )}
    </li>
  );
}
