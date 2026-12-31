"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";

/** Runs a server action, shows its error if it fails, and says when it's busy. */
export function useAction() {
  const [busy, start] = useTransition();
  const run = <T,>(work: () => Promise<ActionResult<T>>, onDone?: (data: T) => void, onFail?: () => void) =>
    start(async () => {
      try {
        const result = await work();
        if (result.ok) return onDone?.(result.data);
        toast.error(result.error, { duration: 9000 });
      } catch (error) {
        // An action that moves to another page arrives here as an error that Next.js needs to handle.
        unstable_rethrow(error);
        // A page opened before a new release can't call the new server. Reloading is left to the visitor, so they don't lose what they typed.
        if (unstable_isUnrecognizedActionError(error)) {
          toast.error("The app was updated since you opened this page. Reload to continue.", { duration: Infinity, action: { label: "Reload", onClick: () => window.location.reload() } });
        } else {
          toast.error("Couldn't reach the server. Check your connection and try again.");
        }
      }
      onFail?.();
    });
  return { busy, run };
}
