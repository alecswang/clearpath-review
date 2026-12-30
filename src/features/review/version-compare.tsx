import { diffWordsWithSpace } from "diff";

/** Shows what changed between two versions in one flowing text. */
export function VersionCompare({ from, to }: { from: { number: number; body: string }; to: { number: number; body: string } }) {
  const parts = diffWordsWithSpace(from.body, to.body);
  const changed = parts.some((p) => p.added || p.removed);
  return (
    <>
      <p className="mb-4 text-sm text-muted">
        Version {from.number} to version {to.number}. {changed ? <><ins className="bg-good-soft px-1 text-good no-underline">Added</ins> and <del className="bg-high-soft px-1 text-high">removed</del> words are marked.</> : "The words are the same. The file changed."}
      </p>
      <div className="font-copy text-[1.0625rem] leading-[1.75] break-words whitespace-pre-wrap">
        {parts.map((part, i) =>
          part.added ? <ins key={i} className="bg-good-soft text-good no-underline">{part.value}</ins> : part.removed ? <del key={i} className="bg-high-soft text-high">{part.value}</del> : <span key={i}>{part.value}</span>,
        )}
      </div>
    </>
  );
}
