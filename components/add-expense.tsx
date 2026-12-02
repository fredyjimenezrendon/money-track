"use client";

import { useState } from "react";
import { createExpense } from "@/app/(app)/actions";
import { ExpenseForm } from "./expense-form";

export function AddExpense({ defaultOccurredAt }: { defaultOccurredAt: string }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-primary">
        + Add expense
      </button>
    );
  }
  return (
    <div className="card w-full p-4">
      <h2 className="mb-3 text-sm font-semibold">New expense</h2>
      <ExpenseForm
        action={createExpense}
        initial={{ occurredAt: defaultOccurredAt }}
        submitLabel="Add expense"
        onDone={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}
