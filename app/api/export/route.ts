import type { NextRequest } from "next/server";
import { getUserForApi } from "@/lib/auth";
import { toCsv, toMarkdown } from "@/lib/export";
import { fetchExpenses } from "@/lib/queries";
import { localDateRange, parseDateValue } from "@/lib/time";

/** GET /api/export?from=YYYY-MM-DD&to=YYYY-MM-DD&format=csv|md (dates inclusive, local time). */
export async function GET(request: NextRequest) {
  const user = await getUserForApi();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const fromStr = sp.get("from") ?? "";
  const toStr = sp.get("to") ?? "";
  const from = parseDateValue(fromStr);
  const to = parseDateValue(toStr);
  if (!from || !to || fromStr > toStr) {
    return Response.json({ error: "from/to must be YYYY-MM-DD and from <= to" }, { status: 400 });
  }
  const format = sp.get("format") === "md" ? "md" : "csv";

  const rows = await fetchExpenses(user.supabase, localDateRange(from, to), { ascending: true });

  if (format === "md") {
    return new Response(toMarkdown(rows, { from: fromStr, to: toStr }), {
      headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "private, no-store" },
    });
  }
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="expenses_${fromStr}_${toStr}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
