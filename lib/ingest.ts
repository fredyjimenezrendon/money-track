import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const MAX_INGEST_BYTES = 256 * 1024;

/** Constant-time check of an `Authorization: Bearer <secret>` header. */
export function checkBearer(header: string | null, secret: string): boolean {
  if (!header || !secret) return false;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!m) return false;
  // Hash both sides so the comparison is constant-time regardless of length.
  const a = createHash("sha256").update(m[1]).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

/** Payload sent by the Apps Script for each Gmail message. */
export const ingestPayload = z.object({
  messageId: z.string().trim().min(1).max(200),
  from: z.string().max(500).default(""),
  subject: z.string().max(1000).default(""),
  date: z.iso.datetime({ offset: true }),
  body: z.string().min(1).max(200_000),
});
export type IngestPayload = z.infer<typeof ingestPayload>;

/** Extracts the bare address from `"Name" <addr@x.com>` or `addr@x.com`. */
export function senderAddress(from: string): string {
  const m = /<([^>]+)>/.exec(from);
  return (m ? m[1] : from).trim().toLowerCase();
}

/**
 * Allowed entries are full addresses ("alertas@x.com") or domains ("@x.com",
 * which also matches subdomains like "@an.x.com").
 */
export function senderAllowed(from: string, allowed: string[]): boolean {
  const addr = senderAddress(from);
  const at = addr.lastIndexOf("@");
  if (at < 1) return false;
  const domain = addr.slice(at + 1);
  return allowed.some((entry) => {
    const e = entry.trim().toLowerCase();
    if (!e) return false;
    if (e.startsWith("@")) {
      const d = e.slice(1);
      return domain === d || domain.endsWith(`.${d}`);
    }
    return addr === e;
  });
}
