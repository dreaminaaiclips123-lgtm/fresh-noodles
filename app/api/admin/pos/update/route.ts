import { isSuperAdmin } from "@/lib/analytics/auth";
import { cancelPcUpdate, requestPcUpdate } from "@/lib/analytics/pos";
import { sameOrigin } from "@/lib/analytics/store";

/** Superadmin only: ask the shop PC to install the latest version now. */
export async function POST(req: Request) {
  if (!sameOrigin(req) || !(await isSuperAdmin())) {
    return Response.json({ error: "Sign in again." }, { status: 401 });
  }
  try {
    await requestPcUpdate();
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Couldn't reach the store. Try again." }, { status: 502 });
  }
}

/** Superadmin only: cancel a waiting update request (and clear the progress bar). */
export async function DELETE(req: Request) {
  if (!sameOrigin(req) || !(await isSuperAdmin())) {
    return Response.json({ error: "Sign in again." }, { status: 401 });
  }
  try {
    await cancelPcUpdate();
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Couldn't reach the store. Try again." }, { status: 502 });
  }
}
