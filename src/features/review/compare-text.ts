import { diffArrays } from "diff";

export interface Part {
  value: string;
  added?: boolean;
  removed?: boolean;
}

/** Sentences with the space after them, so joining them gives the text back. */
const pieces = (text: string) => text.match(/(?:[^.!?\n]|[.!?](?=[^\s]))+[.!?]*\s*|[.!?]+\s*|\s+/g) ?? [];

/**
 * Compares sentence by sentence. Small edits inside a sentence are marked word by word.
 * A rewritten sentence is shown whole, because mixing old and new words can't be read.
 */
export function compareText(from: string, to: string): Part[] {
  const blocks = diffArrays(pieces(from), pieces(to));
  const parts: Part[] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    const next = blocks[i + 1];
    if (!block.removed || !next?.added) {
      parts.push({ value: block.value.join(""), added: block.added, removed: block.removed });
      continue;
    }
    i += 1;
    for (let n = 0; n < Math.max(block.value.length, next.value.length); n += 1) {
      const before = block.value[n] ?? "";
      const after = next.value[n] ?? "";
      // Splitting at spaces keeps a number such as 8.99% in one piece.
      const words = diffArrays(before.split(/(\s+)/), after.split(/(\s+)/)).map((w) => ({
        ...w,
        value: w.value.join(""),
      }));
      const kept = words.filter((w) => !w.added && !w.removed).reduce((sum, w) => sum + w.value.trim().length, 0);
      if (kept >= 0.6 * Math.max(before.trim().length, after.trim().length)) parts.push(...words);
      else
        parts.push(
          ...[
            { value: before, removed: true },
            { value: after, added: true },
          ].filter((p) => p.value),
        );
    }
  }
  return parts;
}
