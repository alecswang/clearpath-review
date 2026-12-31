"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { progress } from "@/features/tour/progress";

/** Keeps unsent work in this browser tab, so leaving the page or reloading doesn't lose it. */
export function useSavedDraft<T>({
  name,
  draft,
  worthSaving,
  restore,
  clear,
}: {
  name: string;
  draft: T;
  worthSaving: boolean;
  restore: (draft: T) => void;
  clear: () => void;
}) {
  const key = `clearpath-draft-${name}`;
  const ready = useRef(false);
  const latest = useRef({ restore, clear });
  useEffect(() => {
    latest.current = { restore, clear };
  });

  useEffect(() => {
    ready.current = true;
    // The guided tour always starts from an empty form.
    if (progress.read()) return;
    try {
      const saved = sessionStorage.getItem(key);
      if (!saved) return;
      latest.current.restore(JSON.parse(saved) as T);
      toast("Your unsent draft is back.", {
        id: key,
        action: { label: "Start over", onClick: () => latest.current.clear() },
      });
    } catch {
      // Storage can be blocked. The form then starts empty.
    }
  }, [key]);

  // Starting the tour on a half-filled form puts it aside. It comes back after the tour.
  useEffect(() => {
    let running = progress.read() !== null;
    return progress.subscribe(() => {
      const now = progress.read() !== null;
      if (now && !running) latest.current.clear();
      running = now;
    });
  }, []);

  const text = worthSaving ? JSON.stringify(draft) : null;
  const first = useRef(true);
  useEffect(() => {
    // The first pass still has the empty form, before the saved draft is put back.
    if (first.current) {
      first.current = false;
      return;
    }
    if (progress.read()) return;
    try {
      if (text) sessionStorage.setItem(key, text);
      else sessionStorage.removeItem(key);
    } catch {
      // Nothing to do. The draft just isn't kept.
    }
  }, [key, text]);

  return { forget: () => sessionStorage.removeItem(key) };
}
