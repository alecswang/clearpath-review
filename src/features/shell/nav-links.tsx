"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function NavLinks({ links }: { links: { href: string; label: string; toDo?: number }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex">
      {links.map(({ href, label, toDo }) => {
        // An open asset belongs to the queue for reviewers, and to My ads for everyone else.
        const active =
          path === href || path.startsWith(`${href}/`) || (href === "/queue" && path.startsWith("/assets/"));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-11 items-center border-b-2 px-3 text-sm font-semibold whitespace-nowrap md:h-14",
              active ? "border-accent text-accent-dark" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {label}
            {toDo ? (
              <span className="ml-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-medium-soft px-1.5 text-xs text-medium tabular-nums">
                {toDo}
                <span className="sr-only"> to fix</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
