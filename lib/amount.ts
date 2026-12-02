// Amount helpers. Amounts travel as strings with 2 decimals ("56713.00") so no
// float rounding reaches the numeric(14,2) column.

const MAX_AMOUNT = 999_999_999_999.99;

function normalise(intPart: string, decPart = ""): string | null {
  if (!/^\d+$/.test(intPart) || !/^\d{0,2}$/.test(decPart)) return null;
  const int = intPart.replace(/^0+(?=\d)/, "");
  const value = `${int}.${decPart.padEnd(2, "0")}`;
  const n = Number(value);
  if (!(n > 0) || n > MAX_AMOUNT) return null;
  return value;
}

/**
 * Bank-format amount as written by Bancolombia: "56.713,00", "8.090,00", "1.234".
 * Dots group thousands, comma marks decimals.
 */
export function parseCopAmount(raw: string): string | null {
  const s = raw.trim();
  const m = /^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return normalise(m[1].replace(/\./g, ""), m[2]);
}

/**
 * Amount typed by the user. Accepts COP style ("56.713", "56.713,50"),
 * plain numbers ("56713", "56713.5") and stray spaces / "$".
 */
export function parseAmountInput(raw: string): string | null {
  const s = raw.replace(/[\s$]/g, "");
  if (!s) return null;
  if (s.includes(",")) return parseCopAmount(s); // comma ⇒ COP decimal comma
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return parseCopAmount(s); // "56.713" ⇒ thousands
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return normalise(m[1], m[2]);
}

/** Value to prefill an amount input: "56713" or "56713.5". */
export function amountInputValue(amount: string | number): string {
  const n = Number(amount);
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}


/** "$ 56.713,00" style display. */
const pesos = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const pesosWithCents = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatMoney(amount: string | number, currency = "COP"): string {
  // Colombian style: "$ 56.713 COP". Cents only when there are any ("$ 8.090,50 COP").
  const n = Number(amount);
  const f = Math.round(n * 100) % 100 === 0 ? pesos : pesosWithCents;
  return `$ ${f.format(n)} ${currency}`;
}

const CURRENCY_FLAGS: Record<string, { flag: string; country: string }> = {
  COP: { flag: "🇨🇴", country: "Colombia" },
};

/** Flag emoji for a currency's country, if known. */
export function currencyFlag(currency: string) {
  return CURRENCY_FLAGS[currency] ?? null;
}

/** Sum of amount strings, exact to the cent. */
export function sumAmounts(amounts: Array<string | number>): string {
  const cents = amounts.reduce<bigint>((acc, a) => acc + BigInt(Math.round(Number(a) * 100)), BigInt(0));
  const negative = cents < BigInt(0);
  const abs = negative ? -cents : cents;
  const int = abs / BigInt(100);
  const dec = (abs % BigInt(100)).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${int}.${dec}`;
}
