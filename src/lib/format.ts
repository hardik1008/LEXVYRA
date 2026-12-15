/** Locale- and timezone-aware formatting. Storage is UTC; display uses org preferences. */
export function formatDate(value: Date | string | null | undefined, opts: { locale?: string; timeZone?: string } = {}) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value.length === 10 ? `${value}T00:00:00Z` : value) : value;
  const dateOnly = typeof value === "string" && value.length === 10;
  return new Intl.DateTimeFormat(opts.locale ?? "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: dateOnly ? "UTC" : opts.timeZone ?? "UTC",
  }).format(d);
}

export function formatDateTime(value: Date | null | undefined, opts: { locale?: string; timeZone?: string } = {}) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(opts.locale ?? "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: opts.timeZone ?? "UTC",
    timeZoneName: "short",
  }).format(value);
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Whole days from today (UTC) to a YYYY-MM-DD date. Negative = overdue. */
export function daysUntil(isoDate: string, now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const [y, m, d] = isoDate.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - today) / 86_400_000);
}

export const humanize = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll("_", " ");

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
