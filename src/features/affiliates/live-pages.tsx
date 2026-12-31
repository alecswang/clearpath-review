"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, SeverityBadge, type Tone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Saving } from "@/components/ui/saving";
import { useAction } from "@/components/use-action";
import type { AssetStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addPlacement, closeIssue, removePlacement, scanEverything, scanOne } from "./actions";
import type { Line } from "./compare-page";
import type { IssueView } from "./queries";

export interface PageView {
  id: string;
  url: string;
  status: "never" | "match" | "accepted" | "changed" | "unreachable";
  scanned: string | null;
  asset?: { id: string; title: string };
  issue: IssueView | null;
}

const STATUS: Record<PageView["status"], { label: string; tone: Tone }> = {
  never: { label: "Not checked yet", tone: "low" },
  match: { label: "Matches the approval", tone: "good" },
  accepted: { label: "Accepted by a reviewer", tone: "low" },
  changed: { label: "Changed", tone: "high" },
  unreachable: { label: "Couldn't open", tone: "medium" },
};
const RESULT = {
  match: "The page matches the approved copy.",
  accepted: "Nothing new. A reviewer already accepted how this page differs.",
  changed: "The page changed. See the issue.",
  unreachable: "Couldn't open the page.",
};

export function LivePage({ page, canAct, adStatus }: { page: PageView; canAct: boolean; adStatus: AssetStatus }) {
  const approved = adStatus === "approved";
  const over = adStatus === "rejected" || adStatus === "withdrawn";
  const { busy, run } = useAction();
  const [closing, setClosing] = useState<"not_a_problem" | "back_to_queue" | null>(null);
  const [reasons, setReasons] = useState({ not_a_problem: "", back_to_queue: "" });
  const reason = closing ? reasons[closing] : "";
  // Someone else can close the issue while this window is open.
  if (closing && !page.issue) setClosing(null);
  const [removing, setRemoving] = useState(false);
  // Without an approval there's nothing for the page to match. After a rate change, for one, the words are still the same.
  const { label, tone } = approved
    ? STATUS[page.status]
    : page.status === "match"
      ? { label: "No problem found", tone: "good" as const }
      : page.status === "changed" && !page.issue?.wording
        ? { label: "Not approved now", tone: "high" as const }
        : STATUS[page.status];
  return (
    <div
      id={`page-${page.id}`}
      data-tour={page.issue ? "page-with-issue" : "page"}
      className="scroll-mt-32 py-4 first:pt-0 last:pb-0 md:scroll-mt-20"
    >
      <div data-tour="page-top">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {page.asset && (
              <a href={`/assets/${page.asset.id}`} className="font-semibold hover:text-accent hover:underline">
                {page.asset.title}
              </a>
            )}
            <p className="text-sm">
              <a
                href={page.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-full items-center gap-1 text-accent hover:underline"
              >
                <span className="truncate">{page.url}</span>
                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              </a>
            </p>
          </div>
          {canAct && (
            <Button
              size="small"
              className="shrink-0"
              busy={busy}
              onClick={() =>
                run(
                  () => scanOne(page.id),
                  ({ result }) =>
                    toast[result === "match" || result === "accepted" ? "success" : "warning"](RESULT[result]),
                )
              }
            >
              Check now
            </Button>
          )}
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted">
          <Badge tone={tone}>{label}</Badge>
          {page.scanned && `Checked ${page.scanned}`}
          {canAct && (
            <button
              type="button"
              disabled={busy}
              className="font-semibold text-accent hover:underline disabled:opacity-50"
              onClick={() => setRemoving(true)}
            >
              Stop watching
            </button>
          )}
        </p>
      </div>
      {page.issue && (
        <div className="mt-3 rounded-md border border-high/25 bg-high-soft/50 p-3 text-sm">
          <p className="font-semibold">{page.issue.summary}</p>
          {page.issue.violations.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {page.issue.violations.map((v, i) => (
                <li key={i} className="flex items-start gap-2">
                  <SeverityBadge severity={v.severity} />
                  <span>{v.explanation}</span>
                </li>
              ))}
            </ul>
          )}
          {page.issue.wording && (
            <div className="@container mt-3">
              <div className="grid gap-3 @lg:grid-cols-2">
                <Wording title="Approved wording" lines={page.issue.wording.approved} mark="bg-medium-soft" />
                <Wording title="On the page now" lines={page.issue.wording.page} mark="bg-high-soft text-high" />
              </div>
            </div>
          )}
          {!canAct && (
            <p className="mt-2">
              {page.status === "unreachable"
                ? "Bring the page back, or ask the reviewer to stop watching it."
                : approved
                  ? "Put the approved copy back."
                  : over
                    ? "Take the ad down."
                    : "Take the ad down until it's approved again."}
            </p>
          )}
          {canAct && !approved && (
            <p className="mt-2">
              This ad isn&apos;t approved now, so the issue stays open until the page is fixed or taken down.
            </p>
          )}
          {canAct && approved && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="small" disabled={busy} onClick={() => setClosing("back_to_queue")}>
                Send ad back to queue
              </Button>
              <Button size="small" look="quiet" disabled={busy} onClick={() => setClosing("not_a_problem")}>
                Not a problem
              </Button>
            </div>
          )}
        </div>
      )}
      <Dialog
        busy={busy}
        open={removing}
        onOpenChange={setRemoving}
        title="Stop watching this page?"
        description={`Daily checks will skip it, and any open issue on it closes. ${approved ? "You can add it again later." : "You can only add it again if this ad is approved."}`}
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setRemoving(false)}>Cancel</Button>
          <Button
            look="danger"
            busy={busy}
            onClick={() =>
              run(
                () => removePlacement(page.id),
                () => {
                  setRemoving(false);
                  toast.success("Stopped watching the page.");
                },
              )
            }
          >
            Stop watching
          </Button>
        </div>
      </Dialog>
      <Dialog
        busy={busy}
        open={closing !== null}
        onOpenChange={(o) => !o && setClosing(null)}
        title={closing === "back_to_queue" ? "Send the ad back to the queue" : "Close this issue"}
        description={
          closing === "back_to_queue"
            ? "Its approval ends now, and someone reviews it again. This issue stays open until the page is fixed."
            : "The approval stays. If the page changes again, the next check opens a new issue."
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => closeIssue(page.issue!.id, page.issue!.key, closing!, reason),
              () => {
                setClosing(null);
                setReasons({ not_a_problem: "", back_to_queue: "" });
                toast.success(closing === "back_to_queue" ? "The ad is back in the queue." : "Issue closed.");
              },
            );
          }}
        >
          <Field id="close-reason" label="Reason">
            <Textarea
              id="close-reason"
              rows={3}
              value={reason}
              onChange={(e) => closing && setReasons({ ...reasons, [closing]: e.target.value })}
              required
              minLength={5}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setClosing(null)}>Cancel</Button>
            <Button type="submit" look="primary" busy={busy}>
              {closing === "back_to_queue" ? "Send back" : "Close issue"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function Wording({ title, lines, mark }: { title: string; lines: Line[]; mark: string }) {
  return (
    <section aria-label={title} className="min-w-0 rounded-md border border-line bg-surface p-3">
      <h3 className="text-[0.8125rem] font-semibold text-muted">{title}</h3>
      {lines.length === 0 ? (
        <p className="mt-2 text-muted">None of the ad is on the page.</p>
      ) : (
        <div className="mt-2 space-y-1.5 font-copy break-words">
          {lines.map((line, i) => (
            <p key={i}>
              {line.differs ? (
                <mark className={cn("rounded-sm px-0.5 text-inherit", mark)}>{line.text}</mark>
              ) : (
                line.text
              )}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

export function WatchPage({ assets }: { assets: { id: string; title: string }[] }) {
  const { busy, run } = useAction();
  const [assetId, setAssetId] = useState(assets.length === 1 ? assets[0].id : "");
  const [url, setUrl] = useState("");
  if (assets.length === 0) return null;
  return (
    <Saving when={busy}>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => addPlacement(assetId, url),
            ({ result }) => {
              setUrl("");
              toast[result === "match" || result === "accepted" ? "success" : "warning"](RESULT[result]);
            },
          );
        }}
      >
        {assets.length > 1 && (
          <Select
            aria-label="Approved ad"
            value={assetId}
            onChange={(e) => setAssetId(e.target.value)}
            className="w-auto max-w-full"
            required
          >
            <option value="" disabled>
              Choose the ad
            </option>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </Select>
        )}
        <Input
          inputMode="url"
          aria-label="Live page address"
          placeholder="https:// address of the live page"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className="min-w-52 flex-1"
          required
        />
        <Button type="submit" busy={busy}>
          Watch page
        </Button>
      </form>
    </Saving>
  );
}

export function ScanAll() {
  const { busy, run } = useAction();
  return (
    <Button
      look="primary"
      busy={busy}
      onClick={() =>
        run(scanEverything, ({ match, accepted, changed, unreachable }) =>
          toast[changed || unreachable ? "warning" : "success"](
            `${match} match, ${accepted ? `${accepted} already accepted, ` : ""}${changed} changed${unreachable ? `, ${unreachable} couldn't be opened` : ""}.`,
          ),
        )
      }
    >
      Check all pages
    </Button>
  );
}
