import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "fn_admin";

/**
 * Accounts:
 * - The superadmin signs in as SUPER_USERNAME with ADMIN_PASSWORD. Only the
 *   superadmin can reset stats or connect Telegram.
 * - Admins come from ADMIN_USERS, a JSON list kept only in Vercel (never in this
 *   public repo): [{"username":"mahmoud","name":"Mahmoud","hash":"<salt>:<scrypt>"}].
 *   Make a hash with: node scripts/hash-admin-password.mjs <password>
 * ADMIN_PASSWORD also signs every session, so changing it signs everyone out.
 * Changing one admin's hash signs only that admin out.
 */
export const SUPER_USERNAME = "toumy";

export type Role = "superadmin" | "admin";
export type AdminUser = { username: string; name: string; role: Role };
type Account = AdminUser & { check: (attempt: string) => boolean; stamp: string };

const secret = process.env.ADMIN_PASSWORD;

const safeEqual = (a: string | Buffer, b: string | Buffer) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const scryptMatches = (attempt: string, stored: string) => {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  return safeEqual(scryptSync(attempt, Buffer.from(salt, "hex"), expected.length), expected);
};

function loadAccounts(): Map<string, Account> {
  const accounts = new Map<string, Account>();
  if (!secret) return accounts;

  accounts.set(SUPER_USERNAME, {
    username: SUPER_USERNAME,
    name: "Toumy",
    role: "superadmin",
    check: (attempt) => safeEqual(attempt, secret),
    stamp: "super",
  });

  let list: unknown = [];
  try {
    list = JSON.parse(process.env.ADMIN_USERS || "[]");
  } catch {
    console.error("ADMIN_USERS is not valid JSON; only the superadmin can sign in.");
  }
  for (const entry of Array.isArray(list) ? list : []) {
    const username = String(entry?.username ?? "").trim().toLowerCase();
    const hash = String(entry?.hash ?? "");
    if (!username || !hash || accounts.has(username)) continue;
    accounts.set(username, {
      username,
      name: String(entry?.name || username),
      role: "admin",
      check: (attempt) => scryptMatches(attempt, hash),
      stamp: hash,
    });
  }
  return accounts;
}

const accounts = loadAccounts();

export const normalizeUsername = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase().slice(0, 64) : "";

const signature = (account: Account) =>
  createHmac("sha256", secret ?? "")
    .update(`fn-admin-session-v2|${account.username}|${account.role}|${account.stamp}`)
    .digest("hex");

/** Cookie value: "<username>.<signature>". */
export const sessionValue = (user: AdminUser) => {
  const account = accounts.get(user.username);
  return account ? `${account.username}.${signature(account)}` : "";
};

/** Returns the account when the username and password match, otherwise null. */
export function verifyLogin(username: string, password: string): AdminUser | null {
  const account = accounts.get(username);
  if (!account || typeof password !== "string" || !account.check(password)) return null;
  return { username: account.username, name: account.name, role: account.role };
}

/** The signed-in admin, or null. */
export async function currentAdmin(): Promise<AdminUser | null> {
  if (!secret) return null;
  const value = (await cookies()).get(ADMIN_COOKIE)?.value ?? "";
  const dot = value.lastIndexOf(".");
  if (dot < 1) return null;
  const account = accounts.get(value.slice(0, dot));
  if (!account || !safeEqual(value.slice(dot + 1), signature(account))) return null;
  return { username: account.username, name: account.name, role: account.role };
}

export const isAdmin = async () => Boolean(await currentAdmin());

export const isSuperAdmin = async () => (await currentAdmin())?.role === "superadmin";
