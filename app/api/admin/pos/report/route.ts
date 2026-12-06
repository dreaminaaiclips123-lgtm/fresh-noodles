import { isAdmin } from "@/lib/analytics/auth";
import { listReportDays, readDailyReport } from "@/lib/analytics/pos";
import { cairoDay } from "@/lib/analytics/store";

/**
 * End-of-day reports. Without ?day: the finished days with sales, newest
 * first (yesterday appears right after midnight Cairo time). With ?day: that
 * day's full report. Sales only, so every admin can see them.
 */
export async function GET(req: Request) {
  if (!(await isAdmin())) return Response.json({ error: "Sign in again." }, { status: 401 });
  const day = new URL(req.url).searchParams.get("day");
  try {
    if (!day) return Response.json({ days: await listReportDays() }, { headers: { "Cache-Control": "no-store" } });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= cairoDay()) return Response.json({ error: "Not a finished day." }, { status: 400 });
    const report = await readDailyReport(day);
    if (!report) return Response.json({ error: "No sales that day." }, { status: 404 });
    return Response.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Couldn't load the report." }, { status: 502 });
  }
}
