"use client";

import { Copy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/field";
import { useAction } from "@/components/use-action";
import { queuePlace } from "@/features/queue/queue-place";
import { assignAsset, sendBackToQueue, withdrawAsset } from "./actions";

/** Shows how many assets each reviewer has waiting, so work can go to whoever has room. */
export function ReviewerPicker({
  assetId,
  reviewerId,
  reviewers,
  userId,
}: {
  assetId: string;
  reviewerId: string | null;
  reviewers: { id: string; name: string; waiting: number; takesAds: boolean }[];
  userId: string;
}) {
  const { busy, run } = useAction();
  return (
    <Select
      aria-label="Reviewer"
      value={reviewerId ?? ""}
      disabled={busy}
      onChange={(e) => {
        const next = e.target.value || null;
        run(
          () => assignAsset(assetId, next),
          () => toast.success(next ? "Reviewer changed." : "Reviewer removed."),
        );
      }}
      className="mt-1 h-8 w-auto text-sm sm:text-sm"
    >
      <option value="">Unassigned</option>
      {reviewers.map((r) => (
        <option key={r.id} value={r.id}>
          {r.id === userId ? "You" : r.name} ({r.takesAds ? `${r.waiting} waiting` : "not taking new ads"})
        </option>
      ))}
    </Select>
  );
}

export function Withdraw({ assetId, rev }: { assetId: string; rev: number }) {
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="quiet" className="max-sm:-ml-4" onClick={() => setOpen(true)}>
        Withdraw
      </Button>
      <Dialog
        busy={busy}
        open={open}
        onOpenChange={setOpen}
        title="Withdraw this ad?"
        description="It won't be reviewed. You can't undo this, but you can submit it again as a new ad."
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setOpen(false)}>Keep it</Button>
          <Button
            look="danger"
            busy={busy}
            onClick={() =>
              run(
                () => withdrawAsset(assetId, rev),
                () => {
                  setOpen(false);
                  toast.success("Withdrawn.");
                },
              )
            }
          >
            Withdraw
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export function CopyText({ text }: { text: string }) {
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast.success("Copied."),
      () => toast.error("Your browser blocked copying. Select the text instead."),
    );
  return (
    <Button onClick={copy}>
      <Copy className="size-4" aria-hidden /> Copy approved text
    </Button>
  );
}

/** Goes back to the queue with the filters the reviewer had on. */
export function BackToQueue({ className, children }: { className: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <Link
      href="/queue"
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        router.push(queuePlace.href());
      }}
    >
      {children}
    </Link>
  );
}

export function SendBack({ assetId }: { assetId: string }) {
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <>
      <Button onClick={() => setOpen(true)}>Send back to the queue</Button>
      <Dialog
        busy={busy}
        open={open}
        onOpenChange={setOpen}
        title="Send back to the queue"
        description="The approval ends now, and the submitter is told why."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => sendBackToQueue(assetId, reason),
              () => {
                setOpen(false);
                toast.success("Back in the queue.");
              },
            );
          }}
        >
          <Field id="back-reason" label="Reason">
            <Textarea
              id="back-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              minLength={5}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" look="primary" busy={busy}>
              Send back
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
