import { posAuthorized } from "@/lib/analytics/pos-token";
import { posKeys, storeRelease } from "@/lib/analytics/pos";
import { run, storeReady } from "@/lib/analytics/store";

const VERSION = /^[0-9a-f]{7}$/;

/** GitHub Actions reports each new shop PC release here, so the admin page knows when an update is waiting. */
export async function POST(req: Request) {
  if (!posAuthorized(req)) return Response.json({ error: "Not allowed." }, { status: 401 });
  if (!storeReady()) return Response.json({ error: "Setup is not finished." }, { status: 503 });
  let version: unknown;
  try {
    version = ((await req.json()) as { version?: unknown })?.version;
  } catch {
    return Response.json({ error: "Bad data." }, { status: 400 });
  }
  if (typeof version !== "string" || !VERSION.test(version)) return Response.json({ error: "Bad version." }, { status: 400 });
  try {
    await storeRelease(version);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Store unavailable." }, { status: 502 });
  }
}

/** Token-only status check: latest release, the shop PC's version and where an update is. */
export async function GET(req: Request) {
  if (!posAuthorized(req)) return Response.json({ error: "Not allowed." }, { status: 401 });
  try {
    const [release, pc, progress, command, lastSync] = await run([
      ["GET", posKeys.release],
      ["GET", posKeys.pc],
      ["GET", posKeys.updateProgress],
      ["GET", posKeys.updateCommand],
      ["GET", posKeys.lastSync],
    ]);
    const json = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : null);
    return Response.json(
      { release: json(release), pc: json(pc), progress: json(progress), requestedAt: Number(command) || null, lastSync: Number(lastSync) || null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Store unavailable." }, { status: 502 });
  }
}
