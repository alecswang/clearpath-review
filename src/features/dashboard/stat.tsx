import { cn } from "@/lib/utils";

/** A number, and how it compares with the period before. */
export function Stat({
  label,
  value,
  change,
  main,
}: {
  label: string;
  value: string;
  change?: { text: string; better: boolean | null };
  main?: boolean;
}) {
  return (
    <div className="p-5">
      <p className="text-sm font-semibold">{label}</p>
      <p className={cn("mt-1 font-bold tracking-tight tabular-nums", main ? "text-5xl" : "text-2xl")}>{value}</p>
      {change && (
        <p
          className={cn(
            "mt-1 text-[0.8125rem] font-semibold",
            change.better === null ? "text-muted" : change.better ? "text-good" : "text-high",
          )}
        >
          {change.text}
        </p>
      )}
    </div>
  );
}

/** Describes a change in words, so color never carries the meaning alone. */
export function compare(
  now: number | null,
  before: number | null,
  format: (n: number) => string,
  higherIsBetter: boolean,
): { text: string; better: boolean | null } | undefined {
  if (now === null || before === null) return undefined;
  if (format(now) === format(before)) return { text: "Same as the 4 weeks before", better: null };
  const better = now > before === higherIsBetter;
  return { text: `${better ? "Better" : "Worse"} than ${format(before)} the 4 weeks before`, better };
}
