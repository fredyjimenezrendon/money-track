import { parseBankAmount } from "@/lib/amount";
import { localToUtc, utcToLocalParts, APP_TIMEZONE } from "@/lib/time";

export type ParsedEmail =
  | {
      kind: "expense";
      amount: string; // "56713.00"
      merchant: string;
      occurredAt: Date;
      cardType: string | null; // "T.Deb", "Aho" (savings account) or "Cuenta"
      cardLast4: string | null; // "1234"
    }
  | { kind: "ignore"; reason: string }
  | { kind: "unparsed"; error: string };

export type EmailInput = {
  subject: string;
  body: string;
  receivedAt: Date;
};

/** Plain-text-ify an email body: drop tags/entities, collapse whitespace. */
export function normaliseBody(body: string): string {
  return body
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;| /gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

// "Bancolombia: Compraste $56.713,00 en EXITO COLOMBIA con tu T.Deb *1234, el 01/12/2026 a las 18:52."
const PURCHASE =
  /Compraste\s+(?:COP\s*)?\$\s?(\d[\d.,]*\d|\d)\s+en\s+(.+?)\s+con\s+tu\s+(T\.\s?[A-Za-zÁÉÍÓÚáéíóú]+)\.?\s*\*(\d{4}),?\s+el\s+(\d{2})\/(\d{2})\/(\d{4})\s+a\s+las\s+(\d{1,2}):(\d{2})/i;

// "Bancolombia informa pago Factura Programada EPM SERVICIOS P Ref 123456 por $364.352,00 desde Aho*1234. 02/12/2026."
// The alert has a date but no time.
const BILL_PAYMENT =
  /pago\s+Factura\s+Programada\s+(.+?)(?:\s+Ref\.?\s+\S+)?\s+por\s+(?:COP\s*)?\$\s?(\d[\d.,]*\d|\d)\s+desde\s+([A-Za-zÁÉÍÓÚáéíóú.]+)\s?\*(\d{4})\.?\s*(\d{2})\/(\d{2})\/(\d{4})/i;

// "Bancolombia: NAME pagaste $56,900.00 por codigo QR desde tu cuenta *1234 a la llave 0012345678 el 02/12/2026 a las 18:10."
// No merchant name: the payee is identified by its "llave" (key).
const QR_PAYMENT =
  /pagaste\s+(?:COP\s*)?\$\s?(\d[\d.,]*\d|\d)\s+por\s+c[oó]digo\s+QR\s+desde\s+tu\s+cuenta\s+\*(\d{4})\s+a\s+la\s+llave\s+([^\s,]{1,60}?)\s+el\s+(\d{2})\/(\d{2})\/(\d{4})\s+a\s+las\s+(\d{1,2}):(\d{2})/i;

// "Bancolombia: Transferiste $150,000 desde tu cuenta *1234 a la cuenta *00000005678 el 02/12/2026 a las 16:23."
const TRANSFER_SENT =
  /Transferiste\s+(?:COP\s*)?\$\s?(\d[\d.,]*\d|\d)\s+desde\s+tu\s+cuenta\s+\*(\d{4})\s+a\s+la\s+cuenta\s+\*(\d{4,20})\s+el\s+(\d{2})\/(\d{2})\/(\d{4})\s+a\s+las\s+(\d{1,2}):(\d{2})/i;

// Anything that looks like a money amount.
const HAS_AMOUNT = /\$\s?\d/;

export function parseBancolombiaEmail(input: EmailInput, timeZone = APP_TIMEZONE): ParsedEmail {
  const text = normaliseBody(`${input.subject} ${input.body}`);

  const m = PURCHASE.exec(text);
  if (m) {
    const [, rawAmount, rawMerchant, cardType, cardLast4, dd, mm, yyyy, hh, min] = m;
    const amount = parseBankAmount(rawAmount);
    if (!amount) return { kind: "unparsed", error: `Invalid amount "${rawAmount}"` };
    const merchant = rawMerchant.trim();
    if (!merchant || merchant.length > 200) return { kind: "unparsed", error: "Invalid merchant" };

    const [day, month, year, hour, minute] = [dd, mm, yyyy, hh, min].map(Number);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
      return { kind: "unparsed", error: `Invalid date ${dd}/${mm}/${yyyy} ${hh}:${min}` };
    }
    return {
      kind: "expense",
      amount,
      merchant,
      occurredAt: localToUtc({ year, month, day, hour, minute }, timeZone),
      cardType: cardType.replace(/\s+/g, ""),
      cardLast4,
    };
  }

  const b = BILL_PAYMENT.exec(text);
  if (b) {
    const [, rawMerchant, rawAmount, account, last4, dd, mm, yyyy] = b;
    const amount = parseBankAmount(rawAmount);
    if (!amount) return { kind: "unparsed", error: `Invalid amount "${rawAmount}"` };
    const merchant = rawMerchant.trim();
    if (!merchant || merchant.length > 200) return { kind: "unparsed", error: "Invalid merchant" };
    const [day, month, year] = [dd, mm, yyyy].map(Number);
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return { kind: "unparsed", error: `Invalid date ${dd}/${mm}/${yyyy}` };
    }
    return {
      kind: "expense",
      amount,
      merchant,
      occurredAt: billPaymentTime(input.receivedAt, { year, month, day }, timeZone),
      cardType: account.replace(/\.$/, ""),
      cardLast4: last4,
    };
  }

  const q = QR_PAYMENT.exec(text);
  if (q) {
    const [, rawAmount, last4, key, dd, mm, yyyy, hh, min] = q;
    const amount = parseBankAmount(rawAmount);
    if (!amount) return { kind: "unparsed", error: `Invalid amount "${rawAmount}"` };
    const [day, month, year, hour, minute] = [dd, mm, yyyy, hh, min].map(Number);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
      return { kind: "unparsed", error: `Invalid date ${dd}/${mm}/${yyyy} ${hh}:${min}` };
    }
    return {
      kind: "expense",
      amount,
      merchant: `Pago QR · llave ${key}`,
      occurredAt: localToUtc({ year, month, day, hour, minute }, timeZone),
      cardType: "Cuenta",
      cardLast4: last4,
    };
  }

  const t = TRANSFER_SENT.exec(text);
  if (t) {
    const [, rawAmount, last4, toAccount, dd, mm, yyyy, hh, min] = t;
    const amount = parseBankAmount(rawAmount);
    if (!amount) return { kind: "unparsed", error: `Invalid amount "${rawAmount}"` };
    const [day, month, year, hour, minute] = [dd, mm, yyyy, hh, min].map(Number);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
      return { kind: "unparsed", error: `Invalid date ${dd}/${mm}/${yyyy} ${hh}:${min}` };
    }
    return {
      kind: "expense",
      amount,
      merchant: `Transferencia a cuenta *${toAccount.slice(-4)}`,
      occurredAt: localToUtc({ year, month, day, hour, minute }, timeZone),
      cardType: "Cuenta",
      cardLast4: last4,
    };
  }

  if (!HAS_AMOUNT.test(text)) {
    return { kind: "ignore", reason: "No money amount in email" };
  }
  return { kind: "unparsed", error: "Amount found but the sentence matches no known Bancolombia alert" };
}

/** The email's arrival time if it arrived that same local day, otherwise noon of the payment date. */
function billPaymentTime(
  receivedAt: Date,
  date: { year: number; month: number; day: number },
  timeZone: string,
): Date {
  const r = utcToLocalParts(receivedAt, timeZone);
  if (r.year === date.year && r.month === date.month && r.day === date.day) return receivedAt;
  return localToUtc({ ...date, hour: 12, minute: 0 }, timeZone);
}

/** Entry point used by the ingest endpoint (single bank today). */
export const parseBankEmail = parseBancolombiaEmail;
