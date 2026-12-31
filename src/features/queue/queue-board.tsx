"use client";

import { CircleAlert, LoaderCircle, MessageSquare, RotateCcw, Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { Card, EmptyState } from "@/components/ui/layout";
import { useAction } from "@/components/use-action";
import { approveFastLane, rerunPrechecks } from "@/features/review/actions";
import type { AssetStatus, Duration, PrecheckMode, Product, RiskReason } from "@/lib/types";
import { DURATION_LABEL } from "@/lib/types";
import { cn, plural } from "@/lib/utils";
import { queuePlace } from "./queue-place";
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
  /** The ad's words, so search can look through them. */
  body: string;
  launchDate: string | null;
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
  duration: Duration;
}

type Tab = "review" | "decided";

export function QueueBoard({
  waiting,
  decided,
  defaultExpiry,
  minExpiry,
  maxExpiry,
}: {
  waiting: QueueRow[];
  decided: QueueRow[];
  defaultExpiry: string;
  minExpiry: string;
  maxExpiry: string;
}) {
  const router = useRouter();
  const { busy, run } = useAction();
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get("show") === "decided" ? "decided" : "review");
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [product, setProduct] = useState(params.get("product") ?? "");
  const [owner, setOwner] = useState(params.get("reviewer") ?? "");
  const [clean, setClean] = useState(params.get("findings") === "none");
  const [approving, setApproving] = useState(false);
  const [expiresAt, setExpiresAt] = useState(defaultExpiry);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const source = tab === "decided" ? decided : waiting;
  const rows = source.filter(
    (r) =>
      (!clean || tab === "decided" || r.fastLane) &&
      (!product || r.product === product) &&
      (!owner || (owner === "mine" ? r.mine : r.reviewer === null)) &&
      `${r.title} ${r.id} ${r.submitter} ${r.affiliate ?? ""} ${r.body}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );

  // The filters live in the address, so they survive opening an ad and coming back.
  const query = new URLSearchParams(
    Object.entries({
      show: tab === "decided" ? tab : "",
      q: search.trim(),
      product,
      reviewer: owner,
      findings: clean ? "none" : "",
    }).filter(([, value]) => value),
  ).toString();
  const ids = tab === "review" ? rows.map((r) => r.id).join() : "";
  useEffect(() => {
    const href = query ? `/queue?${query}` : "/queue";
    if (window.location.pathname === "/queue" && window.location.pathname + window.location.search !== href)
      window.history.replaceState(window.history.state, "", href);
    queuePlace.save({ href, ids: ids ? ids.split(",") : [] });
  }, [query, ids]);

  // A link to the queue can also be clicked while it's open, such as one in a notification. Addresses written above are our own, so they're skipped.
  const address = params.toString();
  const latest = useRef({ query, own: new Set([address]) });
  useEffect(() => {
    latest.current.query = query;
    latest.current.own.add(query);
  }, [query]);
  useEffect(() => {
    const { own, query: shown } = latest.current;
    if (address === shown) latest.current.own = new Set([address]);
    if (address === shown || own.has(address)) return;
    const next = new URLSearchParams(address);
    setTab(next.get("show") === "decided" ? "decided" : "review");
    setSearch(next.get("q") ?? "");
    setProduct(next.get("product") ?? "");
    setOwner(next.get("reviewer") ?? "");
    setClean(next.get("findings") === "none");
    setPicked(new Set());
  }, [address]);

  const selected = rows.filter((r) => picked.has(r.id));
  // One date covers the whole group, so it has to reach the last launch.
  const firstExpiry = selected.reduce(
    (latest, r) => (r.duration === "ongoing" && r.launchDate && r.launchDate > latest ? r.launchDate : latest),
    minExpiry,
  );
  const canPick = tab !== "decided";
  const canApprove = selected.every((r) => r.fastLane);
  const filtered = Boolean(search || product || owner || (clean && canPick));

  const change = (next: Tab) => {
    setTab(next);
    setPicked(new Set());
  };
  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const allPicked = rows.length > 0 && selected.length === rows.length;
  const pickAll = () => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)));

  const approve = () =>
    run(
      () => approveFastLane({ items: selected.map(({ id, rev }) => ({ id, rev })), expiresAt }),
      ({ approved, skipped }) => {
        const titles = selected
          .filter((r) => skipped.includes(r.id))
          .map((r) => r.title)
          .join(", ");
        setApproving(false);
        setPicked(new Set());
        if (approved) toast.success(`Approved ${plural(approved, "ad")}`);
        if (skipped.length) toast.warning(`Not approved. Open these one by one: ${titles}`, { duration: 9000 });
      },
    );
  const recheck = () =>
    run(
      async () => {
        let count = 0;
        for (let i = 0; i < selected.length; i += 20) {
          const result = await rerunPrechecks(selected.slice(i, i + 20).map((r) => r.id));
          if (!result.ok) return result;
          count += result.data.count;
        }
        return { ok: true as const, data: { count } };
      },
      ({ count }) => {
        setPicked(new Set());
        toast.success(`Checking ${plural(count, "ad")}`);
      },
    );

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "review", label: "To review", count: waiting.length },
    { id: "decided", label: "Decided", count: decided.length },
  ];

  return (
    <Card>
      {waiting.some((r) => r.mode === "running") && <AutoRefresh />}
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line px-2 sm:px-4">
        <div role="group" aria-label="Show" className="flex">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              onClick={() => change(t.id)}
              className={cn(
                "h-12 border-b-2 px-3 text-sm font-semibold",
                tab === t.id ? "border-accent text-accent-dark" : "border-transparent text-muted hover:text-ink",
              )}
            >
              {t.label} <span className="font-normal tabular-nums">{t.count}</span>
            </button>
          ))}
        </div>
        <div className="flex w-full flex-wrap gap-2 px-2 pt-1 pb-3 md:w-auto md:px-0 md:py-2">
          <div className="relative w-full md:w-52">
            <Search aria-hidden className="absolute top-3 left-2.5 size-4 text-muted" />
            <Input
              aria-label="Search ads"
              placeholder="Search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>
          {canPick && (
            <Select
              aria-label="Findings"
              value={clean ? "none" : ""}
              onChange={(e) => setClean(e.target.value === "none")}
              className="w-auto flex-1"
            >
              <option value="">Any findings</option>
              <option value="none">No problems found</option>
            </Select>
          )}
          <Select
            aria-label="Product"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            className="w-auto flex-1"
          >
            <option value="">All products</option>
            <option value="loan">Personal loan</option>
            <option value="card">Credit card</option>
            <option value="mortgage">Mortgage</option>
          </Select>
          <Select
            aria-label="Reviewer"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            className="w-auto flex-1"
          >
            <option value="">Any reviewer</option>
            <option value="mine">Mine</option>
            <option value="none">Unassigned</option>
          </Select>
        </div>
      </div>

      {selected.length > 0 && (
        <div className="sticky top-14 z-10 flex flex-wrap items-center gap-3 border-b border-line bg-accent-soft px-4 py-2.5 text-sm">
          <span className="font-semibold">{selected.length} selected</span>
          {canApprove && (
            <Button look="primary" size="small" busy={busy} onClick={() => setApproving(true)}>
              Approve {plural(selected.length, "ad")}
            </Button>
          )}
          <Button size="small" busy={busy} onClick={recheck}>
            <RotateCcw className="size-3.5" aria-hidden /> Run pre-check
          </Button>
          <Button look="quiet" size="small" onClick={() => setPicked(new Set())}>
            Clear
          </Button>
          {!canApprove && (
            <span className="text-muted">
              You can approve ads together once they&apos;re fully checked with no problems found.
            </span>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        filtered ? (
          <EmptyState title="No ads match">
            {clean && canPick && <p className="mb-2">Only ads with a full check and nothing found show up here.</p>}
            <Button
              look="quiet"
              size="small"
              onClick={() => {
                setSearch("");
                setProduct("");
                setOwner("");
                setClean(false);
              }}
            >
              Clear the filters
            </Button>
          </EmptyState>
        ) : (
          <EmptyState title={tab === "review" ? "The queue is empty" : "No decisions yet"}>
            {tab === "review" && "New submissions show up here."}
          </EmptyState>
        )
      ) : (
        <>
          {canPick && (
            <label className="flex cursor-pointer items-center gap-2 border-b border-line px-3.5 py-2 text-xs font-semibold text-muted md:hidden">
              <input type="checkbox" className="size-4 accent-accent" checked={allPicked} onChange={pickAll} /> Select
              all
            </label>
          )}
          <div
            className={cn(
              "relative hidden border-b border-line py-2 pr-4 text-xs font-semibold text-muted md:grid md:grid-cols-[minmax(0,1fr)_7rem_12rem_9rem_8rem] md:gap-x-4",
              canPick ? "pl-11" : "pl-4",
            )}
          >
            {canPick && (
              <input
                type="checkbox"
                className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 cursor-pointer accent-accent"
                checked={allPicked}
                onChange={pickAll}
                aria-label="Select all"
              />
            )}
            <span>Ad</span>
            <span>{canPick ? "Risk" : "Decision"}</span>
            <span>{canPick && "Findings"}</span>
            <span>{canPick ? "Due" : "Decided"}</span>
            <span>Reviewer</span>
          </div>
          <ul>
            {rows.map((row) => (
              <li
                key={row.id}
                data-tour-row={row.id}
                className="flex items-stretch border-b border-line last:border-0 hover:bg-subtle/60"
              >
                {canPick && (
                  <label className="flex w-11 shrink-0 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox"
                      className="size-4 accent-accent"
                      checked={picked.has(row.id)}
                      onChange={() => toggle(row.id)}
                      aria-label={`Select ${row.title}`}
                    />
                  </label>
                )}
                <div
                  className={cn(
                    "grid min-w-0 flex-1 grid-cols-[1fr_auto] items-center gap-x-2 md:gap-x-4 gap-y-1.5 py-3 pr-4 md:grid-cols-[minmax(0,1fr)_7rem_12rem_9rem_8rem]",
                    !canPick && "pl-4",
                  )}
                >
                  <div className="min-w-0">
                    <Link
                      href={`/assets/${row.id}`}
                      className="font-semibold wrap-anywhere hover:text-accent hover:underline"
                      onMouseEnter={() => router.prefetch(`/assets/${row.id}`)}
                    >
                      {row.title}
                    </Link>
                    {row.version > 1 && " "}
                    {row.version > 1 && <Badge>Version {row.version}</Badge>}
                    <p className="text-[0.8125rem] text-muted">
                      {row.id} · {row.productLabel}&nbsp;· {row.channelLabel}&nbsp;·{" "}
                      {row.affiliate ? `${row.submitter}, ${row.affiliate}` : row.submitter}
                    </p>
                  </div>
                  <div className="justify-self-end md:justify-self-start">
                    {tab === "decided" ? (
                      <StatusBadge status={row.status} />
                    ) : (
                      <RiskScore score={row.risk} reasons={row.riskReasons} pending={row.mode === "running"} />
                    )}
                  </div>
                  <div className="flex flex-col items-start gap-y-1 text-[0.8125rem]">
                    {tab !== "decided" && <Progress row={row} />}
                  </div>
                  <p
                    className={cn(
                      "justify-self-end text-[0.8125rem] md:justify-self-start",
                      row.overdue ? "font-semibold text-high" : "text-muted",
                    )}
                  >
                    {row.when}
                  </p>
                  <p className="col-span-2 text-[0.8125rem] text-muted md:col-span-1">
                    <span className="md:sr-only">Reviewer: </span>
                    {row.mine ? "You" : (row.reviewer ?? "Unassigned")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <Dialog
        busy={busy}
        open={approving}
        onOpenChange={setApproving}
        title={`Approve ${plural(selected.length, "ad")}`}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            approve();
          }}
        >
          <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-md border border-line text-sm">
            {selected.map((r) => (
              <li key={r.id} className="flex justify-between gap-3 px-3 py-2">
                <span className="min-w-0 font-semibold wrap-anywhere">{r.title}</span>
                <span className="shrink-0 text-muted">{DURATION_LABEL[r.duration]}</span>
              </li>
            ))}
          </ul>
          {selected.some((r) => r.duration === "ongoing") && (
            <Field id="group-expires" label="Ongoing ads are OK to use until">
              <Input
                id="group-expires"
                type="date"
                min={firstExpiry}
                max={maxExpiry}
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                required
              />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={() => setApproving(false)}>Cancel</Button>
            <Button type="submit" look="primary" busy={busy}>
              Approve
            </Button>
          </div>
        </form>
      </Dialog>
    </Card>
  );
}

function Progress({ row }: { row: QueueRow }) {
  return (
    <>
      {row.mode === "running" ? (
        <span className="flex items-center gap-1.5 text-muted">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Claude is checking
        </span>
      ) : (
        <>
          <span className="flex gap-3 text-muted">
            {row.high > 0 && <span className="font-semibold text-high">{row.high} high</span>}
            {row.otherFindings > 0 && <span>{row.otherFindings} less severe</span>}
            {row.high + row.otherFindings === 0 && "No findings"}
          </span>
          {row.mode === "code_only" && (
            <span className="flex items-center gap-1 text-medium">
              <CircleAlert className="size-3.5" aria-hidden /> Code checks only
            </span>
          )}
          {row.outdated && <span className="text-medium">Rules or rates changed, check again</span>}
        </>
      )}
      {row.replies > 0 && (
        <span className="flex items-center gap-1 text-accent">
          <MessageSquare className="size-3.5" aria-hidden /> {plural(row.replies, "reply", "replies")}
        </span>
      )}
      {row.reopened && <span className="text-medium">Reopened</span>}
    </>
  );
}
