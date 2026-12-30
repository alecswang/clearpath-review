import "@/lib/load-env";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { claudeIsConfigured } from "@/lib/claude";
import { ensureBucket, saveFile } from "@/lib/storage";
import { db } from "./client";
import { SAMPLE_IMAGE_ID } from "./sample/assets";
import { AFFILIATES, PEOPLE } from "./sample/people";
import { precheckSamples, resetSampleData } from "./sample/reset";
import { affiliates, uploads, users } from "./schema";

await ensureBucket();
await db.insert(affiliates).values(AFFILIATES).onConflictDoNothing();
await db.insert(users).values(PEOPLE).onConflictDoNothing();

const [image] = await db.select().from(uploads).where(eq(uploads.id, SAMPLE_IMAGE_ID));
if (!image) {
  const data = await readFile("src/db/sample/spring-card-banner.png");
  await saveFile(SAMPLE_IMAGE_ID, data, "image/png");
  await db.insert(uploads).values({ id: SAMPLE_IMAGE_ID, ownerId: "maya", storageKey: SAMPLE_IMAGE_ID, sha256: createHash("sha256").update(data).digest("hex"), fileName: "spring-card-banner.png", mimeType: "image/png", size: data.length });
}

await resetSampleData();
console.log("Sample data is ready.");
if (claudeIsConfigured()) console.log("Running Claude on the sample queue. This takes about a minute.");
await precheckSamples();
process.exit(0);
