"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card } from "@/components/ui/layout";
import { Saving } from "@/components/ui/saving";
import { useAction } from "@/components/use-action";
import { cn, plural } from "@/lib/utils";
import { saveReviewTimes, setTakesAds } from "./actions";
import type { ReviewTimes } from "./due-date";

const TIMES: { key: keyof ReviewTimes; label: string; unit: string; hint?: string }[] = [
  { key: "reviewDays", label: "Normal review", unit: "business days", hint: "Sooner if the ad launches before that." },
  { key: "reopenedDays", label: "Ad that lost its approval", unit: "business days" },
  { key: "shortestHours", label: "Least time a reviewer gets", unit: "hours", hint: "Even if the ad launches today." },
];

export function ReviewSettings({
  reviewers,
  times,
  userId,
  canEdit,
}: {
  reviewers: { id: string; name: string; waiting: number; takesAds: boolean }[];
  times: ReviewTimes;
  userId: string;
  canEdit: boolean;
}) {
  const { busy, run } = useAction();
  const [draft, setDraft] = useState(
    () => Object.fromEntries(TIMES.map((t) => [t.key, String(times[t.key])])) as Record<keyof ReviewTimes, string>,
  );
  const dirty = TIMES.some((t) => draft[t.key] !== String(times[t.key]));
  const next = Object.fromEntries(
    TIMES.map((t) => [t.key, draft[t.key].trim() === "" ? NaN : Number(draft[t.key])]),
  ) as unknown as ReviewTimes;
  const change = (id: string, name: string, takesAds: boolean) =>
    run(
      () => setTakesAds(id, takesAds),
      ({ moved, stuck }) => {
        if (stuck)
          return toast.warning(
            `Nobody else takes new ads, so ${plural(stuck, "waiting ad")} stayed with ${name}. New ads won't have a reviewer.`,
            { duration: 9000 },
          );
        toast.success(
          takesAds
            ? `${name} gets new ads again.${moved ? ` ${plural(moved, "waiting ad")} went to ${name}.` : ""}`
            : `${name} won't get new ads.${moved ? ` ${plural(moved, "waiting ad")} moved to the others.` : ""}`,
        );
      },
    );

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card>
        <div className="border-b border-line px-4 py-3">
          <h2 className="font-bold">Who gets new ads</h2>
          <p className="text-[0.8125rem] text-muted">
            Each new ad goes to the person with the fewest waiting.
            {!canEdit && " Only the compliance lead can change this."}
          </p>
        </div>
        <ul className="divide-y divide-line">
          {reviewers.map((r) => (
            <li key={r.id}>
              <label className={cn("flex items-center gap-3 px-4 py-3 text-sm", !canEdit && "text-muted")}>
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={r.takesAds}
                  disabled={busy || !canEdit}
                  onChange={(e) => change(r.id, r.name, e.target.checked)}
                />
                <span className="flex-1 font-semibold">
                  {r.name}
                  {r.id === userId && <span className="font-normal text-muted"> (you)</span>}
                </span>
                <span className="text-muted tabular-nums">{r.waiting} waiting</span>
              </label>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <div className="border-b border-line px-4 py-3">
          <h2 className="font-bold">How long a review may take</h2>
          <p className="text-[0.8125rem] text-muted">
            {canEdit ? "New ads use these times." : "Only the compliance lead can change these."}
          </p>
        </div>
        <Saving when={busy}>
          <form
            className="space-y-4 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => saveReviewTimes(next),
                () => toast.success("Saved. New ads use these times."),
              );
            }}
          >
            {TIMES.map((t) => (
              <Field key={t.key} id={t.key} label={`${t.label} (${t.unit})`} hint={t.hint}>
                <Input
                  id={t.key}
                  inputMode="numeric"
                  required
                  readOnly={!canEdit}
                  value={draft[t.key]}
                  onChange={(e) => setDraft({ ...draft, [t.key]: e.target.value })}
                  className="w-28 tabular-nums read-only:border-line read-only:bg-subtle"
                />
              </Field>
            ))}
            {canEdit && (
              <Button type="submit" look={dirty ? "primary" : "secondary"} busy={busy} disabled={!dirty}>
                Save times
              </Button>
            )}
          </form>
        </Saving>
      </Card>
    </div>
  );
}
