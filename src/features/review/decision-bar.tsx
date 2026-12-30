"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { useAction } from "@/components/use-action";
import type { ActionResult } from "@/lib/action-result";
import { approveWithEdits, decideAsset } from "./actions";

type Open = "approve" | "changes" | "edit" | "reject" | null;

export function DecisionBar({ assetId, rev, version, body, isFile, blockers, openOther, hasReplies, confirmedCount, feedback, defaultExpiry, minExpiry, maxExpiry, ownWork }: {
  assetId: string;
  rev: number;
  version: number;
  body: string;
  isFile: boolean;
  blockers: string[];
  /** Medium and low findings nobody has answered. They don't block approval. */
  openOther: number;
  hasReplies: boolean;
  confirmedCount: number;
  feedback: string;
  defaultExpiry: string;
  minExpiry: string;
  maxExpiry: string;
  ownWork: boolean;
}) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [open, setOpen] = useState<Open>(null);
  const [note, setNote] = useState("");
  const [copy, setCopy] = useState(body);
  const [expiresAt, setExpiresAt] = useState(defaultExpiry);

  const show = (next: Open) => {
    setNote(next === "changes" ? feedback : "");
    if (next === "edit") setCopy(body);
    setOpen(next);
  };
  const finish = (work: () => Promise<ActionResult<{ nextId: string | null }>>, done: string) =>
    run(work, ({ nextId }) => {
      setOpen(null);
      toast.success(nextId ? `${done} Here's the next asset.` : `${done} The queue is empty.`);
      router.push(nextId ? `/assets/${nextId}` : "/queue");
    });
  const close = (next: boolean) => !next && setOpen(null);
  const blocked = blockers.length > 0;
  const mainIsChanges = confirmedCount > 0;

  const expiryField = (
    <Field id="expires" label="Approval ends on" hint="It goes back to the queue on this date.">
      <Input id="expires" type="date" min={minExpiry} max={maxExpiry} value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} required />
    </Field>
  );

  return (
    <>
      <div className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-line bg-surface px-4 py-3 shadow-[0_-4px_16px_rgb(20_33_43/0.06)] sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64 text-sm" role="status">
            {blocked ? (
              <p><strong>Before you can approve:</strong> {blockers.join(" ")}{hasReplies && <> <a href="#comments" className="font-semibold text-accent underline">Go to comments</a></>}</p>
            ) : openOther ? (
              <p>Ready to decide. {openOther} smaller {openOther === 1 ? "finding is" : "findings are"} unanswered.</p>
            ) : (
              <p>Ready to decide on version {version}.</p>
            )}
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Button look="quiet" disabled={ownWork} onClick={() => show("reject")} className="text-high hover:bg-high-soft">Reject</Button>
            {!isFile && <Button disabled={ownWork} onClick={() => show("edit")}>Edit and approve</Button>}
            <Button look={mainIsChanges ? "primary" : "secondary"} disabled={ownWork} onClick={() => show("changes")}>Request changes</Button>
            <Button look={mainIsChanges ? "secondary" : "primary"} disabled={blocked} onClick={() => show("approve")} className={isFile ? "max-sm:col-span-2" : undefined}>Approve</Button>
          </div>
        </div>
      </div>

      <Dialog open={open === "approve"} onOpenChange={close} title={`Approve version ${version}`} description="This covers this exact copy only. Any change needs a new approval.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); finish(() => decideAsset({ type: "approve", assetId, rev, note, expiresAt }), "Approved."); }}>
          {expiryField}
          <Field id="note" label="Note (optional)"><Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button onClick={() => setOpen(null)}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Approve</Button></div>
        </form>
      </Dialog>

      <Dialog open={open === "changes"} onOpenChange={close} wide title="Request changes" description={confirmedCount ? "Drafted from the findings you confirmed. Edit it before you send it." : "Confirm findings first and this note writes itself, or type your own."}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); finish(() => decideAsset({ type: "request_changes", assetId, rev, note }), "Changes requested."); }}>
          <Field id="changes-note" label="Message to the submitter"><Textarea id="changes-note" rows={12} value={note} onChange={(e) => setNote(e.target.value)} required minLength={5} /></Field>
          <div className="flex justify-end gap-2"><Button onClick={() => setOpen(null)}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Send</Button></div>
        </form>
      </Dialog>

      <Dialog open={open === "reject"} onOpenChange={close} title="Reject this asset" description="Use this when no edit would make it acceptable. The submitter has to start over.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); finish(() => decideAsset({ type: "reject", assetId, rev, note }), "Rejected."); }}>
          <Field id="reject-note" label="Reason"><Textarea id="reject-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} required minLength={5} /></Field>
          <div className="flex justify-end gap-2"><Button onClick={() => setOpen(null)}>Cancel</Button><Button type="submit" look="danger" busy={busy}>Reject</Button></div>
        </form>
      </Dialog>

      <Dialog open={open === "edit"} onOpenChange={close} wide title="Edit and approve" description={`For small fixes. Your edit is saved as version ${version + 1}, checked again and approved. The submitter sees what you changed.`}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); finish(() => approveWithEdits({ assetId, rev, body: copy, note, expiresAt }), "Edited and approved."); }}>
          <Field id="edit-copy" label="Ad text"><Textarea id="edit-copy" rows={12} value={copy} onChange={(e) => setCopy(e.target.value)} className="font-copy" required /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            {expiryField}
            <Field id="edit-note" label="Note (optional)"><Input id="edit-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
          <div className="flex justify-end gap-2"><Button onClick={() => setOpen(null)}>Cancel</Button><Button type="submit" look="primary" busy={busy} disabled={copy.trim() === body.trim()}>Save and approve</Button></div>
        </form>
      </Dialog>
    </>
  );
}
