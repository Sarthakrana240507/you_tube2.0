// Recalculates like/dislike totals from the reaction records.
import { getConfig } from "../config/env.js";
import { connectDB, disconnectDB } from "../config/db.js";
import Video from "../models/Video.js";
import { syncCounts } from "../controllers/like.js";

await connectDB(getConfig().dbUrl, { retries: 1 });
let count = 0;
for await (const video of Video.find().select("_id").cursor()) {
  await syncCounts(video._id);
  count += 1;
}
console.log(`Recalculated counts for ${count} videos.`);
await disconnectDB();
