import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseBancolombiaEmail, normaliseBody } from "../index";

const fixture = (name: string) => readFileSync(join(__dirname, "fixtures", name), "utf8");
const receivedAt = new Date("2026-12-01T23:55:00Z");
const subject = "Alertas y Notificaciones";

describe("parseBancolombiaEmail", () => {
  it("parses the Éxito purchase", () => {
    const r = parseBancolombiaEmail({ subject, body: fixture("exito.txt"), receivedAt });
    expect(r).toEqual({
      kind: "expense",
      amount: "56713.00",
      merchant: "EXITO COLOMBIA",
      occurredAt: new Date("2026-12-01T23:52:00Z"), // 18:52 Bogotá (UTC-5)
      cardType: "T.Deb",
      cardLast4: "1234",
    });
  });

  it("parses a line-wrapped body with * in the merchant", () => {
    const r = parseBancolombiaEmail({ subject, body: fixture("mercadolibre.txt"), receivedAt });
    expect(r).toMatchObject({
      kind: "expense",
      amount: "294789.00",
      merchant: "MERPAGO*MERCADOLIBRE",
      occurredAt: new Date("2026-12-01T22:54:00Z"),
    });
  });

  it("parses the Rappi purchase", () => {
    const r = parseBancolombiaEmail({ subject, body: fixture("rappi.txt"), receivedAt });
    expect(r).toMatchObject({
      kind: "expense",
      amount: "8090.00",
      merchant: "Rappi",
      occurredAt: new Date("2026-12-01T20:55:00Z"),
    });
  });

  it("parses the HTML version of the email", () => {
    const html =
      '<table><tr><td style="font-family:Arial">Bancolombia: Compraste&nbsp;$56.713,00 en <b>EXITO COLOMBIA</b> con tu T.Deb *1234, el 01/12/2026 a las 18:52. Si tienes dudas</td></tr></table>';
    const r = parseBancolombiaEmail({ subject, body: html, receivedAt });
    expect(r).toMatchObject({ kind: "expense", amount: "56713.00", merchant: "EXITO COLOMBIA" });
  });

  it("handles amounts without decimals and above a million", () => {
    const body = "Bancolombia: Compraste $1.250.000 en ALKOSTO con tu T.Cred *9876, el 31/12/2026 a las 23:59.";
    const r = parseBancolombiaEmail({ subject, body, receivedAt });
    expect(r).toMatchObject({
      kind: "expense",
      amount: "1250000.00",
      merchant: "ALKOSTO",
      cardType: "T.Cred",
      cardLast4: "9876",
      occurredAt: new Date("2027-01-01T04:59:00Z"), // crosses into the next UTC year
    });
  });

  it("ignores emails without any money amount", () => {
    const r = parseBancolombiaEmail({ subject, body: fixture("security-notice.txt"), receivedAt });
    expect(r.kind).toBe("ignore");
  });

  it("marks unknown alert types that mention an amount as unparsed", () => {
    const body = "Bancolombia: Transferiste $150.000,00 desde tu cuenta *1234 el 01/12/2026.";
    const r = parseBancolombiaEmail({ subject, body, receivedAt });
    expect(r.kind).toBe("unparsed");
  });

  it("rejects impossible dates", () => {
    const body = "Bancolombia: Compraste $1.000,00 en X con tu T.Deb *1234, el 41/13/2026 a las 18:52.";
    expect(parseBancolombiaEmail({ subject, body, receivedAt }).kind).toBe("unparsed");
  });
});

describe("normaliseBody", () => {
  it("strips tags, entities and extra whitespace", () => {
    expect(normaliseBody("<p>a&nbsp;&amp;\n\n b</p>")).toBe("a & b");
  });
});
