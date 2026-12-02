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
