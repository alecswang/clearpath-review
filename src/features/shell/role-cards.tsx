"use client";

import { ArrowRight } from "lucide-react";
import { useAction } from "@/components/use-action";
import { chooseRole } from "./actions";

export function RoleCards({ cards }: { cards: { id: string; role: string; job: string; name: string }[] }) {
  const { busy, run } = useAction();
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {cards.map((card) => (
        <li key={card.id}>
          <button type="button" disabled={busy} onClick={() => run(() => chooseRole(card.id))} className="group flex h-full w-full items-start justify-between gap-4 rounded-lg border border-line bg-surface p-4 text-left hover:border-accent disabled:opacity-60">
            <span>
              <span className="block font-bold">{card.role}</span>
              <span className="mt-0.5 block text-sm text-muted">{card.job}</span>
              <span className="mt-2 block text-xs text-muted">Signs you in as {card.name}</span>
            </span>
            <ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-muted group-hover:text-accent" />
          </button>
        </li>
      ))}
    </ul>
  );
}
