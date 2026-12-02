export type Expense = {
  id: string;
  occurred_at: string;
  amount: number | string;
  currency: string;
  merchant: string;
  card_type: string | null;
  card_last4: string | null;
  note: string | null;
  source: "email" | "manual";
};

export type InboundEmail = {
  id: string;
  from_address: string;
  subject: string;
  body: string;
  received_at: string;
  status: "parsed" | "unparsed" | "ignored";
  parse_error: string | null;
};

export const EXPENSE_COLUMNS =
  "id, occurred_at, amount, currency, merchant, card_type, card_last4, note, source" as const;
