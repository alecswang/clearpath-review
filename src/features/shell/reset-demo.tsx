"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useAction } from "@/components/use-action";
import { resetDemo } from "./actions";

export function ResetDemo() {
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-8 flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5 text-sm text-muted">
      <Button size="small" onClick={() => setOpen(true)}>
        Reset sample data
      </Button>
      <Dialog
        busy={busy}
        open={open}
        onOpenChange={setOpen}
        title="Reset the sample data?"
        description="This deletes everything visitors have submitted or decided, for everyone. You can't undo it."
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            look="danger"
            busy={busy}
            onClick={() =>
              run(resetDemo, () => {
                setOpen(false);
                toast.success("The sample data is back to the start.");
              })
            }
          >
            Reset for everyone
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
