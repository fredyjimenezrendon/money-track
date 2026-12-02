import type { SupabaseClient } from "@supabase/supabase-js";
import { EXPENSE_COLUMNS, type Expense } from "@/lib/types";

const PAGE = 1000; // Supabase's default max rows per request

/**
 * Expenses with occurred_at in [from, to), paging past the 1000-row cap.
 * Works with a user client (RLS scopes rows) or the admin client plus `userId`.
 */
export async function fetchExpenses(
  supabase: SupabaseClient,
  range: { from: Date; to: Date },
  opts: { ascending?: boolean; userId?: string; merchantContains?: string; limit?: number } = {},
): Promise<Expense[]> {
  const out: Expense[] = [];
  const limit = opts.limit ?? Infinity;
  for (let offset = 0; out.length < limit; offset += PAGE) {
    let q = supabase
      .from("expenses")
      .select(EXPENSE_COLUMNS)
      .gte("occurred_at", range.from.toISOString())
      .lt("occurred_at", range.to.toISOString());
    if (opts.userId) q = q.eq("user_id", opts.userId);
    if (opts.merchantContains) {
      // Escape LIKE wildcards in user input.
      q = q.ilike("merchant", `%${opts.merchantContains.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    }
    const end = Math.min(offset + PAGE, offset + (limit - out.length)) - 1;
    const { data, error } = await q
      .order("occurred_at", { ascending: opts.ascending ?? false })
      .order("id", { ascending: true })
      .range(offset, end);
    if (error) throw new Error(`Failed to load expenses: ${error.message}`);
    out.push(...((data ?? []) as Expense[]));
    if (!data || data.length < end - offset + 1) break;
  }
  return out;
}
