import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db/client";
import { notifications, users } from "@/db/schema";
import { countSentBack } from "@/features/queue/queries";
import { TourButton } from "@/features/tour/tour";
import { describeAge } from "@/lib/dates";
import { homePath, isReviewer, type CurrentUser } from "@/lib/session";
import { ROLE_LABEL } from "@/lib/types";
import { NavLinks } from "./nav-links";
import { NotificationBell } from "./notification-bell";
import { RoleMenu } from "./role-menu";

const REVIEW_LINKS = [
  { href: "/queue", label: "Queue" },
  { href: "/live-ads", label: "Live ads" },
  { href: "/rules", label: "Rules" },
  { href: "/dashboard", label: "Dashboard" },
];
const SUBMIT_LINKS = [
  { href: "/submit", label: "Submit" },
  { href: "/assets", label: "My ads" },
];

export async function TopBar({ user }: { user: CurrentUser }) {
  const [notes, people, sentBack] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(20),
    db.select().from(users),
    isReviewer(user) ? 0 : countSentBack(user),
  ]);
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-3 px-4 md:gap-x-6 sm:px-6">
        <Link
          href={homePath(user)}
          className="flex h-14 items-center text-lg font-bold tracking-tight text-accent-dark"
        >
          ClearPath
        </Link>
        <div className="order-last -mx-4 w-[calc(100%+2rem)] overflow-x-auto border-t border-line px-2 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-4 md:order-none md:mx-0 md:w-auto md:border-0 md:px-0">
          <NavLinks
            links={
              isReviewer(user)
                ? REVIEW_LINKS
                : SUBMIT_LINKS.map((link) => (link.href === "/assets" ? { ...link, toDo: sentBack } : link))
            }
          />
        </div>
        <div className="ml-auto flex items-center sm:gap-1">
          <TourButton />
          <NotificationBell
            notes={notes.map((n) => ({
              id: n.id,
              text: n.text,
              href: n.href,
              unread: n.readAt === null,
              age: describeAge(n.createdAt),
            }))}
          />
          <RoleMenu
            current={{ id: user.id, name: user.name, role: ROLE_LABEL[user.role] }}
            people={people.map((p) => ({
              id: p.id,
              name: p.name,
              title: p.title,
              role: p.role,
              roleLabel: ROLE_LABEL[p.role],
            }))}
          />
        </div>
      </div>
    </header>
  );
}
