import { currentAdmin } from "@/lib/analytics/auth";
import { readPosStats, type Period } from "@/lib/analytics/pos";

/**
 * Restaurant sales for the admin dashboard. Every admin sees sales; only the
 * superadmin gets the shop PC's details (version, updates, printers).
 */
export async function GET(req: Request) {
  const admin = await currentAdmin();
  if (!admin) return Response.json({ error: "Sign in again." }, { status: 401 });
  const asked = new URL(req.url).searchParams.get("period");
  const period: Period = asked === "week" || asked === "month" ? asked : "today";
  try {
    const stats = await readPosStats(period);
    const body = admin.role === "superadmin" ? stats : { ...stats, pc: null, updateRequestedAt: null, updateProgress: null, latestRelease: null };
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("POS stats failed:", err instanceof Error ? err.message : "unknown");
    return Response.json({ error: "Couldn't load restaurant sales." }, { status: 502 });
  }
}
