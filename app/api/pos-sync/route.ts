import { parsePosPayload, storePosPayload } from "@/lib/analytics/pos";
import { posAuthorized as authorized } from "@/lib/analytics/pos-token";
import { storeReady } from "@/lib/analytics/store";

// The branch PC pushes restaurant sales here with a shared secret token.

export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ error: "Not allowed." }, { status: 401 });
  if (!storeReady()) return Response.json({ error: "Setup is not finished." }, { status: 503 });
  const text = await req.text();
  if (text.length > 2_000_000) return Response.json({ error: "Too large." }, { status: 413 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return Response.json({ error: "Bad data." }, { status: 400 });
  }
  const payload = parsePosPayload(raw);
  if (!payload) return Response.json({ error: "Bad data." }, { status: 400 });
  try {
    const commands = await storePosPayload(payload);
    return Response.json({ ok: true, orders: payload.orders.length, shifts: payload.shifts.length, commands });
  } catch (err) {
    console.error("POS sync store failed:", err instanceof Error ? err.message : "unknown");
    return Response.json({ error: "Store unavailable." }, { status: 502 });
  }
}
