/** Drafts the note a submitter gets, from the findings a reviewer confirmed. */
export function draftFeedback(
  findings: { quote: string | null; explanation: string; suggestion: string | null }[],
): string {
  if (findings.length === 0) return "";
  const items = findings.map((f, i) => `${i + 1}. ${f.explanation}${f.suggestion ? `\n   Fix: ${f.suggestion}` : ""}`);
  return `Please fix ${findings.length === 1 ? "this" : `these ${findings.length} things`} and send a new version:\n\n${items.join("\n\n")}`;
}
