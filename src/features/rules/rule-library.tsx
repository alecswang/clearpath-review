"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Card } from "@/components/ui/layout";
import { useAction } from "@/components/use-action";
import { PRODUCT_LABEL, type Product, type Rule, type Severity } from "@/lib/types";
import { addRule, saveRule } from "./actions";

const GROUPS: { label: string; has: (rule: Rule) => boolean }[] = [
  { label: "Every product", has: (rule) => rule.products.length === 3 },
  ...(Object.keys(PRODUCT_LABEL) as Product[]).map((product) => ({
    label: PRODUCT_LABEL[product],
    has: (rule: Rule) => rule.products.length < 3 && rule.products.includes(product),
  })),
];

const WHO: Record<Rule["scope"], string> = {
  all: "",
  affiliate: "Affiliate ads only",
  prescreened: "Prescreened lists only",
};

type SavedRule = Rule & { version: number };

export function RuleLibrary({ rules, canEdit }: { rules: SavedRule[]; canEdit: boolean }) {
  const [product, setProduct] = useState<Product | "">("");
  const [editing, setEditing] = useState<SavedRule | null>(null);
  const [adding, setAdding] = useState(false);
  const shown = rules.filter((r) => !product || r.products.includes(product));
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <p className="text-sm text-muted">
          {shown.length} rules{!canEdit && ". Only the compliance lead can change them."}
        </p>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden /> Add a rule
            </Button>
          )}
          <Select
            aria-label="Product"
            value={product}
            onChange={(e) => setProduct(e.target.value as Product | "")}
            className="w-auto"
          >
            <option value="">All products</option>
            {Object.entries(PRODUCT_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {GROUPS.map((group) => ({ ...group, rules: shown.filter(group.has) }))
        .filter((group) => group.rules.length > 0)
        .map((group) => (
          <section key={group.label}>
            <h2 className="border-b border-line bg-subtle/60 px-4 py-2 text-sm font-bold">{group.label}</h2>
            <ul className="divide-y divide-line border-b border-line">
              {group.rules.map((rule) => (
                <li key={rule.id} className="flex items-start justify-between gap-4 px-4 py-4">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className={rule.enabled ? "font-semibold" : "font-semibold text-muted line-through"}>
                        {rule.title}
                      </span>
                      <SeverityBadge severity={rule.severity} />
                      {!rule.enabled && <Badge>Off</Badge>}
                    </p>
                    <p className="mt-1 text-sm">{rule.description}</p>
                    <div className="mt-1 flex flex-col gap-x-3 text-[0.8125rem] text-muted sm:flex-row">
                      <p>
                        {[WHO[rule.scope], rule.kind === "code" ? "Checked by code" : "Checked by Claude"]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <p>
                        {rule.citationUrl ? (
                          <a href={rule.citationUrl} target="_blank" rel="noreferrer" className="text-accent underline">
                            {rule.citation}
                          </a>
                        ) : (
                          rule.citation
                        )}
                      </p>
                    </div>
                  </div>
                  {canEdit && (
                    <Button
                      size="small"
                      look="quiet"
                      onClick={() => setEditing(rule)}
                      aria-label={`Edit ${rule.title}`}
                    >
                      <Pencil className="size-3.5" aria-hidden /> Edit
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      {editing && <EditRule key={editing.id} rule={editing} onClose={() => setEditing(null)} />}
      {adding && <AddRule onClose={() => setAdding(false)} />}
    </Card>
  );
}

function EditRule({ rule, onClose }: { rule: SavedRule; onClose: () => void }) {
  const { busy, run } = useAction();
  const [severity, setSeverity] = useState<Severity>(rule.severity);
  const [enabled, setEnabled] = useState(rule.enabled);
  const [phrases, setPhrases] = useState(rule.params.phrases?.join("\n") ?? "");
  const save = () =>
    run(
      () =>
        saveRule({
          id: rule.id,
          version: rule.version,
          severity,
          enabled,
          phrases: rule.params.phrases
            ? phrases
                .split("\n")
                .map((p) => p.trim())
                .filter(Boolean)
            : undefined,
        }),
      () => {
        toast.success("Saved. Ads in the queue are marked so you can check them again.");
        onClose();
      },
    );
  return (
    <Dialog
      busy={busy}
      losesText
      open
      onOpenChange={(open) => !open && onClose()}
      title={rule.title}
      description={rule.description}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field
          id="rule-severity"
          label="Severity"
          hint="High-severity findings block approval until they're fixed or dismissed."
        >
          <Select id="rule-severity" value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>
        </Field>
        {rule.params.phrases && (
          <Field
            id="phrases"
            label={rule.checkName === "phrases_required" ? "Words that must appear" : "Phrases to flag"}
            hint="One on each line. Capital letters and extra spaces don't matter."
          >
            <Textarea id="phrases" rows={8} value={phrases} onChange={(e) => setPhrases(e.target.value)} />
          </Field>
        )}
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            className="size-4 accent-accent"
            checked={enabled}
            disabled={busy}
            onChange={(e) => setEnabled(e.target.checked)}
          />{" "}
          Use this rule in pre-checks
        </label>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" look="primary" busy={busy}>
            Save rule
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function AddRule({ onClose }: { onClose: () => void }) {
  const { busy, run } = useAction();
  const save = (form: FormData) => {
    const text = (name: string) => String(form.get(name) ?? "");
    const product = text("product") as Product | "";
    run(
      () =>
        addRule({
          problem: text("problem"),
          phrases: text("phrases")
            .split("\n")
            .map((p) => p.trim())
            .filter(Boolean),
          description: text("description"),
          suggestion: text("suggestion"),
          products: product ? [product] : (Object.keys(PRODUCT_LABEL) as Product[]),
          severity: text("severity") as Severity,
        }),
      () => {
        toast.success("Rule added. Ads in the queue are marked so you can check them again.");
        onClose();
      },
    );
  };
  return (
    <Dialog
      busy={busy}
      losesText
      open
      onOpenChange={(open) => !open && onClose()}
      title="Add a rule"
      description="Code looks for these phrases in every new ad."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save(new FormData(e.currentTarget));
        }}
      >
        <Field id="new-problem" label="Problem">
          <Input id="new-problem" name="problem" placeholder="Promises instant funding" required maxLength={80} />
        </Field>
        <Field id="new-phrases" label="Phrases to flag, one on each line">
          <Textarea
            id="new-phrases"
            name="phrases"
            rows={3}
            placeholder={"instant funding\nmoney in minutes"}
            required
          />
        </Field>
        <Field id="new-description" label="Why it's a problem">
          <Input id="new-description" name="description" required maxLength={400} />
        </Field>
        <Field id="new-suggestion" label="What to write instead">
          <Input id="new-suggestion" name="suggestion" required maxLength={400} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field id="new-product" label="Product">
            <Select id="new-product" name="product" defaultValue="">
              <option value="">All products</option>
              {Object.entries(PRODUCT_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="new-severity" label="Severity">
            <Select id="new-severity" name="severity" defaultValue="medium">
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" look="primary" busy={busy}>
            Add rule
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
