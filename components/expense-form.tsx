"use client";

import { useActionState, useEffect, useRef } from "react";
import type { FormState } from "@/app/(app)/actions";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  initial?: { occurredAt?: string; amount?: string; merchant?: string; note?: string };
  hidden?: Record<string, string>;
  submitLabel: string;
  onDone?: () => void;
  onCancel?: () => void;
};

export function ExpenseForm({ action, initial, hidden, submitLabel, onDone, onCancel }: Props) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });

  useEffect(() => {
    if (state?.ok) {
      formRef.current?.reset();
      onDoneRef.current?.();
    }
  }, [state]);

  const err = (field: string) =>
    state?.fieldErrors?.[field] ? (
      <p className="mt-1 text-xs text-red-700 dark:text-red-400">{state.fieldErrors[field]}</p>
    ) : null;

  return (
    <form ref={formRef} action={formAction} className="grid gap-3 sm:grid-cols-2">
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div>
        <label className="label">Date &amp; time</label>
        <input name="occurredAt" type="datetime-local" required defaultValue={state?.values?.occurredAt ?? initial?.occurredAt} className="input" />
        {err("occurredAt")}
      </div>
      <div>
        <label className="label">Amount</label>
        <input
          name="amount"
          inputMode="decimal"
          required
          placeholder="56.713"
          defaultValue={state?.values?.amount ?? initial?.amount}
          className="input"
        />
        {err("amount")}
      </div>
      <div className="sm:col-span-2">
        <label className="label">Merchant</label>
        <input name="merchant" required maxLength={200} defaultValue={state?.values?.merchant ?? initial?.merchant} className="input" />
        {err("merchant")}
      </div>
      <div className="sm:col-span-2">
        <label className="label">Note (optional)</label>
        <textarea name="note" rows={2} maxLength={1000} defaultValue={state?.values?.note ?? initial?.note} className="input" />
        {err("note")}
      </div>
      {state?.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2 dark:text-red-400">{state.error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn-ghost">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
