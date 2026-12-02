import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseBancolombiaEmail, normaliseBody } from "../index";

const fixture = (name: string) => readFileSync(join(__dirname, "fixtures", name), "utf8");
const receivedAt = new Date("2026-12-01T23:55:00Z");
const subject = "Alertas y Notificaciones";

describe("parseBancolombiaEmail", () => {
  it("parses a transfer sent to another account", () => {
    const r = parseBancolombiaEmail({ subject, body: fixture("transfer-sent.txt"), receivedAt });
    expect(r).toEqual({
      kind: "expense",
      amount: "150000.00",
      merchant: "Transferencia a cuenta *5678",
      occurredAt: new Date("2026-12-02T21:23:00Z"), // 16:23 Bogotá
      cardType: "Cuenta",
      cardLast4: "1234",
    });
  });

  it("still leaves money received (Recibiste) for review", () => {
    const body = "Bancolombia: Recibiste una transferencia por $268,250 de JUAN PEREZ en tu cuenta **1234, el 01/12/2026 a las 09:17.";
    expect(parseBancolombiaEmail({ subject, body, receivedAt }).kind).toBe("unparsed");
  });

  it("parses a QR payment with a US-style amount", () => {
    const r = parseBancolombiaEmail({ subject, body: fixture("qr-payment.txt"), receivedAt });
    expect(r).toEqual({
      kind: "expense",
      amount: "56900.00",
      merchant: "Pago QR · llave 0012345678",
      occurredAt: new Date("2026-12-02T23:10:00Z"), // 18:10 Bogotá
      cardType: "Cuenta",
      cardLast4: "5678",
    });
  });

  it("parses a purchase written with a US-style amount too", () => {
    const body = "Bancolombia: Compraste $1,234,567.89 en TIENDA X con tu T.Deb *5678, el 03/12/2026 a las 09:05.";
    expect(parseBancolombiaEmail({ subject, body, receivedAt })).toMatchObject({ kind: "expense", amount: "1234567.89", merchant: "TIENDA X" });
  });

  it("parses a scheduled bill payment, using the arrival time on the same day", () => {
    const arrived = new Date("2026-12-02T13:31:00Z"); // 08:31 Bogotá on 02/12
    const r = parseBancolombiaEmail({ subject, body: fixture("epm-scheduled-payment.txt"), receivedAt: arrived });
    expect(r).toEqual({
      kind: "expense",
      amount: "364352.00",
      merchant: "EPM SERVICIOS P",
      occurredAt: arrived,
      cardType: "Aho",
      cardLast4: "5678",
    });
  });

  it("uses noon of the payment date when the bill alert arrives another day", () => {
    const r = parseBancolombiaEmail({ subject, body: fixture("epm-scheduled-payment.txt"), receivedAt: new Date("2026-12-04T15:00:00Z") });
    expect(r).toMatchObject({ kind: "expense", occurredAt: new Date("2026-12-02T17:00:00Z") });
  });

  it("parses a bill payment without a reference number", () => {
    const body = "Bancolombia informa pago Factura Programada CLARO HOGAR por $99.900,00 desde Aho*5678. 05/12/2026.";
    const r = parseBancolombiaEmail({ subject, body, receivedAt: new Date("2026-12-05T14:00:00Z") });
    expect(r).toMatchObject({ kind: "expense", amount: "99900.00", merchant: "CLARO HOGAR" });
  });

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
