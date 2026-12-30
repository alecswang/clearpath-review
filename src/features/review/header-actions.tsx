"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { useAction } from "@/components/use-action";
import { claimAsset, sendBackToQueue } from "./actions";

export function ClaimButton({ assetId, reviewerName, mine }: { assetId: string; reviewerName: string | null; mine: boolean }) {
  const { busy, run } = useAction();
  if (reviewerName && !mine) return <span>{reviewerName}</span>;
  return mine ? (
    <span>You <Button size="small" look="quiet" busy={busy} onClick={() => run(() => claimAsset(assetId, false))}>Unassign me</Button></span>
  ) : (
    <Button size="small" busy={busy} onClick={() => run(() => claimAsset(assetId, true))}>Assign to me</Button>
  );
}

export function SendBack({ assetId }: { assetId: string }) {
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <>
      <Button onClick={() => setOpen(true)}>Send back to the queue</Button>
      <Dialog open={open} onOpenChange={setOpen} title="Send back to the queue" description="The approval ends now, and the submitter is told why.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => sendBackToQueue(assetId, reason), () => { setOpen(false); toast.success("Back in the queue."); }); }}>
          <Field id="back-reason" label="Reason"><Textarea id="back-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={5} /></Field>
          <div className="flex justify-end gap-2"><Button onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Send back</Button></div>
        </form>
      </Dialog>
    </>
  );
}
