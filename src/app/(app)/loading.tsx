export default function Loading() {
  return (
    <div role="status" className="animate-pulse space-y-4">
      <span className="sr-only">Loading</span>
      <div className="h-8 w-56 rounded bg-line" />
      <div className="h-4 w-80 max-w-full rounded bg-line" />
      <div className="h-96 rounded-lg border border-line bg-surface" />
    </div>
  );
}
