// Prints a password hash for one entry in the ADMIN_USERS environment variable.
// Usage: node scripts/hash-admin-password.mjs <password>
import { randomBytes, scryptSync } from "node:crypto";

const password = process.argv[2];
if (!password) {
  console.error("Usage: node scripts/hash-admin-password.mjs <password>");
  process.exit(1);
}
const salt = randomBytes(16);
console.log(`${salt.toString("hex")}:${scryptSync(password, salt, 32).toString("hex")}`);
