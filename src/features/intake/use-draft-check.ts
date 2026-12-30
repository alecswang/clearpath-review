"use client";

import { useState } from "react";
import { useAction } from "@/components/use-action";
import { checkDraft, type DraftCheck } from "./actions";
import type { NewAssetInput } from "./validation";

/** Runs the pre-check on a draft and remembers which draft the result belongs to. */
export function useDraftCheck() {
  const { busy, run } = useAction();
  const [checked, setChecked] = useState<{ key: string; result: DraftCheck } | null>(null);
  return {
    busy,
    result: checked?.result ?? null,
    isStale: (draft: NewAssetInput) => checked !== null && checked.key !== JSON.stringify(draft),
    check: (draft: NewAssetInput) => run(() => checkDraft(draft), (result) => setChecked({ key: JSON.stringify(draft), result })),
  };
}
