import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db/client";
import { samplePages } from "@/db/schema";
import { ToggleSamplePage } from "@/features/affiliates/toggle-sample-page";

export const metadata: Metadata = { title: "Sample affiliate site", robots: { index: false } };

/** A stand-in for an affiliate's own website, so the scan can be tried end to end. */
export default async function SampleSitePage({ params }: PageProps<"/sites/[slug]">) {
  const [page] = await db
    .select()
    .from(samplePages)
    .where(eq(samplePages.slug, (await params).slug));
  if (!page) notFound();
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-ink px-4 py-3 text-sm text-white">
        <p>
          A made-up affiliate site. It&apos;s showing the <strong>{page.showChanged ? "changed" : "approved"}</strong>{" "}
          ad.
        </p>
        <ToggleSamplePage slug={page.slug} changed={page.showChanged} />
      </div>
      <article className="rounded-lg border border-line bg-surface p-6 sm:p-10">
        <p className="text-sm font-bold text-[#7a3b9a]">{page.siteName}</p>
        <h1 className="mt-2 font-copy text-3xl font-semibold">{page.headline}</h1>
        <div className="mt-5 font-copy text-lg leading-relaxed whitespace-pre-wrap">
          {page.showChanged ? page.changedBody : page.approvedBody}
        </div>
      </article>
    </div>
  );
}
