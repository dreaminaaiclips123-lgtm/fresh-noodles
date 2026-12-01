import { timingSafeEqual } from "node:crypto";

/** True when the request carries the shop PC's shared POS_SYNC_TOKEN. */
export function posAuthorized(req: Request) {
  const token = process.env.POS_SYNC_TOKEN;
  const sent = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!token || !sent) return false;
  const a = Buffer.from(sent);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
