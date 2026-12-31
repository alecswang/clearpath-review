"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Card } from "@/components/ui/layout";
import { Saving } from "@/components/ui/saving";
import { useAction } from "@/components/use-action";
import { PRODUCT_LABEL, type Product, type RateSheetTerms } from "@/lib/types";
import { plural } from "@/lib/utils";
import { previewRates, saveRates } from "./actions";

const FIELDS: { key: keyof RateSheetTerms; label: string; unit: string }[] = [
  { key: "aprMin", label: "Lowest APR", unit: "%" },
  { key: "aprMax", label: "Highest APR", unit: "%" },
  { key: "introApr", label: "Intro APR", unit: "%" },
  { key: "introMonths", label: "Intro period", unit: "months" },
  { key: "annualFee", label: "Annual fee", unit: "$" },
  { key: "amountMin", label: "Smallest amount", unit: "$" },
  { key: "amountMax", label: "Largest amount", unit: "$" },
  { key: "termMinMonths", label: "Shortest term", unit: "months" },
  { key: "termMaxMonths", label: "Longest term", unit: "months" },
  { key: "originationFeeMin", label: "Lowest origination fee", unit: "%" },
  { key: "originationFeeMax", label: "Highest origination fee", unit: "%" },
];

const show = (value: number | undefined) => (value ?? 0).toLocaleString("en-US");

export function RateSheet({
  product,
  terms,
  version,
  changed,
  canEdit,
}: {
  product: Product;
  terms: RateSheetTerms;
  version: number;
  changed: string;
  canEdit: boolean;
}) {
  const { busy, run } = useAction();
  const fields = FIELDS.filter((f) => terms[f.key] !== undefined);
  const [draft, setDraft] = useState(
    () => Object.fromEntries(fields.map((f) => [f.key, show(terms[f.key])])) as Record<string, string>,
  );
  const [affected, setAffected] = useState<{ id: string; title: string; problem: string }[] | null>(null);

  const next = Object.fromEntries(
    fields.map((f) => [f.key, draft[f.key].trim() === "" ? NaN : Number(draft[f.key].replaceAll(",", ""))]),
  ) as unknown as RateSheetTerms;
  const dirty = fields.some((f) => next[f.key] !== terms[f.key]);
  const input = { product, terms: next, version };

  return (
    <Card className="p-5" data-tour={`rates-${product}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{PRODUCT_LABEL[product]}</h2>
        <p title={`Changed ${changed}`} className="text-[0.8125rem] text-muted">
          Version {version}
        </p>
      </div>
      <Saving when={busy}>
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => previewRates(input), setAffected);
          }}
        >
          <div className="grid grid-cols-2 items-end gap-x-4 gap-y-3">
            {fields.map((f) => (
              <label key={f.key} className="text-sm">
                <span className="mb-1 block font-semibold">
                  {f.label} <span className="font-normal text-muted">({f.unit})</span>
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  readOnly={!canEdit || busy}
                  value={draft[f.key]}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                  className="h-10 w-full rounded-md border border-line-strong bg-surface px-3 text-base tabular-nums read-only:border-line read-only:bg-subtle"
                />
              </label>
            ))}
          </div>
          {canEdit && (
            <div className="mt-4 flex items-center gap-2">
              <Button type="submit" look={dirty ? "primary" : "secondary"} busy={busy} disabled={!dirty}>
                Preview the change
              </Button>
              {dirty && (
                <Button
                  look="quiet"
                  onClick={() => setDraft(Object.fromEntries(fields.map((f) => [f.key, show(terms[f.key])])))}
                >
                  Undo
                </Button>
              )}
            </div>
          )}
        </form>
      </Saving>
      <Dialog
        busy={busy}
        open={affected !== null}
        onOpenChange={(open) => !open && setAffected(null)}
        wide
        title={
          affected?.length
            ? `${plural(affected.length, "approved ad")} will go back to the queue`
            : "No approved ads are affected"
        }
        description={
          affected?.length
            ? "Their copy won't match the new rates, so their approval ends when you save."
            : "Every approved ad still matches. New pre-checks will use the new rates."
        }
      >
        {affected && affected.length > 0 && (
          <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-md border border-line">
            {affected.map((a) => (
              <li key={a.id} className="px-3 py-2 text-sm">
                <p className="font-semibold">
                  {a.title} <span className="font-normal text-muted">{a.id}</span>
                </p>
                <p className="text-muted">{a.problem}</p>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setAffected(null)} data-tour="cancel-rates">
            Cancel
          </Button>
          <Button
            look="primary"
            busy={busy}
            onClick={() =>
              run(
                () => saveRates(input),
                ({ reopened }) => {
                  setAffected(null);
                  toast.success(reopened ? `Saved. ${plural(reopened, "ad")} went back to the queue.` : "Saved.");
                },
              )
            }
          >
            Save rates
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}
