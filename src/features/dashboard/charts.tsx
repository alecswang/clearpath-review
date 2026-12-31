/** One series each, so the bars share one color and carry their own numbers. */

export function ColumnChart({ data }: { data: { label: string; value: number }[] }) {
  const top = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="flex h-52 items-end gap-2 border-b border-line-strong">
      {data.map((d) => (
        <li key={d.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
          <span className="mb-1 text-[0.8125rem] font-semibold tabular-nums">{d.value}</span>
          <span
            aria-hidden
            className="w-full max-w-9 rounded-t bg-accent"
            style={{ height: `${(d.value / top) * 78}%` }}
          />
          <span className="-mb-7 mt-1.5 h-5 text-xs whitespace-nowrap text-muted">
            <span className="sr-only">Week of </span>
            {d.label}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function BarList({ data }: { data: { label: string; value: number }[] }) {
  const top = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-3">
      {data.map((d) => (
        <li key={d.label} className="grid grid-cols-[6.5rem_1fr] items-center gap-3 text-sm">
          <span className="text-muted">{d.label}</span>
          <span className="flex items-center gap-2">
            <span
              aria-hidden
              className="h-5 min-w-0.5 rounded-r bg-accent"
              style={{ width: `${(d.value / top) * 82}%` }}
            />
            <span className="font-semibold tabular-nums">{d.value}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
