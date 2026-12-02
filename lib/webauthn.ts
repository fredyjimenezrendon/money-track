// WebAuthn helpers shared by the browser (passkey ceremonies) and the server
// (checking the signed flags). Binary fields travel as base64url strings.

export function base64urlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64url(value: ArrayBuffer | ArrayBufferView): string {
  const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * True when the authenticator data says the user was present and verified
 * (Face ID, Touch ID, device passcode or PIN). Flags byte = offset 32:
 * bit 0 = user present, bit 2 = user verified. Supabase checks the signature
 * over these bytes, so they can't be altered without failing verification.
 */
export function userVerified(authenticatorDataB64url: string): boolean {
  let data: Uint8Array;
  try {
    data = base64urlToBytes(authenticatorDataB64url);
  } catch {
    return false;
  }
  if (data.length < 37) return false;
  const flags = data[32];
  return (flags & 0x01) !== 0 && (flags & 0x04) !== 0;
}

// ---- Browser side -------------------------------------------------------

type CredentialDescriptorJSON = { id: string; type: "public-key"; transports?: string[] };
export type CreationOptionsJSON = {
  challenge: string;
  user: { id: string; name: string; displayName: string };
  excludeCredentials?: CredentialDescriptorJSON[];
  [key: string]: unknown;
};
export type RequestOptionsJSON = {
  challenge: string;
  allowCredentials?: CredentialDescriptorJSON[];
  [key: string]: unknown;
};

const descriptors = (list?: CredentialDescriptorJSON[]) =>
  list?.map((c) => ({ ...c, id: base64urlToBytes(c.id), transports: c.transports as AuthenticatorTransport[] | undefined }));

export function toCreationOptions(json: CreationOptionsJSON): PublicKeyCredentialCreationOptions {
  const native = (PublicKeyCredential as unknown as { parseCreationOptionsFromJSON?: (j: unknown) => PublicKeyCredentialCreationOptions })
    .parseCreationOptionsFromJSON;
  if (native) return native(json);
  return {
    ...(json as unknown as PublicKeyCredentialCreationOptions),
    challenge: base64urlToBytes(json.challenge),
    user: { ...json.user, id: base64urlToBytes(json.user.id) },
    excludeCredentials: descriptors(json.excludeCredentials),
  };
}

export function toRequestOptions(json: RequestOptionsJSON): PublicKeyCredentialRequestOptions {
  const native = (PublicKeyCredential as unknown as { parseRequestOptionsFromJSON?: (j: unknown) => PublicKeyCredentialRequestOptions })
    .parseRequestOptionsFromJSON;
  if (native) return native(json);
  return {
    ...(json as unknown as PublicKeyCredentialRequestOptions),
    challenge: base64urlToBytes(json.challenge),
    allowCredentials: descriptors(json.allowCredentials),
  };
}

/** Serializes a credential from navigator.credentials.create()/get() for the server. */
export function credentialToJSON(credential: PublicKeyCredential): Record<string, unknown> {
  const withJSON = credential as PublicKeyCredential & { toJSON?: () => Record<string, unknown> };
  if (typeof withJSON.toJSON === "function") return withJSON.toJSON();

  const r = credential.response;
  const response: Record<string, unknown> = { clientDataJSON: bytesToBase64url(r.clientDataJSON) };
  if ("attestationObject" in r) {
    const a = r as AuthenticatorAttestationResponse;
    response.attestationObject = bytesToBase64url(a.attestationObject);
    response.transports = a.getTransports?.() ?? [];
    const authData = a.getAuthenticatorData?.();
    if (authData) response.authenticatorData = bytesToBase64url(authData);
    const publicKey = a.getPublicKey?.();
    if (publicKey) response.publicKey = bytesToBase64url(publicKey);
    response.publicKeyAlgorithm = a.getPublicKeyAlgorithm?.();
  } else {
    const a = r as AuthenticatorAssertionResponse;
    response.authenticatorData = bytesToBase64url(a.authenticatorData);
    response.signature = bytesToBase64url(a.signature);
    response.userHandle = a.userHandle ? bytesToBase64url(a.userHandle) : null;
  }
  return {
    id: credential.id,
    rawId: bytesToBase64url(credential.rawId),
    type: credential.type,
    response,
    authenticatorAttachment: credential.authenticatorAttachment ?? null,
    clientExtensionResults: credential.getClientExtensionResults(),
  };
}
