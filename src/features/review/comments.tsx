"use client";

import { Lock } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { Card } from "@/components/ui/layout";
import { Saving } from "@/components/ui/saving";
import { useAction } from "@/components/use-action";
import { cn, plural } from "@/lib/utils";
import { addComment, markRepliesRead } from "./actions";

/** How many comments stay open inside another card. */
const RECENT = 3;

interface CommentView {
  id: string;
  author: string;
  body: string;
  internal: boolean;
  needsReview: boolean;
  age: string;
}

export function Comments({
  assetId,
  comments,
  reviewing,
  inside = false,
}: {
  assetId: string;
  comments: CommentView[];
  reviewing: boolean;
  /** Part of another card, so it doesn't draw its own. Older comments fold away there. */
  inside?: boolean;
}) {
  const { busy, run } = useAction();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const unread = reviewing ? comments.filter((c) => c.needsReview).map((c) => c.id) : [];
  const older = inside ? comments.slice(0, -RECENT) : [];
  const Box = inside ? "div" : Card;
  return (
    <Box id="comments" className={cn("scroll-mt-20", inside && "border-t border-line")}>
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="font-bold">Comments</h2>
        {unread.length > 0 && (
          <Button size="small" busy={busy} onClick={() => run(() => markRepliesRead(assetId, unread))}>
            Mark replies read
          </Button>
        )}
      </div>
      {older.length > 0 && (
        <details className="border-b border-line">
          <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold text-accent">
            {plural(older.length, "earlier comment")}
          </summary>
          <CommentList comments={older} reviewing={reviewing} />
        </details>
      )}
      <CommentList comments={comments.slice(older.length)} reviewing={reviewing} />
      <Saving when={busy}>
        <form
          className="p-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => addComment({ assetId, body, internal, seen: unread }),
              () => {
                setBody("");
                setInternal(false);
              },
            );
          }}
        >
          <Textarea
            aria-label="Comment"
            rows={2}
            maxLength={4000}
            placeholder={
              internal ? "Only reviewers will see this" : reviewing ? "Write to the submitter" : "Write to the reviewer"
            }
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            {reviewing ? (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={internal}
                  disabled={busy}
                  onChange={(e) => setInternal(e.target.checked)}
                />{" "}
                Internal note
              </label>
            ) : (
              <span />
            )}
            <Button type="submit" size="small" busy={busy} disabled={!body.trim()}>
              {internal ? "Save note" : "Comment"}
            </Button>
          </div>
        </form>
      </Saving>
    </Box>
  );
}

function CommentList({ comments, reviewing }: { comments: CommentView[]; reviewing: boolean }) {
  if (comments.length === 0) return null;
  return (
    <ul className="divide-y divide-line">
      {comments.map((c) => (
        <li key={c.id} className={cn("px-4 py-3", c.internal && "bg-medium-soft/40")}>
          <p className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
            <span className="font-semibold">{c.author}</span>
            <span className="text-muted">{c.age}</span>
            {c.internal && (
              <Badge tone="medium">
                <Lock className="size-3" aria-hidden /> Internal
              </Badge>
            )}
            {reviewing && c.needsReview && <Badge tone="accent">Unread</Badge>}
          </p>
          <p className="mt-0.5 text-sm break-words whitespace-pre-wrap">{c.body}</p>
        </li>
      ))}
    </ul>
  );
}
