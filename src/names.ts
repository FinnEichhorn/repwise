/** Trims and collapses runs of whitespace: "  bench   press " -> "bench press". */
export function cleanName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** Key that treats "Bench Press" and "bench press " as the same exercise. */
export function nameKey(raw: string): string {
  return cleanName(raw).toLocaleLowerCase();
}

export const MAX_NAME_LENGTH = 60;

/** Returns an error message, or null if the name is usable. */
export function validateName(raw: string): string | null {
  const name = cleanName(raw);
  if (!name) return 'Enter a name for the exercise.';
  if (name.length > MAX_NAME_LENGTH) return `Keep the name under ${MAX_NAME_LENGTH} characters.`;
  return null;
}
