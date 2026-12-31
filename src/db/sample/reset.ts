import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { db, type Transaction } from "@/db/client";
import {
  affiliates,
  assets,
  comments,
  decisions,
  disclosures,
  events,
  findings,
  issues,
  notifications,
  placements,
  prechecks,
  rateSheets,
  rules,
  samplePages,
  settings,
  uploads,
  users,
  versions,
} from "@/db/schema";
import { SYSTEM } from "@/features/audit/record";
import { SAMPLE_PREFIX, scanPlacement } from "@/features/affiliates/scan";
import { runCodeChecks } from "@/features/precheck/code-checks";
import { contextOf, finishPrecheck, startPrecheck } from "@/features/precheck/service";
import { SAMPLE_VISITOR } from "@/features/precheck/usage";
import { dueDate, STARTING_TIMES } from "@/features/review/due-date";
import { addVersion } from "@/features/review/workflow";
import { STARTING_DISCLOSURES, STARTING_RATES, STARTING_RULES } from "@/features/rules/rulebook";
import { addDays, toDateString } from "@/lib/dates";
import { ensureBucket, saveFile } from "@/lib/storage";
import { USUAL_DURATION, type Channel, type Product } from "@/lib/types";
import { HISTORY_COPY, SAMPLE_ASSETS, SAMPLE_IMAGE_ID, type SampleAsset } from "./assets";
import { AFFILIATES, PEOPLE } from "./people";

const HOUR = 3_600_000;
const FIRST_NUMBER = 1001;
const HISTORY_COUNT = 72;
const nameOf = (id: string) => PEOPLE.find((p) => p.id === id)!.name;

/** The people, affiliates and banner image that the sample assets point to. Safe to run again. */
async function prepareSamples(): Promise<void> {
  await db.insert(affiliates).values(AFFILIATES).onConflictDoNothing();
  await db
    .insert(users)
    .values(PEOPLE)
    .onConflictDoUpdate({ target: users.id, set: { title: sql`excluded.title`, takesAds: sql`excluded.takes_ads` } });
  const data = await readFile(path.join(process.cwd(), "src/db/sample/spring-card-banner.png"));
  await ensureBucket();
  await saveFile(SAMPLE_IMAGE_ID, data, "image/png");
  await db
    .insert(uploads)
    .values({
      id: SAMPLE_IMAGE_ID,
      ownerId: "maya",
      storageKey: SAMPLE_IMAGE_ID,
      sha256: createHash("sha256").update(data).digest("hex"),
      fileName: "spring-card-banner.png",
      mimeType: "image/png",
      size: data.length,
    })
    .onConflictDoNothing();
}

/** Clears everything visitors did and rebuilds the sample data, dated relative to now. */
export async function resetSampleData(): Promise<void> {
  await prepareSamples();
  const placementIds = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(727)`);
    await tx.execute(sql`select set_config('clearpath.resetting', 'on', true)`);
    for (const table of [
      notifications,
      issues,
      placements,
      comments,
      findings,
      prechecks,
      decisions,
      versions,
      assets,
      events,
      samplePages,
      rateSheets,
      rules,
      disclosures,
      settings,
    ]) {
      await tx.delete(table);
    }
    await tx.insert(settings).values({ id: 1 });
    await tx.insert(rules).values(STARTING_RULES);
    await tx.insert(disclosures).values(STARTING_DISCLOSURES);
    await tx.insert(rateSheets).values(
      (Object.keys(STARTING_RATES) as Product[]).map((product) => ({
        product,
        version: 1,
        terms: STARTING_RATES[product],
      })),
    );

    const now = new Date();
    await addHistory(tx, now);
    const added: string[] = [];
    for (const [index, sample] of SAMPLE_ASSETS.entries()) {
      const placementId = await addSample(tx, sample, `CP-${FIRST_NUMBER + index}`, now);
      if (placementId) added.push(placementId);
    }
    await tx.execute(sql.raw(`alter sequence asset_number_seq restart with ${FIRST_NUMBER + SAMPLE_ASSETS.length}`));
    return added;
  });
  for (const id of placementIds) await scanPlacement(id, SYSTEM);
}

/** Runs Claude on the sample queue. Answers are cached, so later resets don't pay again. */
export async function precheckSamples(): Promise<void> {
  const waiting = await db.select({ id: assets.id }).from(assets).where(eq(assets.status, "in_review"));
  const queue = waiting.map((a) => a.id);
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) await finishPrecheck(id, SAMPLE_VISITOR);
  };
  await Promise.all(Array.from({ length: 4 }, worker));
}

async function addSample(tx: Transaction, sample: SampleAsset, id: string, now: Date): Promise<string | null> {
  const person = PEOPLE.find((p) => p.id === sample.submitter)!;
  const last = sample.versions.length;
  const sentAt = (number: number) => new Date(now.getTime() - (sample.hoursAgo + (last - number) * 44) * HOUR);
  const latest = sentAt(last);
  const launchDate = toDateString(addDays(now, sample.launchInDays));
  const waiting = sample.status === "in_review";
  const decidedAt = waiting ? null : new Date(latest.getTime() + Math.min(sample.hoursAgo * 0.6, 21) * HOUR);
  const expiresAt = sample.expiresInDays ? toDateString(addDays(now, sample.expiresInDays)) : null;

  const base = {
    id,
    title: sample.title,
    product: sample.product,
    channel: sample.channel,
    audience: sample.audience ?? ("general" as const),
    affiliateId: person.affiliateId ?? null,
    submitterId: sample.submitter,
    launchDate,
    duration: USUAL_DURATION[sample.channel],
    isSample: true,
    submittedAt: sentAt(1),
    roundStartedAt: latest,
    dueAt: dueDate(latest, launchDate, STARTING_TIMES),
    createdAt: sentAt(1),
  };
  await tx.insert(assets).values({ ...base, status: "in_review" });

  for (const [index, body] of sample.versions.entries()) {
    const number = index + 1;
    const fingerprint = await addVersion(tx, {
      assetId: id,
      number,
      body,
      sourceUrl: null,
      uploadId: sample.uploadId ?? null,
      changeNote: null,
      createdById: sample.submitter,
      submittedAt: sentAt(number),
    });
    await tx.update(assets).set({ currentVersion: number }).where(eq(assets.id, id));
    await startPrecheck(tx, id, { waitForClaude: number === last && waiting });
    await tx.insert(events).values({
      assetId: id,
      actorId: person.id,
      actorName: person.name,
      type: number === 1 ? "submitted" : "resubmitted",
      summary: `Submitted version ${number}`,
      data: { version: number, fingerprint },
      createdAt: sentAt(number),
    });

    const isLast = number === last;
    const type = !isLast
      ? "request_changes"
      : sample.status === "approved"
        ? "approve"
        : sample.status === "changes_requested"
          ? "request_changes"
          : sample.status === "rejected"
            ? "reject"
            : null;
    if (!type || !sample.reviewer) continue;
    const when = isLast ? decidedAt! : new Date(sentAt(number).getTime() + 20 * HOUR);
    const note = type === "approve" ? null : (sample.feedback ?? null);
    if (type !== "approve")
      await tx
        .update(findings)
        .set({ status: "confirmed", handledById: sample.reviewer, handledAt: when })
        .where(eq(findings.assetId, id));
    await tx.insert(decisions).values({
      assetId: id,
      versionNumber: number,
      reviewerId: sample.reviewer,
      type,
      note,
      fingerprint,
      roundStartedAt: sentAt(number),
      createdAt: when,
    });
    const [eventType, verb] = {
      approve: ["approved", "Approved"],
      request_changes: ["changes_requested", "Requested changes to"],
      reject: ["rejected", "Rejected"],
    }[type];
    await tx.insert(events).values({
      assetId: id,
      actorId: sample.reviewer,
      actorName: nameOf(sample.reviewer),
      type: eventType,
      summary: `${verb} version ${number}`,
      data: { version: number, fingerprint, note },
      createdAt: when,
    });
  }

  await tx
    .update(assets)
    .set({
      status: sample.status,
      reviewerId: sample.reviewer ?? null,
      decidedAt,
      expiresAt,
      approvedVersion: sample.status === "approved" ? last : null,
    })
    .where(eq(assets.id, id));

  if (sample.internalNote && sample.reviewer) {
    await tx.insert(comments).values({
      assetId: id,
      versionNumber: last,
      authorId: sample.reviewer,
      body: sample.internalNote,
      internal: true,
      createdAt: new Date(latest.getTime() + 2 * HOUR),
    });
  }
  if (sample.reply) {
    await tx.insert(comments).values({
      assetId: id,
      versionNumber: last,
      authorId: sample.submitter,
      body: sample.reply,
      needsReview: true,
      createdAt: latest,
    });
    await tx.insert(notifications).values({
      userId: sample.reviewer!,
      text: `${person.name} commented on ${sample.title}`,
      href: `/assets/${id}`,
      createdAt: latest,
    });
  }
  if (sample.status === "changes_requested") {
    await tx.insert(notifications).values({
      userId: sample.submitter,
      text: `${sample.title}: needs changes`,
      href: `/assets/${id}`,
      createdAt: decidedAt!,
    });
  }
  if (!sample.page || !person.affiliateId) return null;
  await tx.insert(samplePages).values({
    slug: sample.page.slug,
    siteName: AFFILIATES.find((a) => a.id === person.affiliateId)!.name,
    headline: sample.page.headline,
    approvedBody: sample.versions[last - 1],
    changedBody: sample.page.changedBody,
    showChanged: sample.page.showChanged,
  });
  const [placement] = await tx
    .insert(placements)
    .values({
      assetId: id,
      affiliateId: person.affiliateId,
      url: `${SAMPLE_PREFIX}${sample.page.slug}`,
      createdAt: decidedAt!,
    })
    .returning({ id: placements.id });
  return placement.id;
}

/** The same sequence every time, so a reset always looks the same. */
function repeatableRandom(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const AFFILIATE_LINE = "We earn a commission when you apply through our links.";

/** Finished work from the last eight weeks, so the dashboard has something to measure. */
async function addHistory(tx: Transaction, now: Date): Promise<void> {
  const random = repeatableRandom(11);
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  const topics = [
    "Holiday",
    "Back to school",
    "Moving day",
    "Tax season",
    "Welcome",
    "Weekend",
    "Small projects",
    "Road trip",
  ];
  const kinds: Record<Channel, string> = {
    email: "email",
    landing_page: "landing page",
    social: "post",
    display: "banner",
    direct_mail: "letter",
    sms: "text",
  };

  const rows = {
    assets: [] as (typeof assets.$inferInsert)[],
    versions: [] as (typeof versions.$inferInsert)[],
    findings: [] as (typeof findings.$inferInsert)[],
    decisions: [] as (typeof decisions.$inferInsert)[],
    events: [] as (typeof events.$inferInsert)[],
  };

  for (let i = 0; i < HISTORY_COUNT; i += 1) {
    const id = `CP-${FIRST_NUMBER - HISTORY_COUNT + i}`;
    const product = pick(["loan", "loan", "card", "card", "mortgage"] as const);
    const channel = pick(["email", "email", "landing_page", "social", "display", "sms"] as const);
    const marketer = pick(["maya", "theo"]);
    // Affiliates send in some of the loan and card ads.
    const submitter = i % 5 !== 2 || product === "mortgage" ? marketer : product === "card" ? "omar" : "nina";
    const affiliateId = PEOPLE.find((p) => p.id === submitter)?.affiliateId ?? null;
    const reviewer = pick(["dana", "luis", "dana", "luis", "priya"]);
    const copy = pick(HISTORY_COPY[product]);
    const needsTwo = random() < 0.42;
    // Spread evenly over 55 days, ending three days ago, so nothing lands in the future.
    let clock = now.getTime() - (3 + 55 * (1 - i / HISTORY_COUNT)) * 24 * HOUR;
    const submittedAt = new Date(clock);
    const title = `${topics[i % topics.length]} ${kinds[channel]}`;
    const context = contextOf({ product, channel, audience: "general", affiliateId });

    let roundStartedAt = submittedAt;
    let decidedAt = submittedAt;
    const clean = affiliateId ? `${copy.clean} ${AFFILIATE_LINE}` : copy.clean;
    for (const [index, body] of (needsTwo ? [copy.flawed, clean] : [clean]).entries()) {
      const number = index + 1;
      const approve = !needsTwo || number === 2;
      const fingerprint = createHash("sha256")
        .update(JSON.stringify([body, ""]))
        .digest("hex");
      roundStartedAt = new Date(clock);
      decidedAt = new Date(clock + (2 + random() * (approve ? 26 : 34)) * HOUR);
      rows.versions.push({
        assetId: id,
        number,
        body,
        createdById: submitter,
        submittedAt: roundStartedAt,
        fingerprint,
      });
      for (const f of runCodeChecks(body, context, STARTING_RULES, STARTING_RATES[product])) {
        const dismissed = approve || random() < 0.12;
        rows.findings.push({
          ...f,
          assetId: id,
          versionNumber: number,
          status: dismissed ? "dismissed" : "confirmed",
          dismissReason: dismissed ? "Covered elsewhere on the page" : null,
          handledById: reviewer,
          handledAt: decidedAt,
          createdAt: roundStartedAt,
        });
      }
      rows.decisions.push({
        assetId: id,
        versionNumber: number,
        reviewerId: reviewer,
        type: approve ? "approve" : "request_changes",
        note: approve ? null : "Please fix the findings marked on this version.",
        fingerprint,
        roundStartedAt,
        createdAt: decidedAt,
      });
      rows.events.push(
        {
          assetId: id,
          actorId: submitter,
          actorName: nameOf(submitter),
          type: number === 1 ? "submitted" : "resubmitted",
          summary: `Submitted version ${number}`,
          data: { version: number, fingerprint },
          createdAt: roundStartedAt,
        },
        {
          assetId: id,
          actorId: reviewer,
          actorName: nameOf(reviewer),
          type: approve ? "approved" : "changes_requested",
          summary: `${approve ? "Approved" : "Requested changes to"} version ${number}`,
          data: { version: number, fingerprint },
          createdAt: decidedAt,
        },
      );
      clock = decidedAt.getTime() + (1 + random() * 8) * HOUR;
    }
    const last = needsTwo ? 2 : 1;
    rows.assets.push({
      id,
      title,
      product,
      channel,
      audience: "general",
      submitterId: submitter,
      affiliateId,
      reviewerId: reviewer,
      status: "approved",
      launchDate: toDateString(addDays(submittedAt, 10)),
      duration: USUAL_DURATION[channel],
      submittedAt,
      roundStartedAt,
      dueAt: dueDate(roundStartedAt, null, STARTING_TIMES),
      decidedAt,
      currentVersion: last,
      approvedVersion: last,
      expiresAt: USUAL_DURATION[channel] === "ongoing" ? toDateString(addDays(decidedAt, 180)) : null,
      isSample: true,
      createdAt: submittedAt,
    });
  }
  await tx.insert(assets).values(rows.assets);
  await tx.insert(versions).values(rows.versions);
  await tx.insert(findings).values(rows.findings);
  await tx.insert(decisions).values(rows.decisions);
  await tx.insert(events).values(rows.events.sort((a, b) => a.createdAt!.getTime() - b.createdAt!.getTime()));
}
