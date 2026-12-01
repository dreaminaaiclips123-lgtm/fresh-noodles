import { parseUpdateProgress, storeUpdateProgress } from "@/lib/analytics/pos";
import { posAuthorized } from "@/lib/analytics/pos-token";
import { storeReady } from "@/lib/analytics/store";

// The shop PC's supervisor reports each stage of an update here, so the admin page can show progress.
export async function POST(req: Request) {
  if (!posAuthorized(req)) return Response.json({ error: "Not allowed." }, { status: 401 });
  if (!storeReady()) return Response.json({ error: "Setup is not finished." }, { status: 503 });
  const text = await req.text();
  if (text.length > 4_000) return Response.json({ error: "Too large." }, { status: 413 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return Response.json({ error: "Bad data." }, { status: 400 });
  }
  const progress = parseUpdateProgress(raw);
  if (!progress) return Response.json({ error: "Bad data." }, { status: 400 });
  try {
    await storeUpdateProgress(progress);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Store unavailable." }, { status: 502 });
  }
}
