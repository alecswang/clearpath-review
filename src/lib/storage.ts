import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { StorageClient } from "@supabase/storage-js";

const BUCKET = "uploads";
const LOCAL_FOLDER = path.join(process.cwd(), ".data", "uploads");

function bucketClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return new StorageClient(`${url}/storage/v1`, { apikey: key, Authorization: `Bearer ${key}` });
  if (process.env.VERCEL) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set.");
  return null;
}

/** Saves a file to the private Supabase bucket, or to disk during local development. */
export async function saveFile(key: string, data: Buffer, mimeType: string): Promise<void> {
  const client = bucketClient();
  if (client) {
    const { error } = await client.from(BUCKET).upload(key, data, { contentType: mimeType, upsert: true });
    if (error) throw error;
    return;
  }
  await mkdir(LOCAL_FOLDER, { recursive: true });
  await writeFile(path.join(LOCAL_FOLDER, path.basename(key)), data);
}

export async function readStoredFile(key: string): Promise<Buffer> {
  const client = bucketClient();
  if (client) {
    const { data, error } = await client.from(BUCKET).download(key);
    if (error) throw error;
    return Buffer.from(await data.arrayBuffer());
  }
  return readFile(path.join(LOCAL_FOLDER, path.basename(key)));
}

/** A link that works for one minute. Local files have no link and are streamed instead. */
export async function temporaryUrl(key: string): Promise<string | null> {
  const client = bucketClient();
  if (!client) return null;
  const { data, error } = await client.from(BUCKET).createSignedUrl(key, 60);
  if (error) throw error;
  return data.signedUrl;
}

/** Creates the private bucket if it's missing. Runs with the database setup. */
export async function ensureBucket(): Promise<void> {
  const client = bucketClient();
  if (!client) return;
  const { data } = await client.getBucket(BUCKET);
  if (data) return;
  const { error } = await client.createBucket(BUCKET, { public: false, fileSizeLimit: "4MB" });
  if (error) throw error;
}
