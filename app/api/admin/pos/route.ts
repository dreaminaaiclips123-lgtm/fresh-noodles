import { isAdmin } from "@/lib/analytics/auth";
import { readPosStats, type Period } from "@/lib/analytics/pos";

/** Restaurant sales for the admin dashboard. Every admin can see these. */
export async function GET(req: Request) {
  if (!(await isAdmin())) return Response.json({ error: "Sign in again." }, { status: 401 });
  const asked = new URL(req.url).searchParams.get("period");
  const period: Period = asked === "week" || asked === "month" ? asked : "today";
  try {
    return Response.json(await readPosStats(period), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("POS stats failed:", err instanceof Error ? err.message : "unknown");
    return Response.json({ error: "Couldn't load restaurant sales." }, { status: 502 });
  }
}
