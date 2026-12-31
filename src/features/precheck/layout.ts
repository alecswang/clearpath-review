import type { Span } from "./text";

/**
 * Ads often come with tables and bold marks. The checks read sentences, so this turns "| Annual fee | $0 |"
 * into "Annual fee: $0" and remembers where every character came from.
 */
export interface PlainCopy {
  text: string;
  /** The same words in the copy as it was written. */
  original: (span: Span) => Span;
}

interface Cell {
  start: number;
  end: number;
  words: string;
}

const MARKS = /\*\*|__|^[^\S\n]*#{1,6}[^\S\n]+/gm;
const DIVIDER = /^[\s|:-]*-{2,}[\s|:-]*$/;
const FIELD = /\b(?:APRs?|rates?|fees?|payments?|amounts?|terms?|period|repayment|down)\b/i;
const isField = (words: string) => FIELD.test(words) && !/\d/.test(words);

export function plainCopy(copy: string): PlainCopy {
  if (!/[|\t#]|\*\*|__/.test(copy)) return { text: copy, original: (span) => span };

  const out: string[] = [];
  const from: number[] = [];
  const keep = (start: number, end: number) => {
    let at = start;
    const skip = [...copy.slice(start, end).matchAll(MARKS)].filter(
      (m) => !m[0].includes("#") || start + m.index === 0 || copy[start + m.index - 1] === "\n",
    );
    for (const m of [
      ...skip.map((s) => ({ from: start + s.index, to: start + s.index + s[0].length })),
      { from: end, to: end },
    ]) {
      for (; at < m.from; at += 1) {
        out.push(copy[at]);
        from.push(at);
      }
      at = m.to;
    }
  };
  const add = (words: string, at: number) => {
    for (const letter of words)
      for (const unit of letter.split("")) {
        out.push(unit);
        from.push(at);
      }
  };

  const lines: { start: number; end: number; cells: Cell[] | null; divider: boolean }[] = [];
  for (const m of copy.matchAll(/[^\n]*(?:\n|$)/g)) {
    if (!m[0]) continue;
    const words = m[0].replace(/\r?\n$/, "");
    const mark = /^\s*\|.*\|/.test(words) ? "|" : /\S\s*\t\s*\S/.test(words) ? "\t" : null;
    lines.push({
      start: m.index,
      end: m.index + m[0].length,
      cells: mark ? cellsOf(words, mark, m.index) : null,
      divider: mark === "|" && DIVIDER.test(words),
    });
  }

  for (let i = 0; i < lines.length;) {
    if (!lines[i].cells) {
      keep(lines[i].start, lines[i].end);
      i += 1;
      continue;
    }
    let last = i;
    while (last < lines.length && lines[last].cells) last += 1;
    const table = lines.slice(i, last);
    const rows = table.filter((line) => !line.divider);
    // A first row without numbers names the columns, unless the table only has one row.
    const hasHeader = rows.length > 1 && (table[1]?.divider || rows[0].cells!.every((cell) => !/\d/.test(cell.words)));
    const header = hasHeader ? rows[0].cells! : [];
    for (const line of table) {
      if (!line.divider) writeRow(line.cells!, line === rows[0] ? [] : header);
      add("\n", line.end - 1);
    }
    i = last;
  }

  function writeRow(cells: Cell[], header: Cell[]) {
    const label = cells[0]?.words ?? "";
    cells.forEach((cell, column) => {
      if (!cell.words) return;
      const name = header[column]?.words ?? "";
      if (column === 0) {
        if (/\d/.test(label) && name && !/\d/.test(name)) add(`${name}: `, cell.start);
      } else if (isField(name)) add(`; ${name}: `, cell.start);
      else if (isField(label)) add(column === 1 ? ": " : `; ${label}: `, cell.start);
      else add(label ? "; " : "", cell.start);
      keep(cell.start, cell.end);
    });
  }

  const text = out.join("");
  return {
    text,
    original: (span) => {
      if (span.end <= span.start) return span;
      const start = from[span.start];
      const end = Math.max(from[span.end - 1] + 1, start + 1);
      return { start, end, quote: copy.slice(start, end) };
    },
  };
}

function cellsOf(line: string, mark: string, lineStart: number): Cell[] {
  const first = mark === "|" ? line.indexOf("|") + 1 : 0;
  const last = mark === "|" && line.trimEnd().endsWith("|") ? line.lastIndexOf("|") : line.length;
  const cells: Cell[] = [];
  let at = first;
  for (const part of line.slice(first, last).split(mark)) {
    const start = lineStart + at + (part.length - part.trimStart().length);
    const words = part.trim();
    cells.push({ start, end: start + words.length, words: words.replace(/\*\*|__/g, "") });
    at += part.length + 1;
  }
  return cells;
}
