import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { assets, uploads, versions } from "@/db/schema";
import { canView } from "@/lib/access";
import { getCurrentUser } from "@/lib/session";
import { readStoredFile, temporaryUrl } from "@/lib/storage";

/** Serves an uploaded file to people who can see its asset. */
export async function GET(_request: Request, { params }: RouteContext<"/files/[id]">) {
  const missing = new Response("Not found", { status: 404 });
  const user = await getCurrentUser();
  const id = z.uuid().safeParse((await params).id);
  if (!user || !id.success) return missing;

  const [upload] = await db.select().from(uploads).where(eq(uploads.id, id.data));
  if (!upload) return missing;
  if (upload.ownerId !== user.id) {
    const using = await db
      .select({ submitterId: assets.submitterId, affiliateId: assets.affiliateId })
      .from(versions)
      .innerJoin(assets, eq(assets.id, versions.assetId))
      .where(eq(versions.uploadId, upload.id));
    if (!using.some((asset) => canView(user, asset))) return missing;
  }

  const link = await temporaryUrl(upload.storageKey);
  if (link)
    return new Response(null, { status: 302, headers: { location: link, "cache-control": "private, no-store" } });
  return new Response(new Uint8Array(await readStoredFile(upload.storageKey)), {
    headers: {
      "content-type": upload.mimeType,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
}
