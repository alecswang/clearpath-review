import { compareText } from "./compare-text";
import { FileView } from "./copy-view";

/** Shows what changed between two versions in one flowing text. */
interface Side {
  number: number;
  body: string;
  file: { id: string; name: string; mimeType: string } | null;
}

export function VersionCompare({ from, to }: { from: Side; to: Side }) {
  const parts = compareText(from.body, to.body);
  const changed = parts.some((p) => p.added || p.removed);
  const files =
    from.file?.id === to.file?.id ? [] : [from, to].flatMap(({ number, file }) => (file ? [{ number, file }] : []));
  return (
    <>
      {files.length > 0 && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          {files.map(({ number, file }) => (
            <section key={number}>
              <h3 className="mb-2 text-sm font-bold">Version {number}</h3>
              <FileView file={file} />
            </section>
          ))}
        </div>
      )}
      <p className="mb-4 text-sm text-muted">
        Version {from.number} to version {to.number}.{" "}
        {changed ? (
          <>
            <ins className="bg-good-soft px-1 text-good no-underline">Added</ins> and{" "}
            <del className="bg-high-soft px-1 text-high">removed</del> words are marked.
          </>
        ) : (
          "The words are the same."
        )}
      </p>
      <div className="font-copy text-[1.0625rem] leading-[1.75] break-words whitespace-pre-wrap">
        {parts.map((part, i) =>
          part.added ? (
            <ins key={i} className="bg-good-soft text-good no-underline">
              {part.value}
            </ins>
          ) : part.removed ? (
            <del key={i} className="bg-high-soft text-high">
              {part.value}
            </del>
          ) : (
            <span key={i}>{part.value}</span>
          ),
        )}
      </div>
    </>
  );
}
