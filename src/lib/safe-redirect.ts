/** Only allow same-origin relative paths as post-auth redirects (prevents open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/home"): string {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\r\n]/.test(next)) return fallback;
  return next;
}
