// Usage: npm run make:admin -- someone@example.com
import { getConfig } from "../config/env.js";
import { connectDB, disconnectDB } from "../config/db.js";
import users from "../models/Auth.js";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run make:admin -- someone@example.com");
  process.exit(1);
}
await connectDB(getConfig().dbUrl, { retries: 1 });
const user = await users.findOneAndUpdate({ email }, { role: "admin" }, { returnDocument: "after" });
console.log(user ? `${email} is now an administrator.` : `No account with the e-mail ${email}.`);
await disconnectDB();
process.exit(user ? 0 : 1);
