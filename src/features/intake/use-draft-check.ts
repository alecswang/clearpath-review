"use client";

import { useState } from "react";
import { useAction } from "@/components/use-action";
import { checkDraft, type DraftCheck } from "./actions";
import type { DraftToCheck } from "./validation";

/** Only what the check reads, so changing the name or date doesn't make a result out of date. */
const relevant = ({ product, channel, audience, body, sourceUrl, uploadId }: DraftToCheck): DraftToCheck => ({
  product,
  channel,
  audience,
  body,
  sourceUrl,
  uploadId,
});
const keyOf = (draft: DraftToCheck) => JSON.stringify(relevant(draft));

/** Runs the pre-check on a draft and remembers which draft the result belongs to. */
export function useDraftCheck() {
  const { busy, run } = useAction();
  const [checked, setChecked] = useState<{ key: string; result: DraftCheck } | null>(null);
  return {
    busy,
    result: checked?.result ?? null,
    isStale: (draft: DraftToCheck) => checked !== null && checked.key !== keyOf(draft),
    check: (draft: DraftToCheck) =>
      run(
        () => checkDraft(relevant(draft)),
        (result) => setChecked({ key: keyOf(draft), result }),
      ),
  };
}
