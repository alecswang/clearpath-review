"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card } from "@/components/ui/layout";
import { Saving } from "@/components/ui/saving";
import { useAction } from "@/components/use-action";
import { submitNextVersion } from "./actions";
import { CopySource, type CopyValue } from "./copy-source";
import { PrecheckPanel } from "./precheck-panel";
import { useDraftCheck } from "./use-draft-check";
import { useSavedDraft } from "./use-saved-draft";
import { isRush } from "@/features/review/due-date";
import { plural } from "@/lib/utils";
import { RUSH_REASON_NEEDED, type NewAssetInput } from "./validation";

export function NextVersionForm({
  assetId,
  rev,
  nextNumber,
  minDate,
  reviewDays,
  details,
  copy: initial,
  feedback,
}: {
  assetId: string;
  rev: number;
  nextNumber: number;
  minDate: string;
  reviewDays: number;
  details: Pick<NewAssetInput, "title" | "product" | "channel" | "audience" | "launchDate" | "duration">;
  copy: CopyValue;
  /** What the reviewer asked for. */
  feedback: ReactNode;
}) {
  const sending = useAction();
  const draftCheck = useDraftCheck();
  const [reading, setReading] = useState(false);
  const [launchDate, setLaunchDate] = useState(details.launchDate);
  const [rushReason, setRushReason] = useState("");
  const [copy, setCopy] = useState(initial);
  const [changeNote, setChangeNote] = useState("");
  const [formKey, setFormKey] = useState(0);
  const saved = useSavedDraft({
    name: `${assetId}-${nextNumber}`,
    draft: { copy, changeNote, launchDate, rushReason },
    worthSaving:
      copy.body !== initial.body ||
      copy.uploadId !== initial.uploadId ||
      launchDate !== details.launchDate ||
      Boolean(changeNote.trim()),
    restore: (old) => {
      setCopy(old.copy);
      setChangeNote(old.changeNote);
      setLaunchDate(old.launchDate);
      setRushReason(old.rushReason ?? "");
      setFormKey((k) => k + 1);
    },
    clear: () => {
      setCopy(initial);
      setChangeNote("");
      setLaunchDate(details.launchDate);
      setRushReason("");
      setFormKey((k) => k + 1);
    },
  });
  const draft: NewAssetInput = {
    ...details,
    rushReason: null,
    body: copy.body,
    sourceUrl: copy.sourceUrl,
    uploadId: copy.uploadId,
  };
  const unchanged =
    copy.body.trim() === initial.body.trim() && copy.uploadId === initial.uploadId && launchDate === details.launchDate;
  const rush = launchDate !== details.launchDate && launchDate >= minDate && isRush(launchDate, reviewDays);
  const needsReason = rush && !rushReason.trim();
  return (
    <Saving when={sending.busy}>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        {/* On a phone the feedback comes first, then the form. */}
        <div className="min-w-0 lg:col-start-2">{feedback}</div>
        <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">
          <Card className="p-5 sm:p-6">
            <h2 className="mb-4 text-lg font-bold">Send version {nextNumber}</h2>
            <CopySource key={formKey} onBusy={setReading} value={copy} onChange={setCopy} />
            <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
              <Field id="change-note" label="What did you change? (optional)">
                <Input
                  id="change-note"
                  value={changeNote}
                  maxLength={1000}
                  onChange={(e) => setChangeNote(e.target.value)}
                />
              </Field>
              <Field id="version-launch" label="Launch date">
                <Input
                  id="version-launch"
                  type="date"
                  min={minDate}
                  value={launchDate}
                  onChange={(e) => setLaunchDate(e.target.value)}
                />
              </Field>
              {rush && (
                <Field
                  id="version-rush"
                  label="Why can't it wait?"
                  className="sm:col-span-2"
                  hint={`A review usually takes ${plural(reviewDays, "business day")}.`}
                >
                  <Input
                    id="version-rush"
                    value={rushReason}
                    maxLength={300}
                    onChange={(e) => setRushReason(e.target.value)}
                  />
                </Field>
              )}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button
                look={draftCheck.result ? "secondary" : "primary"}
                busy={draftCheck.busy}
                disabled={!copy.body.trim() || reading}
                onClick={() => draftCheck.check(draft)}
              >
                {draftCheck.result ? "Check again" : "Check it now"}
              </Button>
              <Button
                look={draftCheck.result ? "primary" : "secondary"}
                busy={sending.busy}
                disabled={unchanged || !launchDate || needsReason || draftCheck.busy || reading}
                onClick={() =>
                  sending.run(
                    () =>
                      submitNextVersion({
                        assetId,
                        rev,
                        changeNote,
                        launchDate,
                        rushReason: rush ? rushReason : null,
                        body: copy.body,
                        sourceUrl: copy.sourceUrl,
                        uploadId: copy.uploadId,
                      }),
                    () => {
                      saved.forget();
                      toast.success(`Version ${nextNumber} sent.`);
                    },
                    undefined,
                    { keepPage: true },
                  )
                }
              >
                Send version {nextNumber}
              </Button>
              {!launchDate && <p className="text-sm text-muted">Choose a launch date.</p>}
              {needsReason && <p className="text-sm text-muted">{RUSH_REASON_NEEDED}</p>}
              {unchanged && launchDate && <p className="text-sm text-muted">Edit the ad to send a new version.</p>}
            </div>
          </Card>
          {(draftCheck.busy || draftCheck.result) && (
            <PrecheckPanel result={draftCheck.result} stale={draftCheck.isStale(draft)} busy={draftCheck.busy} />
          )}
        </div>
      </div>
    </Saving>
  );
}
