"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { useAction } from "@/components/use-action";
import type { Severity } from "@/lib/types";
import { addFinding } from "./actions";

export function AddFinding({ assetId, rules }: { assetId: string; rules: { id: string; title: string }[] }) {
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const [quote, setQuote] = useState("");

  const start = () => {
    // Words the reviewer has highlighted in the copy go straight into the form.
    setQuote(window.getSelection()?.toString().trim().slice(0, 2000) ?? "");
    setOpen(true);
  };
  const save = (form: FormData) =>
    run(
      () => addFinding({ assetId, ruleId: String(form.get("rule")), severity: String(form.get("severity")) as Severity, quote, explanation: String(form.get("explanation")) }),
      () => setOpen(false),
    );
  return (
    <>
      <Button size="small" look="quiet" onMouseDown={(e) => e.preventDefault()} onClick={start}><Plus className="size-3.5" aria-hidden /> Add a finding</Button>
      <Dialog open={open} onOpenChange={setOpen} title="Add a finding" description="Record a problem the pre-check missed. Select words in the copy first to fill them in.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }}>
          <Field id="rule" label="Rule"><Select id="rule" name="rule" required defaultValue=""><option value="" disabled>Choose a rule</option>{rules.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</Select></Field>
          <Field id="severity" label="Severity"><Select id="severity" name="severity" defaultValue="high"><option value="high">High, blocks approval</option><option value="medium">Medium</option><option value="low">Low</option></Select></Field>
          <Field id="quote" label="Exact words (optional)"><Input id="quote" value={quote} onChange={(e) => setQuote(e.target.value)} /></Field>
          <Field id="explanation" label="What's wrong?"><Textarea id="explanation" name="explanation" rows={3} required minLength={5} /></Field>
          <div className="flex justify-end gap-2"><Button onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Add finding</Button></div>
        </form>
      </Dialog>
    </>
  );
}
