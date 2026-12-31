"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { Popover } from "radix-ui";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { markNotificationsRead } from "./actions";

interface Note {
  id: string;
  text: string;
  href: string;
  unread: boolean;
  age: string;
}

/** Selecting a notification again changes nothing in the address, so this takes people back to its spot on the page. */
function showAgain(href: string) {
  const { pathname, search, hash } = window.location;
  if (!hash || pathname + search + hash !== href) return;
  const spot = document.getElementById(hash.slice(1));
  spot?.closest("details")?.setAttribute("open", "");
  spot?.scrollIntoView();
}

export function NotificationBell({ notes }: { notes: Note[] }) {
  const [open, setOpen] = useState(false);
  const unread = notes.filter((n) => n.unread).length;
  const change = (next: boolean) => {
    setOpen(next);
    // Marked as read on closing, so new items stay highlighted while the list is open.
    if (!next && unread) void markNotificationsRead();
  };
  return (
    <Popover.Root open={open} onOpenChange={change}>
      <Popover.Trigger
        className="relative grid size-10 place-items-center rounded-md text-muted hover:bg-subtle hover:text-ink"
        aria-label={unread ? `Notifications, ${unread > 9 ? "9+" : unread} new` : "Notifications"}
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-high px-1 text-[0.625rem] font-bold text-white"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 max-h-[70dvh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-lg border border-line bg-surface shadow-lg"
        >
          <p className="border-b border-line px-4 py-3 text-sm font-bold">Notifications</p>
          {notes.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">Nothing yet</p>}
          {notes.map((note) => (
            <Link
              key={note.id}
              href={note.href}
              onClick={() => {
                change(false);
                showAgain(note.href);
              }}
              className={cn(
                "block border-b border-line px-4 py-3 text-sm last:border-0 hover:bg-subtle",
                note.unread && "bg-accent-soft/60",
              )}
            >
              {note.text}
              <span className="mt-0.5 block text-xs text-muted">{note.age}</span>
            </Link>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
