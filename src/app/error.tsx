"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="py-20 text-center">
      <h1 className="text-2xl font-bold">This page didn&apos;t load</h1>
      <p className="mx-auto mt-2 max-w-md text-muted">
        Your work is safe. Try again, and if it keeps happening, refresh the page.
      </p>
      <Button look="primary" className="mt-5" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
