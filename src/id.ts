/**
 * Random unique id. crypto.randomUUID only exists on HTTPS/localhost, and the
 * app may be opened over plain http on a local network while testing on a
 * phone, so fall back to getRandomValues there.
 */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
