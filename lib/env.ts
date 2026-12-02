// Environment access. Read lazily so `next build` works without secrets and a
// missing variable fails loudly at the first request that needs it.

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const env = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL"),
  supabasePublishableKey: () => required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
  supabaseSecretKey: () => required("SUPABASE_SECRET_KEY"),
  ingestSecret: () => {
    const s = required("INGEST_SECRET");
    if (s.length < 32) throw new Error("INGEST_SECRET must be at least 32 characters");
    return s;
  },
  ownerUserId: () => required("OWNER_USER_ID"),
  /** Comma-separated sender addresses or @domains allowed to ingest. */
  bankSenders: () =>
    required("BANK_SENDER")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  defaultCurrency: () => process.env.DEFAULT_CURRENCY || "COP",
};
