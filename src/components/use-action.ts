"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow, useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";

function isMove(error: unknown): boolean {
  try {
    unstable_rethrow(error);
    return false;
  } catch {
    return true;
  }
}

/** Runs a server action, shows its error if it fails, and says when it's busy. */
export function useAction() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const run = useCallback(
    <T>(
      work: () => Promise<ActionResult<T>>,
      onDone?: (data: T) => void,
      onFail?: () => void,
      options?: {
        /** Leaves the page alone when it's out of date, so typed text stays on screen. */ keepPage?:
          boolean | "if closed";
      },
    ) =>
      start(async () => {
        try {
          const result = await work();
          if (result.ok) return onDone?.(result.data);
          const keep =
            result.stale && (options?.keepPage === true || (options?.keepPage === "if closed" && result.closed));
          toast.error(
            result.error,
            keep
              ? { duration: 30_000, action: { label: "Show the latest", onClick: () => router.refresh() } }
              : { duration: 9000 },
          );
          if (result.stale && !keep) router.refresh();
        } catch (error) {
          // Next.js reports an action that moved to another page as an error. By now the move is already under way, so the action worked.
          if (isMove(error)) return onDone?.(undefined as T);
          // A page opened before a new release can't call the new server. Reloading is left to the visitor, so they don't lose what they typed.
          if (unstable_isUnrecognizedActionError(error)) {
            toast.error("The app was updated since you opened this page. Reload to continue.", {
              duration: Infinity,
              action: { label: "Reload", onClick: () => window.location.reload() },
            });
          } else {
            toast.error("Couldn't reach the server. Check your connection and try again.");
          }
        }
        onFail?.();
      }),
    [start, router],
  );
  return { busy, run };
}
