"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { useAction } from "@/components/use-action";
import type { Severity } from "@/lib/types";
import { addFinding } from "./actions";

const EMPTY = { rule: "", severity: "high", quote: "", explanation: "" };

export function AddFinding({ assetId, rules }: { assetId: string; rules: { id: string; title: string }[] }) {
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  // Kept while the dialog is closed, so closing it by accident loses nothing.
  const [draft, setDraft] = useState(EMPTY);
  const set = (field: keyof typeof EMPTY) => (event: { target: { value: string } }) =>
    setDraft({ ...draft, [field]: event.target.value });

  const start = () => {
    // Words the reviewer has highlighted in the copy go straight into the form.
    const quote = window.getSelection()?.toString().trim().slice(0, 2000);
    if (quote) setDraft({ ...draft, quote });
    setOpen(true);
  };
  const save = () =>
    run(
      () =>
        addFinding({
          assetId,
          ruleId: draft.rule,
          severity: draft.severity as Severity,
          quote: draft.quote,
          explanation: draft.explanation,
        }),
      () => {
        setOpen(false);
        setDraft(EMPTY);
      },
    );
  return (
    <>
      <Button size="small" look="quiet" onMouseDown={(e) => e.preventDefault()} onClick={start}>
        <Plus className="size-3.5" aria-hidden /> Add a finding
      </Button>
      <Dialog busy={busy} open={open} onOpenChange={setOpen} title="Add a finding">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Field id="rule" label="Rule">
            <Select id="rule" required value={draft.rule} onChange={set("rule")}>
              <option value="" disabled>
                Choose a rule
              </option>
              {rules.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="severity" label="Severity">
            <Select id="severity" value={draft.severity} onChange={set("severity")}>
              <option value="high">High, blocks approval</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
          </Field>
          <Field id="quote" label="Exact words (optional)">
            <Input id="quote" value={draft.quote} onChange={set("quote")} />
          </Field>
          <Field id="explanation" label="What's wrong?">
            <Textarea
              id="explanation"
              rows={3}
              value={draft.explanation}
              onChange={set("explanation")}
              required
              minLength={5}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" look="primary" busy={busy}>
              Add finding
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
