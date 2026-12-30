import { asc, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { RoleCards } from "@/features/shell/role-cards";
import { StartTour } from "@/features/shell/tour";

export const dynamic = "force-dynamic";

const ROLES = [
  { id: "maya", role: "Marketer", job: "Check an ad, fix it and send it for review." },
  { id: "dana", role: "Reviewer", job: "Work the queue and decide with the evidence in view." },
  { id: "priya", role: "Compliance lead", job: "Review, change rules and rates, and watch the numbers." },
  { id: "nina", role: "Affiliate", job: "An outside website that ClearPath pays for customers. Send ads and track live pages." },
];

export default async function HomePage() {
  const people = await db.select().from(users).where(inArray(users.id, ROLES.map((r) => r.id))).orderBy(asc(users.id));
  const cards = ROLES.flatMap((role) => {
    const person = people.find((p) => p.id === role.id);
    return person ? [{ ...role, name: person.name }] : [];
  });
  return (
    <div className="mx-auto max-w-4xl py-6 sm:py-14">
      <h1 className="max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">Review more marketing without lowering the bar</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        ClearPath Review checks each ad against the rules and today&apos;s rates, shows the reviewer the exact words at issue, and keeps watching approved ads after they go live. A person makes every decision.
      </p>
      <div className="mt-6"><StartTour /></div>
      <h2 className="mt-12 mb-3 text-lg font-bold">Or pick a role and look around</h2>
      <RoleCards cards={cards} />
      <p className="mt-8 text-sm text-muted">This is a demo. ClearPath Financial and every person, ad and affiliate in it are made up. It helps reviewers and isn&apos;t legal advice. Everyone shares the same sample data, so don&apos;t enter anything private.</p>
    </div>
  );
}
