/** Normalize item and quest-objective names for case/punctuation-insensitive matching. */
export function normalizeItemName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
