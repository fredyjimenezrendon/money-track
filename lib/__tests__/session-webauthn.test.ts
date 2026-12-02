import { describe, expect, it } from "vitest";
import { isFullySignedIn, usedPasskey } from "@/lib/session";
import { base64urlToBytes, bytesToBase64url, userVerified } from "@/lib/webauthn";

describe("isFullySignedIn", () => {
  it("accepts password + authenticator code (aal2)", () => {
    expect(isFullySignedIn({ aal: "aal2", amr: [{ method: "password" }, { method: "totp" }] })).toBe(true);
  });
  it("accepts a passkey sign-in even though Supabase rates it aal1", () => {
    const claims = { aal: "aal1", amr: [{ method: "passkey", timestamp: 1 }] };
    expect(usedPasskey(claims)).toBe(true);
    expect(isFullySignedIn(claims)).toBe(true);
  });
  it("rejects password only, OAuth tokens, and missing sessions", () => {
    expect(isFullySignedIn({ aal: "aal1", amr: [{ method: "password" }] })).toBe(false);
    expect(isFullySignedIn({ aal: "aal1", amr: [{ method: "oauth_provider/authorization_code" }] })).toBe(false);
    expect(isFullySignedIn({ aal: "aal1" })).toBe(false);
    expect(isFullySignedIn(null)).toBe(false);
    expect(isFullySignedIn({ aal: "aal1", amr: "passkey" })).toBe(false);
  });
});

describe("webauthn helpers", () => {
  it("round-trips base64url", () => {
    const bytes = new Uint8Array([0, 1, 250, 251, 252, 253, 254, 255]);
    const s = bytesToBase64url(bytes);
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/);
    expect([...base64urlToBytes(s)]).toEqual([...bytes]);
  });

  const authData = (flags: number) => {
    const d = new Uint8Array(37);
    d[32] = flags;
    return bytesToBase64url(d);
  };
  it("requires both user-present and user-verified flags", () => {
    expect(userVerified(authData(0x05))).toBe(true); // UP + UV
    expect(userVerified(authData(0x45))).toBe(true); // + attested data
    expect(userVerified(authData(0x01))).toBe(false); // touch only, no Face ID / PIN
    expect(userVerified(authData(0x04))).toBe(false);
  });
  it("rejects malformed authenticator data", () => {
    expect(userVerified("")).toBe(false);
    expect(userVerified(bytesToBase64url(new Uint8Array(10)))).toBe(false);
    expect(userVerified("not base64 !!")).toBe(false);
  });
});
