/** Group→project link code: `OBRA-` + 6 unambiguous characters (no I, O, 0, 1). */
export const LINK_CODE_PATTERN = /\bOBRA-([A-HJ-NP-Z2-9]{6})\b/i;

/** Extracts the link code from a message (case-insensitive), normalized to uppercase. */
export function extractLinkCode(text: string | null): string | null {
  if (!text) return null;
  const match = LINK_CODE_PATTERN.exec(text);
  return match?.[1] ? `OBRA-${match[1].toUpperCase()}` : null;
}
