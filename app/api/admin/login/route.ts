import { cookies } from "next/headers";
import { ADMIN_COOKIE, normalizeUsername, sessionValue, verifyLogin } from "@/lib/analytics/auth";
import { keys, run, sameOrigin, storeReady } from "@/lib/analytics/store";

const MAX_FAILS = 10;
const LOCK_SECONDS = 900;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Not allowed." }, { status: 403 });
  // The lockout lives in the store, so login stays closed until it is connected.
  if (!storeReady()) return Response.json({ error: "Setup is not finished." }, { status: 503 });

  const body = await req.json().catch(() => null);
  const username = normalizeUsername(body?.username);
  if (!username) return Response.json({ error: "Wrong username or password." }, { status: 401 });

  // Lockout is per username, so one person's typos never lock the others out.
  const failKey = keys.loginFails(username);
  const [fails] = await run([["GET", failKey]]);
  if (Number(fails) >= MAX_FAILS) {
    return Response.json({ error: "Too many tries. Wait 15 minutes." }, { status: 429 });
  }

  const user = verifyLogin(username, body?.password);
  if (!user) {
    await run([
      ["INCR", failKey],
      ["EXPIRE", failKey, LOCK_SECONDS],
    ]);
    return Response.json({ error: "Wrong username or password." }, { status: 401 });
  }

  await run([["DEL", failKey]]);
  (await cookies()).set(ADMIN_COOKIE, sessionValue(user), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 30 * 86_400,
  });
  return Response.json({ ok: true });
}
