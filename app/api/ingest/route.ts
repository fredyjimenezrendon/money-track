import { env } from "@/lib/env";
import { checkBearer, ingestPayload, MAX_INGEST_BYTES, senderAllowed } from "@/lib/ingest";
import { parseBankEmail } from "@/lib/parser";
import { createAdminClient } from "@/lib/supabase/admin";

/** Parser result → inbound_emails.status (the DB check constraint's values). */
const STATUS_BY_KIND = { expense: "parsed", unparsed: "unparsed", ignore: "ignored" } as const;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Receives one Gmail message from the Apps Script.
 * 401 bad secret · 400 bad payload · 413 too big · 422 sender not allowed
 * 201 expense created · 200 duplicate / stored as unparsed or ignored.
 */
export async function POST(request: Request) {
  if (!checkBearer(request.headers.get("authorization"), env.ingestSecret())) {
    return json({ error: "unauthorized" }, 401);
  }

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_INGEST_BYTES) return json({ error: "payload too large" }, 413);
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_INGEST_BYTES) return json({ error: "payload too large" }, 413);

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  const result = ingestPayload.safeParse(parsedJson);
  if (!result.success) {
    return json({ error: "invalid payload", issues: result.error.issues.map((i) => i.path.join(".")) }, 400);
  }
  const msg = result.data;

  if (!senderAllowed(msg.from, env.bankSenders())) {
    return json({ status: "rejected", reason: "sender not allowed" }, 422);
  }

  const receivedAt = new Date(msg.date);
  const parsed = parseBankEmail({ subject: msg.subject, body: msg.body, receivedAt });

  const { data, error } = await createAdminClient().rpc("ingest_email", {
    p_user_id: env.ownerUserId(),
    p_message_id: msg.messageId,
    p_from: msg.from,
    p_subject: msg.subject,
    p_body: msg.body,
    p_received_at: receivedAt.toISOString(),
    p_status: STATUS_BY_KIND[parsed.kind],
    p_parse_error: parsed.kind === "unparsed" ? parsed.error : parsed.kind === "ignore" ? parsed.reason : null,
    ...(parsed.kind === "expense"
      ? {
          p_occurred_at: parsed.occurredAt.toISOString(),
          p_amount: parsed.amount,
          p_currency: env.defaultCurrency(),
          p_merchant: parsed.merchant,
          p_card_type: parsed.cardType,
          p_card_last4: parsed.cardLast4,
        }
      : {}),
  });

  if (error) {
    console.error("ingest_email failed", error.code, error.message);
    return json({ error: "storage failed" }, 500);
  }
  const status = (data as { status?: string } | null)?.status;
  return json(data, status === "created" ? 201 : 200);
}
