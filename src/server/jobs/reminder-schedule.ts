/** Pure scheduling rules for obligation reminders. Dates are ISO yyyy-mm-dd in the organisation's time zone. */
const day = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;

export function localDate(now: Date, timeZone: string): string {
  // en-CA formats as yyyy-mm-dd.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * Remind once when the reminder window opens, once on the due date, then
 * weekly while overdue. Never more than once a day.
 */
export function shouldRemind(today: string, due: string, windowDays: number, lastReminded: string | null): boolean {
  const t = day(today), d = day(due);
  if (t < d - windowDays) return false;
  if (lastReminded === null) return true;
  const l = day(lastReminded);
  if (l >= t) return false;
  if (t >= d && l < d) return true;
  return t > d && t - l >= 7;
}

export function reminderText(title: string, today: string, due: string) {
  const diff = day(due) - day(today);
  return diff > 0 ? `due in ${diff} day${diff === 1 ? "" : "s"} (${due})` : diff === 0 ? `due today (${due})` : `overdue by ${-diff} day${diff === -1 ? "" : "s"} (was due ${due})`;
}
