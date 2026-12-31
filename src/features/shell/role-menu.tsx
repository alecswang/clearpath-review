"use client";

import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useAction } from "@/components/use-action";
import type { Role } from "@/lib/types";
import { chooseRole } from "./actions";

interface Person {
  id: string;
  name: string;
  title: string;
  role: Role;
  roleLabel: string;
}

export function RoleMenu({
  current,
  people,
}: {
  current: { id: string; name: string; role: string };
  people: Person[];
}) {
  const { busy, run } = useAction();
  const order: Role[] = ["marketer", "affiliate", "reviewer", "lead"];
  const sorted = [...people].sort(
    (a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.name.localeCompare(b.name),
  );
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        disabled={busy}
        className="flex h-10 items-center gap-2 rounded-md px-2 text-left hover:bg-subtle"
      >
        <span
          aria-hidden
          className="grid size-7 place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent-dark"
        >
          {current.name
            .split(" ")
            .map((w) => w[0])
            .join("")}
        </span>
        <span className="sr-only leading-tight lg:not-sr-only">
          <span className="block text-sm font-semibold">{current.name}</span>
          <span className="block text-xs text-muted">
            {current.role}
            <span className="sr-only">. Switch demo role</span>
          </span>
        </span>
        <ChevronDown className="size-4 text-muted" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-72 rounded-lg border border-line bg-surface p-1 shadow-lg"
        >
          <DropdownMenu.Label className="px-3 py-2 text-xs text-muted">Switch demo role</DropdownMenu.Label>
          {sorted.map((person) => (
            <DropdownMenu.Item
              key={person.id}
              onSelect={() => run(() => chooseRole(person.id))}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-subtle"
            >
              <span>
                <span className="block font-semibold">{person.name}</span>
                <span className="block text-xs text-muted">{person.title}</span>
              </span>
              {person.id === current.id && <Check className="size-4 text-accent" aria-label="Current role" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
