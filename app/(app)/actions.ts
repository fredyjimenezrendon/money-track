"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseAmountInput } from "@/lib/amount";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { parseDateTimeLocal } from "@/lib/time";

export type FormState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Submitted values, echoed back on error so the form keeps them (React resets forms after actions). */
  values?: Record<string, string>;
} | null;

const expenseFields = z.object({
  occurredAt: z.string().transform((v, ctx) => {
    const d = parseDateTimeLocal(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: "Pick a valid date and time" });
      return z.NEVER;
    }
    return d;
  }),
  amount: z.string().transform((v, ctx) => {
    const a = parseAmountInput(v);
    if (!a) {
      ctx.addIssue({ code: "custom", message: "Enter an amount greater than 0, e.g. 56.713 or 56713,50" });
      return z.NEVER;
    }
    return a;
  }),
  merchant: z.string().trim().min(1, "Merchant is required").max(200, "Max 200 characters"),
  note: z
    .string()
    .trim()
    .max(1000, "Max 1000 characters")
    .transform((v) => v || null),
});

const uuid = z.uuid();

function readExpense(formData: FormData) {
  return expenseFields.safeParse({
    occurredAt: String(formData.get("occurredAt") ?? ""),
    amount: String(formData.get("amount") ?? ""),
    merchant: String(formData.get("merchant") ?? ""),
    note: String(formData.get("note") ?? ""),
  });
}

function submitted(formData: FormData): Record<string, string> {
  const keys = ["occurredAt", "amount", "merchant", "note"];
  return Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")]));
}

function fieldErrors(error: z.ZodError, formData: FormData): FormState {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return { fieldErrors: out, values: submitted(formData) };
}

export async function createExpense(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const parsed = readExpense(formData);
  if (!parsed.success) return fieldErrors(parsed.error, formData);

  const rawEmailId = formData.get("inboundEmailId");
  const inboundEmailId = rawEmailId ? uuid.safeParse(rawEmailId) : null;
  if (inboundEmailId && !inboundEmailId.success) return { error: "Invalid email reference.", values: submitted(formData) };

  const { error } = await supabase.from("expenses").insert({
    occurred_at: parsed.data.occurredAt.toISOString(),
    amount: parsed.data.amount,
    currency: env.defaultCurrency(),
    merchant: parsed.data.merchant,
    note: parsed.data.note,
    source: "manual",
    inbound_email_id: inboundEmailId?.data ?? null,
  });
  if (error) {
    return {
      error: error.code === "23505" ? "This email already has an expense." : "Could not save the expense.",
      values: submitted(formData),
    };
  }

  if (inboundEmailId?.data) {
    await supabase.from("inbound_emails").update({ status: "parsed" }).eq("id", inboundEmailId.data);
    revalidatePath("/inbox");
  }
  revalidatePath("/");
  return { ok: true };
}

export async function updateExpense(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Invalid expense." };
  const parsed = readExpense(formData);
  if (!parsed.success) return fieldErrors(parsed.error, formData);

  const { error, count } = await supabase
    .from("expenses")
    .update(
      {
        occurred_at: parsed.data.occurredAt.toISOString(),
        amount: parsed.data.amount,
        merchant: parsed.data.merchant,
        note: parsed.data.note,
      },
      { count: "exact" },
    )
    .eq("id", id.data);
  if (error || count === 0) return { error: "Could not save the changes.", values: submitted(formData) };
  revalidatePath("/");
  return { ok: true };
}

export async function deleteExpense(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return;
  await supabase.from("expenses").delete().eq("id", id.data);
  revalidatePath("/");
}

export async function setEmailStatus(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  const id = uuid.safeParse(formData.get("id"));
  const status = z.enum(["unparsed", "ignored"]).safeParse(formData.get("status"));
  if (!id.success || !status.success) return;
  await supabase.from("inbound_emails").update({ status: status.data }).eq("id", id.data);
  revalidatePath("/inbox");
}
