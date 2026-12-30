"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";

/** Runs a server action, shows its error if it fails, and says when it's busy. */
export function useAction() {
  const [busy, start] = useTransition();
  const run = <T,>(work: () => Promise<ActionResult<T>>, onDone?: (data: T) => void) =>
    start(async () => {
      try {
        const result = await work();
        if (!result.ok) toast.error(result.error, { duration: 9000 });
        else onDone?.(result.data);
      } catch {
        toast.error("Couldn't reach the server. Check your connection and try again.");
      }
    });
  return { busy, run };
}
