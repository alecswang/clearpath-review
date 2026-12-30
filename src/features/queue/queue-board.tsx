"use client";

import { CircleAlert, LoaderCircle, MessageSquare, RotateCcw, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Card, EmptyState } from "@/components/ui/layout";
import { useAction } from "@/components/use-action";
import { approveFastLane, rerunPrechecks } from "@/features/review/actions";
import type { AssetStatus, PrecheckMode, Product, RiskReason } from "@/lib/types";
import { cn, plural } from "@/lib/utils";
import { RiskScore } from "./risk-score";

export interface QueueRow {
  id: string;
  rev: number;
  title: string;
  product: Product;
  productLabel: string;
  channelLabel: string;
  submitter: string;
  affiliate: string | null;
  reviewer: string | null;
  mine: boolean;
  status: AssetStatus;
  version: number;
  risk: number;
  riskReasons: RiskReason[];
  high: number;
  otherFindings: number;
  replies: number;
  mode: PrecheckMode;
  outdated: boolean;
  reopened: boolean;
  fastLane: boolean;
  when: string;
  overdue: boolean;
}

type Tab = "review" | "fast" | "decided";

export function QueueBoard({ waiting, decided, defaultExpiry }: { waiting: QueueRow[]; decided: QueueRow[]; defaultExpiry: string }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [tab, setTab] = useState<Tab>("review");
  const [search, setSearch] = useState("");
  const [product, setProduct] = useState("");
  const [owner, setOwner] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const fast = useMemo(() => waiting.filter((r) => r.fastLane), [waiting]);
  const source = tab === "decided" ? decided : tab === "fast" ? fast : waiting;
  const rows = source.filter(
    (r) =>
      (!product || r.product === product) &&
      (!owner || (owner === "mine" ? r.mine : r.reviewer === null)) &&
      `${r.title} ${r.id} ${r.submitter} ${r.affiliate ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const selected = rows.filter((r) => picked.has(r.id));
  const canPick = tab !== "decided";
  const filtered = Boolean(search || product || owner);

  const change = (next: Tab) => {
    setTab(next);
    setPicked(new Set());
  };
  const toggle = (id: string) => setPicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });

  const approve = () =>
    run(() => approveFastLane({ items: selected.map(({ id, rev }) => ({ id, rev })), expiresAt: defaultExpiry }), ({ approved, skipped }) => {
      setPicked(new Set());
      if (approved) toast.success(`Approved ${plural(approved, "asset")}`);
      if (skipped.length) toast.warning(`Skipped ${skipped.join(" ")}`, { duration: 9000 });
    });
  const recheck = () =>
    run(() => rerunPrechecks(selected.slice(0, 20).map((r) => r.id)), ({ count }) => {
      setPicked(new Set());
      toast.success(`Checking ${plural(count, "asset")}`);
    });

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "review", label: "To review", count: waiting.length },
    { id: "fast", label: "Fast lane", count: fast.length },
    { id: "decided", label: "Decided", count: decided.length },
  ];

  return (
    <Card>
      {waiting.some((r) => r.mode === "running") && <AutoRefresh />}
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line px-2 sm:px-4">
        <div role="group" aria-label="Show" className="flex">
          {tabs.map((t) => (
            <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => change(t.id)} className={cn("h-12 border-b-2 px-3 text-sm font-semibold", tab === t.id ? "border-accent text-accent-dark" : "border-transparent text-muted hover:text-ink")}>
              {t.label} <span className="font-normal tabular-nums">{t.count}</span>
            </button>
          ))}
        </div>
        <div className="flex w-full flex-wrap gap-2 px-2 pt-1 pb-3 md:w-auto md:px-0 md:py-2">
          <div className="relative w-full md:w-52">
            <Search aria-hidden className="absolute top-3 left-2.5 size-4 text-muted" />
            <Input aria-label="Search assets" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
          </div>
          <Select aria-label="Product" value={product} onChange={(e) => setProduct(e.target.value)} className="w-auto flex-1">
            <option value="">All products</option>
            <option value="loan">Personal loan</option>
            <option value="card">Credit card</option>
            <option value="mortgage">Mortgage</option>
          </Select>
          <Select aria-label="Reviewer" value={owner} onChange={(e) => setOwner(e.target.value)} className="w-auto flex-1">
            <option value="">Any reviewer</option>
            <option value="mine">Mine</option>
            <option value="none">Unassigned</option>
          </Select>
        </div>
      </div>

      {tab === "fast" && (
        <p className="border-b border-line bg-page/60 px-4 py-2.5 text-sm text-muted">
          Low-risk assets with a finished pre-check and nothing left to answer. Skim each one, then approve them together. Every approval is recorded under your name.
        </p>
      )}

      {selected.length > 0 && (
        <div className="sticky top-14 z-10 flex flex-wrap items-center gap-3 border-b border-line bg-accent-soft px-4 py-2.5 text-sm">
          <span className="font-semibold">{selected.length} selected</span>
          {tab === "fast" ? (
            <Button look="primary" size="small" busy={busy} onClick={approve}>Approve {plural(selected.length, "asset")}</Button>
          ) : (
            <Button size="small" busy={busy} onClick={recheck}><RotateCcw className="size-3.5" aria-hidden /> Run pre-check</Button>
          )}
          <Button look="quiet" size="small" onClick={() => setPicked(new Set())}>Clear</Button>
        </div>
      )}

      {rows.length === 0 ? (
        filtered ? (
          <EmptyState title="No assets match"><Button look="quiet" size="small" onClick={() => { setSearch(""); setProduct(""); setOwner(""); }}>Clear the filters</Button></EmptyState>
        ) : tab === "fast" ? (
          <EmptyState title="Nothing qualifies right now">An asset lands here when Claude and the code checks both finish and find nothing, and its risk is low.</EmptyState>
        ) : (
          <EmptyState title={tab === "review" ? "The queue is empty" : "No decisions yet"}>{tab === "review" && "New submissions show up here."}</EmptyState>
        )
      ) : (
        <>
        <div aria-hidden className={cn("hidden border-b border-line py-2 pr-4 text-xs font-semibold text-muted md:grid md:grid-cols-[minmax(0,1fr)_7rem_12rem_9rem_8rem] md:gap-x-4", canPick ? "pl-11" : "pl-4")}>
          <span>Ad</span><span>{canPick ? "Risk" : "Decision"}</span><span>{canPick && "Findings"}</span><span>{canPick ? "Due" : "Decided"}</span><span>Reviewer</span>
        </div>
        <ul>
          {rows.map((row) => (
            <li key={row.id} className="flex items-stretch border-b border-line last:border-0 hover:bg-page/60">
              {canPick && (
                <label className="flex w-11 shrink-0 cursor-pointer items-center justify-center">
                  <input type="checkbox" className="size-4 accent-accent" checked={picked.has(row.id)} onChange={() => toggle(row.id)} aria-label={`Select ${row.title}`} />
                </label>
              )}
              <div className={cn("grid min-w-0 flex-1 grid-cols-[1fr_auto] items-center gap-x-2 md:gap-x-4 gap-y-1.5 py-3 pr-4 md:grid-cols-[minmax(0,1fr)_7rem_12rem_9rem_8rem]", !canPick && "pl-4")}>
                <div className="min-w-0">
                  <Link href={`/assets/${row.id}`} className="font-semibold hover:text-accent hover:underline" onMouseEnter={() => router.prefetch(`/assets/${row.id}`)}>{row.title}</Link>
                  {row.version > 1 && " "}
                  {row.version > 1 && <Badge>Version {row.version}</Badge>}
                  <p className="text-[0.8125rem] text-muted">{row.id} ·{" "}{row.productLabel}&nbsp;· {row.channelLabel}&nbsp;· {row.affiliate ? `${row.submitter}, ${row.affiliate}` : row.submitter}</p>
                </div>
                <div className="justify-self-end md:justify-self-start">
                  {tab === "decided" ? <StatusBadge status={row.status} /> : <RiskScore score={row.risk} reasons={row.riskReasons} pending={row.mode === "running"} />}
                </div>
                <div className="flex flex-col items-start gap-y-1 text-[0.8125rem]">
                  {tab !== "decided" && <Progress row={row} />}
                </div>
                <p className={cn("justify-self-end text-[0.8125rem] md:justify-self-start", row.overdue ? "font-semibold text-high" : "text-muted")}>{row.when}</p>
                <p className="col-span-2 text-[0.8125rem] text-muted md:col-span-1"><span className="md:sr-only">Reviewer: </span>{row.mine ? "You" : (row.reviewer ?? "Unassigned")}</p>
              </div>
            </li>
          ))}
        </ul>
        </>
      )}
    </Card>
  );
}

function Progress({ row }: { row: QueueRow }) {
  return (
    <>
      {row.mode === "running" ? (
        <span className="flex items-center gap-1.5 text-muted"><LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Claude is checking</span>
      ) : (
        <>
          <span className="flex gap-3 text-muted">
            {row.high > 0 && <span className="font-semibold text-high">{row.high} high</span>}
            {row.otherFindings > 0 && <span>{row.otherFindings} less severe</span>}
            {row.high + row.otherFindings === 0 && "No findings"}
          </span>
          {row.mode === "code_only" && <span className="flex items-center gap-1 text-medium"><CircleAlert className="size-3.5" aria-hidden /> Code checks only</span>}
          {row.mode === "full" && row.outdated && <span className="text-medium">Rules changed since</span>}
        </>
      )}
      {row.replies > 0 && <span className="flex items-center gap-1 text-accent"><MessageSquare className="size-3.5" aria-hidden /> {plural(row.replies, "reply", "replies")}</span>}
      {row.reopened && <span className="text-medium">Reopened</span>}
    </>
  );
}
