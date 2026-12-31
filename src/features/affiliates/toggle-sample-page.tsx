"use client";

import { Button } from "@/components/ui/button";
import { useAction } from "@/components/use-action";
import { toggleSamplePage } from "./actions";

export function ToggleSamplePage({ slug, changed }: { slug: string; changed: boolean }) {
  const { busy, run } = useAction();
  return (
    <Button size="small" busy={busy} onClick={() => run(() => toggleSamplePage(slug))}>
      {changed ? "Put the approved ad back" : "Change the ad"}
    </Button>
  );
}
