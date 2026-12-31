"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { useAction } from "@/components/use-action";
import type { ActionResult } from "@/lib/action-result";
import { DURATION_LABEL, type Duration } from "@/lib/types";
import { queuePlace } from "@/features/queue/queue-place";
import { approveWithEdits, decideAsset } from "./actions";

type Open = "approve" | "changes" | "edit" | "reject" | null;

export function DecisionBar({
  assetId,
  rev,
  version,
  body,
  isFile,
  blockers,
  openOther,
  hasReplies,
  confirmed,
  toFix,
  feedback,
  defaultExpiry,
  minExpiry,
  maxExpiry,
  duration: startingDuration,
  ownWork,
}: {
  assetId: string;
  rev: number;
  version: number;
  body: string;
  isFile: boolean;
  blockers: string[];
  /** Medium and low findings nobody has answered. They don't block approval. */
  openOther: number;
  hasReplies: boolean;
  /** The confirmed findings on this person's screen. The message is written from them. */
  confirmed: string[];
  toFix: { id: string; title: string; explanation: string; suggestion: string | null }[];
  feedback: string;
  defaultExpiry: string;
  minExpiry: string;
  maxExpiry: string;
  duration: Duration;
  ownWork: boolean;
}) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [open, setOpen] = useState<Open>(null);
  // Each dialog keeps what was typed, so closing one by accident loses nothing.
  const [notes, setNotes] = useState<{ approve: string; changes: string | null; edit: string; reject: string }>({
    approve: "",
    changes: null,
    edit: "",
    reject: "",
  });
  // Until someone edits the message, it follows the confirmed findings.
  const note = open ? (notes[open] ?? feedback) : "";
  const setNote = (value: string) => open && setNotes({ ...notes, [open]: value });
  const [copy, setCopy] = useState(body);
  const [duration, setDuration] = useState(startingDuration);
  const [expiresAt, setExpiresAt] = useState(defaultExpiry);
  const use = duration === "once" ? { duration } : { duration, expiresAt };

  const finish = (work: () => Promise<ActionResult<{ nextId: string | null }>>, done: string) =>
    run(
      work,
      ({ nextId }) => {
        setOpen(null);
        toast.success(nextId ? `${done} Here's the next ad.` : `${done} Nothing else is waiting for you.`);
        router.push(nextId ? `/assets/${nextId}` : "/queue");
      },
      undefined,
      { keepPage: "if closed" },
    );
  const close = (next: boolean) => !next && setOpen(null);
  const blocked = blockers.length > 0;
  const mainIsChanges = confirmed.length > 0;

  const useFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="duration" label="How long it runs">
        <Select id="duration" value={duration} onChange={(e) => setDuration(e.target.value as Duration)}>
          {Object.entries(DURATION_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      {duration === "ongoing" && (
        <Field id="expires" label="OK to use until">
          <Input
            id="expires"
            type="date"
            min={minExpiry}
            max={maxExpiry}
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            required
          />
        </Field>
      )}
    </div>
  );

  return (
    <>
      <div className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-line bg-surface px-4 py-3 shadow-[0_-4px_16px_rgb(20_33_43/0.06)] sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64 text-sm" role="status">
            {blocked ? (
              <p>
                <strong>Before you can approve:</strong> {blockers.join(" ")}
                {hasReplies && (
                  <>
                    {" "}
                    <a href="#comments" className="font-semibold text-accent underline">
                      Go to comments
                    </a>
                  </>
                )}
              </p>
            ) : (
              openOther > 0 && (
                <p>
                  {openOther} smaller {openOther === 1 ? "finding is" : "findings are"} unanswered.
                </p>
              )
            )}
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Button
              look="quiet"
              disabled={ownWork}
              onClick={() => setOpen("reject")}
              className="text-high hover:bg-high-soft"
            >
              Reject
            </Button>
            {!isFile && (
              <Button disabled={ownWork} onClick={() => setOpen("edit")}>
                Edit and approve
              </Button>
            )}
            <Button
              look={mainIsChanges ? "primary" : "secondary"}
              disabled={ownWork}
              onClick={() => setOpen("changes")}
              data-tour="request-changes"
            >
              Request changes
            </Button>
            <Button
              look={mainIsChanges ? "secondary" : "primary"}
              disabled={blocked}
              onClick={() => setOpen("approve")}
              className={isFile ? "max-sm:col-span-2" : undefined}
            >
              Approve
            </Button>
          </div>
        </div>
      </div>

      <Dialog
        busy={busy}
        open={open === "approve"}
        onOpenChange={close}
        title={`Approve version ${version}`}
        description="This covers this exact copy only. Any change needs a new approval."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            finish(
              () => decideAsset({ type: "approve", assetId, rev, note, use }, queuePlace.after(assetId)),
              "Approved.",
            );
          }}
        >
          {useFields}
          <Field id="note" label="Note (optional)">
            <Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(null)}>Cancel</Button>
            <Button type="submit" look="primary" busy={busy}>
              Approve
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog busy={busy} open={open === "changes"} onOpenChange={close} wide title="Request changes">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            finish(
              () => decideAsset({ type: "request_changes", assetId, rev, note, confirmed }, queuePlace.after(assetId)),
              "Changes requested.",
            );
          }}
        >
          <Field id="changes-note" label="Message to the submitter">
            <Textarea
              id="changes-note"
              rows={12}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required
              minLength={5}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(null)}>Cancel</Button>
            <Button type="submit" look="primary" busy={busy} data-tour="send">
              Send
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        busy={busy}
        open={open === "reject"}
        onOpenChange={close}
        title="Reject this ad"
        description="The submitter has to start over."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            finish(() => decideAsset({ type: "reject", assetId, rev, note }, queuePlace.after(assetId)), "Rejected.");
          }}
        >
          <Field id="reject-note" label="Reason">
            <Textarea
              id="reject-note"
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required
              minLength={5}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(null)}>Cancel</Button>
            <Button type="submit" look="danger" busy={busy}>
              Reject
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        busy={busy}
        open={open === "edit"}
        onOpenChange={close}
        wide
        title="Edit and approve"
        description={`Your edit becomes version ${version + 1}, and the code checks run on it before it's approved.`}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            finish(
              () => approveWithEdits({ assetId, rev, body: copy, note, use }, queuePlace.after(assetId)),
              "Edited and approved.",
            );
          }}
        >
          <Field id="edit-copy" label="Ad text">
            <Textarea
              id="edit-copy"
              rows={12}
              value={copy}
              onChange={(e) => setCopy(e.target.value)}
              className="font-copy"
              required
            />
          </Field>
          {toFix.length > 0 && (
            <details className="rounded-md border border-line px-4 py-2.5 text-sm">
              <summary className="font-semibold">
                Findings to fix <span className="font-normal text-muted">{toFix.length}</span>
              </summary>
              <ul className="mt-2 space-y-3">
                {toFix.map((f) => (
                  <li key={f.id}>
                    <p>
                      <strong>{f.title}.</strong> {f.explanation}
                    </p>
                    {f.suggestion && <p className="mt-1 border-l-2 border-accent pl-3">{f.suggestion}</p>}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {useFields}
          <Field id="edit-note" label="Note (optional)">
            <Input id="edit-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(null)}>Cancel</Button>
            <Button type="submit" look="primary" busy={busy} disabled={copy.trim() === body.trim()}>
              Save and approve
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
