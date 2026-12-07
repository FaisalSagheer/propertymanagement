/**
 * Escapes user text so it is matched literally inside a RegExp / `$regex`.
 * Without this, input like `[` throws (a 500) and `(a+)+$` can hang the
 * database (ReDoS). Always wrap user search text with it.
 */
export function escapeRegex(input: unknown): string {
  return String(input ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
