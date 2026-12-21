// Prepares accounts created before Phase 1. Shows what it would do unless --apply is given.
// Nothing is deleted: duplicate e-mail addresses are only reported.
import mongoose from "mongoose";
import { getConfig } from "../config/env.js";
import { uniqueUsername } from "../services/users.js";
import users from "../models/Auth.js";

export async function migrateUsers({ apply = false, log = console.log } = {}) {
  const rows = await users.collection.find({}, { projection: { email: 1, username: 1 } }).toArray();
  const byEmail = Map.groupBy(rows, (u) => String(u.email).trim().toLowerCase());
  const duplicates = [...byEmail].filter(([, group]) => group.length > 1);
  let changed = 0;

  for (const [email, group] of byEmail) {
    if (group.length > 1) continue;
    const [user] = group;
    const set = {};
    if (user.email !== email) set.email = email;
    if (!user.username) set.username = await uniqueUsername(email.split("@")[0]);
    if (!Object.keys(set).length) continue;
    changed += 1;
    if (apply) await users.collection.updateOne({ _id: user._id }, { $set: set });
  }

  log(`${rows.length} accounts, ${changed} ${apply ? "updated" : "would be updated"}.`);
  for (const [email, group] of duplicates) {
    log(`Duplicate e-mail ${email}: ${group.map((u) => u._id).join(", ")} (resolve by hand)`);
  }
  return { changed, duplicates: duplicates.length };
}

if (process.argv[1]?.endsWith("migrateUsers.js")) {
  // Indexes are not built automatically, so duplicates cannot make the connection fail.
  mongoose.set("autoIndex", false);
  await mongoose.connect(getConfig().dbUrl);
  const apply = process.argv.includes("--apply");
  await migrateUsers({ apply });
  if (!apply) console.log("Run again with --apply to make the changes.");
  await mongoose.disconnect();
}
