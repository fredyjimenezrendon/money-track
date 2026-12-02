import { describe, expect, it } from "vitest";
import { toCsv, toMarkdown, type ExportRow } from "../export";
import { checkBearer, ingestPayload, senderAddress, senderAllowed } from "../ingest";
import { groupKey, summarize } from "../summary";
import { safeNext } from "../safe-next";
import type { Expense } from "../types";

const rows: ExportRow[] = [
  {
    occurred_at: "2026-12-01T20:55:00Z",
    amount: 8090,
    currency: "COP",
    merchant: "Rappi",
    card_type: "T.Deb",
    card_last4: "1234",
    note: null,
    source: "email",
  },
  {
    occurred_at: "2026-12-01T23:52:00Z",
    amount: "56713.00",
    currency: "COP",
    merchant: "EXITO, COLOMBIA",
    card_type: null,
    card_last4: null,
    note: 'split "half" | with Ana',
    source: "manual",
  },
  {
    occurred_at: "2026-12-02T15:00:00Z",
    amount: 1000,
    currency: "COP",
    merchant: "=HYPERLINK(evil)",
    card_type: null,
    card_last4: null,
    note: "line1\nline2",
    source: "manual",
  },
];

describe("toCsv", () => {
  it("writes local times, fixed amounts and escapes text", () => {
    const csv = toCsv(rows);
    const lines = csv.replace("﻿", "").trim().split("\r\n");
    expect(lines[0]).toBe("date,amount,currency,merchant,card,note,source");
    expect(lines[1]).toBe("2026-12-01 15:55,8090.00,COP,Rappi,T.Deb *1234,,email");
    expect(lines[2]).toBe('2026-12-01 18:52,56713.00,COP,"EXITO, COLOMBIA",,"split ""half"" | with Ana",manual');
    expect(csv).toContain("'=HYPERLINK(evil)");
    expect(csv.startsWith("﻿")).toBe(true);
  });
});

describe("toMarkdown", () => {
  it("summarises and renders a table", () => {
    const md = toMarkdown(rows, { from: "2026-12-01", to: "2026-12-31" });
    expect(md).toContain("# My expenses from 2026-12-01 to 2026-12-31");
    expect(md).toContain("All amounts in COP.");
    expect(md).toContain("Count: 3 · Total: 65803.00 COP");
    expect(md).toContain("| 2026-12-01 15:55 | 8090.00 | Rappi | T.Deb *1234 |  |");
    expect(md).toContain('split "half" \\| with Ana');
    expect(md).toContain("line1 line2");
  });

  it("handles an empty period", () => {
    expect(toMarkdown([], { from: "2026-01-01", to: "2026-01-31" })).toContain("_No expenses in this period._");
  });
});

describe("ingest helpers", () => {
  const secret = "x".repeat(40);
  it("checks the bearer secret", () => {
    expect(checkBearer(`Bearer ${secret}`, secret)).toBe(true);
    expect(checkBearer(`bearer ${secret}`, secret)).toBe(true);
    expect(checkBearer(`Bearer ${secret}x`, secret)).toBe(false);
    expect(checkBearer(secret, secret)).toBe(false);
    expect(checkBearer(null, secret)).toBe(false);
  });

  it("matches allowed senders", () => {
    const allowed = ["alertasynotificaciones@bancolombia.com.co", "@notificacionesbancolombia.com"];
    expect(senderAddress('"Bancolombia" <AlertasYNotificaciones@bancolombia.com.co>')).toBe(
      "alertasynotificaciones@bancolombia.com.co",
    );
    expect(senderAllowed("Bancolombia <alertasynotificaciones@bancolombia.com.co>", allowed)).toBe(true);
    expect(senderAllowed("x@an.notificacionesbancolombia.com", allowed)).toBe(true);
    expect(senderAllowed("x@notificacionesbancolombia.com.evil.io", allowed)).toBe(false);
    expect(senderAllowed("other@bancolombia.com.co", allowed)).toBe(false);
    expect(senderAllowed("garbage", allowed)).toBe(false);
  });

  it("validates the payload", () => {
    const ok = ingestPayload.safeParse({
      messageId: "18c2f",
      from: "a@b.co",
      subject: "Alerta",
      date: "2026-12-01T23:52:00.000Z",
      body: "Compraste $1.000,00",
    });
    expect(ok.success).toBe(true);
    expect(ingestPayload.safeParse({ messageId: "", date: "nope", body: "" }).success).toBe(false);
  });
});

describe("summary", () => {
  const ex = (occurred_at: string, amount: string, merchant: string, currency = "COP"): Expense => ({
    id: occurred_at,
    occurred_at,
    amount,
    currency,
    merchant,
    card_type: null,
    card_last4: null,
    note: null,
    source: "email",
  });
  const data = [
    ex("2026-11-30T15:00:00Z", "100.00", "Rappi"), // Mon Nov 30
    ex("2026-12-01T04:00:00Z", "50.00", "rappi "), // 23:00 Nov 30 Bogotá
    ex("2026-12-06T15:00:00Z", "25.50", "Exito"), // Sun Dec 6
    ex("2026-12-07T15:00:00Z", "10.00", "Exito"), // Mon Dec 7
  ];

  it("groups by local day, week and month", () => {
    expect(groupKey(data[1], "day")).toBe("2026-11-30");
    expect(groupKey(data[2], "week")).toBe("2026-11-30");
    expect(groupKey(data[3], "week")).toBe("2026-12-07");
    expect(summarize(data, "month").groups.map((g) => [g.key, g.total])).toEqual([
      ["2026-11", "150.00"],
      ["2026-12", "35.50"],
    ]);
  });

  it("groups merchants case-insensitively, highest total first", () => {
    const s = summarize(data, "merchant");
    expect(s.groups.map((g) => [g.key, g.count, g.total, g.average])).toEqual([
      ["RAPPI", 2, "150.00", "75.00"],
      ["EXITO", 2, "35.50", "17.75"],
    ]);
    expect(s.totals).toEqual([{ currency: "COP", count: 4, total: "185.50", average: "46.38" }]);
  });

  it("never mixes currencies", () => {
    const s = summarize([...data, ex("2026-12-08T15:00:00Z", "20.00", "Amazon", "USD")], "month");
    expect(s.totals.map((t) => t.currency).sort()).toEqual(["COP", "USD"]);
    expect(s.groups.find((g) => g.currency === "USD")?.total).toBe("20.00");
  });
});

describe("safeNext", () => {
  it("allows only same-site paths", () => {
    expect(safeNext("/inbox")).toBe("/inbox");
    expect(safeNext("/oauth/consent?authorization_id=abc")).toBe("/oauth/consent?authorization_id=abc");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext("/login")).toBe("/");
    expect(safeNext(undefined)).toBe("/");
  });
});
