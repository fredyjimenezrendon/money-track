import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { z } from "zod";
import { env } from "@/lib/env";
import { fetchExpenses } from "@/lib/queries";
import { summarize } from "@/lib/summary";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatLocal, localDateRange, parseDateValue, toDateValue, APP_TIMEZONE } from "@/lib/time";

/**
 * Read-only MCP server for claude.ai (custom connector).
 * Auth: OAuth 2.1 access tokens issued by Supabase Auth's OAuth server.
 * Each token is verified (signature + expiry), must belong to the owner and
 * must carry a client_id (i.e. be an OAuth token, not a web-session token).
 */

export const maxDuration = 30;

const RESOURCE_METADATA_PATH = "/.well-known/oauth-protected-resource/api/mcp";

const dateArg = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .describe(`Local date (${APP_TIMEZONE}), YYYY-MM-DD, inclusive`);

function rangeOf(from: string, to: string) {
  const f = parseDateValue(from);
  const t = parseDateValue(to);
  if (!f || !t || from > to) throw new Error("from/to must be valid YYYY-MM-DD dates with from <= to");
  return localDateRange(f, t);
}

const text = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "get_overview",
      {
        title: "Overview",
        description:
          "Today's date, timezone and currency, plus the date range and count of all recorded expenses. Call this first to orient yourself (e.g. to resolve 'last month').",
        inputSchema: z.object({}),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async () => {
        const db = createAdminClient();
        const owner = env.ownerUserId();
        const first = await db.from("expenses").select("occurred_at").eq("user_id", owner).order("occurred_at").limit(1);
        const last = await db
          .from("expenses")
          .select("occurred_at")
          .eq("user_id", owner)
          .order("occurred_at", { ascending: false })
          .limit(1);
        const count = await db.from("expenses").select("id", { count: "exact", head: true }).eq("user_id", owner);
        if (first.error || last.error || count.error) throw new Error("Failed to read expenses");
        return text({
          today: toDateValue(new Date()),
          timezone: APP_TIMEZONE,
          default_currency: env.defaultCurrency(),
          source: "Bancolombia purchase notification emails plus manual entries",
          total_expenses: count.count ?? 0,
          first_expense: first.data[0] ? formatLocal(new Date(first.data[0].occurred_at)) : null,
          last_expense: last.data[0] ? formatLocal(new Date(last.data[0].occurred_at)) : null,
        });
      },
    );

    server.registerTool(
      "list_expenses",
      {
        title: "List expenses",
        description:
          "Expenses between two local dates (inclusive), newest first: date/time, amount, currency, merchant, card, note, source. Optionally filter by merchant text.",
        inputSchema: z.object({
          from: dateArg,
          to: dateArg,
          merchant_contains: z.string().trim().min(1).max(100).optional().describe("Case-insensitive merchant filter"),
          limit: z.number().int().min(1).max(1000).default(300).describe("Max rows (default 300)"),
        }),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ from, to, merchant_contains, limit }) => {
        const rows = await fetchExpenses(createAdminClient(), rangeOf(from, to), {
          userId: env.ownerUserId(),
          merchantContains: merchant_contains,
          limit: limit + 1,
        });
        const truncated = rows.length > limit;
        return text({
          from,
          to,
          timezone: APP_TIMEZONE,
          count: Math.min(rows.length, limit),
          truncated,
          expenses: rows.slice(0, limit).map((e) => ({
            date: formatLocal(new Date(e.occurred_at)),
            amount: Number(e.amount).toFixed(2),
            currency: e.currency,
            merchant: e.merchant,
            card: e.card_last4 ? `${e.card_type ?? "Card"} *${e.card_last4}` : null,
            note: e.note,
            source: e.source,
          })),
        });
      },
    );

    server.registerTool(
      "spending_summary",
      {
        title: "Spending summary",
        description:
          "Totals, counts and averages between two local dates (inclusive), grouped by day, week (Monday start), month or merchant (merchant groups sorted by total, highest first).",
        inputSchema: z.object({
          from: dateArg,
          to: dateArg,
          group_by: z.enum(["day", "week", "month", "merchant"]).default("month"),
        }),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ from, to, group_by }) => {
        const rows = await fetchExpenses(createAdminClient(), rangeOf(from, to), {
          userId: env.ownerUserId(),
          ascending: true,
        });
        return text({ from, to, timezone: APP_TIMEZONE, ...summarize(rows, group_by) });
      },
    );
  },
  { serverInfo: { name: "money-track", version: "1.0.0" } },
);

let verifier: SupabaseClient | null = null;

async function verifyToken(_req: Request, bearerToken?: string): Promise<AuthInfo | undefined> {
  if (!bearerToken) return undefined;
  verifier ??= createSupabaseClient(env.supabaseUrl(), env.supabasePublishableKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  let claims: (Record<string, unknown> & { sub?: string; exp?: number }) | undefined;
  try {
    const { data, error } = await verifier.auth.getClaims(bearerToken);
    if (error) return undefined;
    claims = data?.claims;
  } catch {
    return undefined; // malformed token (not a JWT)
  }
  if (!claims) return undefined;
  if (claims.sub !== env.ownerUserId()) return undefined;
  const clientId = claims.client_id;
  if (typeof clientId !== "string" || !clientId) return undefined;
  return {
    token: bearerToken,
    clientId,
    scopes: typeof claims.scope === "string" ? claims.scope.split(/\s+/).filter(Boolean) : [],
    expiresAt: claims.exp,
    extra: { userId: claims.sub },
  };
}

const authHandler = withMcpAuth(handler, verifyToken, {
  required: true,
  resourceMetadataPath: RESOURCE_METADATA_PATH,
});

export { authHandler as GET, authHandler as POST, authHandler as DELETE };
