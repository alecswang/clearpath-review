"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/layout";
import { addWording } from "./add-wording";
import { useUndo } from "./use-undo";

/** Sentences compliance already approved, ready to add to a new ad. */
export function ApprovedWording({
  disclosures,
  copy,
  onCopy,
}: {
  disclosures: { id: string; title: string; useWhen: string; body: string }[];
  copy: string;
  onCopy: (copy: string) => void;
}) {
  const offerUndo = useUndo(copy);
  const insert = (wording: { id: string; body: string }) => {
    const next = addWording(copy, wording);
    if (!next.changed) return void toast.info(next.did);
    onCopy(next.copy);
    offerUndo(next.did, next.copy, () => onCopy(copy));
  };
  if (disclosures.length === 0) return null;
  return (
    <Card>
      <details>
        <summary className="px-4 py-3 font-bold">Approved wording</summary>
        <ul className="divide-y divide-line border-t border-line">
          {disclosures.map((d) => (
            <li key={d.id} className="px-4 py-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{d.title}</p>
                  <p className="text-[0.8125rem] text-muted">{d.useWhen}</p>
                </div>
                <Button size="small" onClick={() => insert(d)}>
                  Add to copy
                </Button>
              </div>
              <p className="mt-1.5 font-copy">{d.body}</p>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}
