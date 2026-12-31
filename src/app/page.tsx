import { asc, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { RoleCards } from "@/features/shell/role-cards";
import { StartTour } from "@/features/tour/tour";

export const dynamic = "force-dynamic";

const ROLES = [
  { id: "maya", role: "Marketer", job: "Check an ad, fix it and send it for review." },
  { id: "dana", role: "Reviewer", job: "Work the queue and decide with the evidence in view." },
  { id: "priya", role: "Compliance lead", job: "Review, change rules and rates, and watch the numbers." },
  { id: "nina", role: "Affiliate", job: "Send ads and track the pages they run on." },
];

export default async function HomePage() {
  const people = await db
    .select()
    .from(users)
    .where(
      inArray(
        users.id,
        ROLES.map((r) => r.id),
      ),
    )
    .orderBy(asc(users.id));
  const cards = ROLES.flatMap((role) => {
    const person = people.find((p) => p.id === role.id);
    return person ? [{ ...role, name: person.name }] : [];
  });
  return (
    <div className="mx-auto max-w-4xl py-6 sm:py-14">
      <h1 className="max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">
        Review more marketing without lowering the bar
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        Check every ad, decide with the evidence in front of you, and catch changes after it goes live.
      </p>
      <div className="mt-6">
        <StartTour />
      </div>
      <h2 className="mt-12 mb-3 text-lg font-bold">Or pick a role and look around</h2>
      <RoleCards cards={cards} />
      <p className="mt-8 text-sm text-muted">
        This demo uses made-up companies, people and ads. Everyone shares the same data, so don&apos;t enter anything
        private. It isn&apos;t legal advice.
      </p>
    </div>
  );
}
