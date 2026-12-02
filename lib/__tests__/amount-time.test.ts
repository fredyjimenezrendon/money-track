import { describe, expect, it } from "vitest";
import { amountInputValue, parseAmountInput, parseCopAmount, sumAmounts } from "../amount";
import { formatLocal, localDateRange, monthRange, parseDateTimeLocal, toDateTimeLocalValue } from "../time";

describe("parseCopAmount", () => {
  it.each([
    ["56.713,00", "56713.00"],
    ["8.090,00", "8090.00"],
    ["1.250.000", "1250000.00"],
    ["999", "999.00"],
    ["1.234,5", "1234.50"],
  ])("%s → %s", (input, out) => expect(parseCopAmount(input)).toBe(out));

  it.each(["", "abc", "0,00", "1.23,00", "12,345"])("rejects %j", (input) => expect(parseCopAmount(input)).toBeNull());
});

describe("parseAmountInput", () => {
  it.each([
    ["56713", "56713.00"],
    ["56.713", "56713.00"],
    ["56.713,50", "56713.50"],
    ["$ 56.713", "56713.00"],
    ["56713.5", "56713.50"],
    ["56713.00", "56713.00"],
    ["1.250.000", "1250000.00"],
  ])("%s → %s", (input, out) => expect(parseAmountInput(input)).toBe(out));

  it.each(["", "-5", "0", "1e5", "12.345.6"])("rejects %j", (input) => expect(parseAmountInput(input)).toBeNull());

  it("round-trips the prefill value", () => {
    expect(parseAmountInput(amountInputValue("56713.00"))).toBe("56713.00");
    expect(parseAmountInput(amountInputValue("56713.50"))).toBe("56713.50");
  });
});

describe("sumAmounts", () => {
  it("adds exactly to the cent", () => {
    expect(sumAmounts(["0.10", "0.20", "56713.00"])).toBe("56713.30");
    expect(sumAmounts([])).toBe("0.00");
  });
});

describe("time helpers (America/Bogota)", () => {
  it("converts datetime-local values both ways", () => {
    const d = parseDateTimeLocal("2026-12-01T18:52");
    expect(d?.toISOString()).toBe("2026-12-01T23:52:00.000Z");
    expect(toDateTimeLocalValue(d!)).toBe("2026-12-01T18:52");
    expect(formatLocal(d!)).toBe("2026-12-01 18:52");
    expect(parseDateTimeLocal("2026-13-01T10:00")).toBeNull();
  });

  it("builds an inclusive local date range", () => {
    const { from, to } = localDateRange({ year: 2026, month: 12, day: 1 }, { year: 2026, month: 12, day: 31 });
    expect(from.toISOString()).toBe("2026-12-01T05:00:00.000Z");
    expect(to.toISOString()).toBe("2027-01-01T05:00:00.000Z");
  });

  it("computes month bounds and neighbours", () => {
    const m = monthRange("2026-12");
    expect(m).toMatchObject({ key: "2026-12", prev: "2026-11", next: "2027-01", firstDay: "2026-12-01", lastDay: "2026-12-31" });
    expect(monthRange("2027-02").lastDay).toBe("2027-02-28");
    // Late evening on Nov 30 in Bogotá is still November even though it is Dec 1 in UTC.
    expect(monthRange(null, new Date("2026-12-01T03:00:00Z")).key).toBe("2026-11");
    expect(monthRange("garbage", new Date("2026-12-15T12:00:00Z")).key).toBe("2026-12");
  });
});

describe("formatMoney (Colombian style)", () => {
  it("shows pesos without cents, dot thousands, and the currency code", async () => {
    const { formatMoney, currencyFlag } = await import("@/lib/amount");
    expect(formatMoney("56713.00", "COP")).toBe("$ 56.713 COP");
    expect(formatMoney("294789.00", "COP")).toBe("$ 294.789 COP");
    expect(formatMoney("8090.00", "COP")).toBe("$ 8.090 COP");
    expect(formatMoney("505735", "COP")).toBe("$ 505.735 COP");
    expect(formatMoney("8090.5", "COP")).toBe("$ 8.090,50 COP");
    expect(formatMoney("0", "COP")).toBe("$ 0 COP");
    expect(currencyFlag("COP")).toEqual({ flag: "🇨🇴", country: "Colombia" });
    expect(currencyFlag("USD")).toBeNull();
  });
});

describe("parseBankAmount (every Bancolombia format)", () => {
  it("reads all the formats the bank uses", async () => {
    const { parseBankAmount } = await import("@/lib/amount");
    expect(parseBankAmount("56.713,00")).toBe("56713.00"); // purchases
    expect(parseBankAmount("8.090,00")).toBe("8090.00");
    expect(parseBankAmount("364.352,00")).toBe("364352.00"); // bill payments
    expect(parseBankAmount("268,250")).toBe("268250.00"); // transfers received
    expect(parseBankAmount("56,900.00")).toBe("56900.00"); // QR payments
    expect(parseBankAmount("1,234,567.89")).toBe("1234567.89");
    expect(parseBankAmount("1.234.567,89")).toBe("1234567.89");
    expect(parseBankAmount("56.713")).toBe("56713.00");
    expect(parseBankAmount("12,5")).toBe("12.50");
    expect(parseBankAmount("99.9")).toBe("99.90");
    expect(parseBankAmount("$ 8090")).toBe("8090.00");
  });
  it("rejects malformed amounts", async () => {
    const { parseBankAmount } = await import("@/lib/amount");
    for (const bad of ["", "abc", "1,2,3", "56.71.3,00", "1.234,5,6", "0", "0,00", "12,3456"]) expect(parseBankAmount(bad)).toBeNull();
  });
});
