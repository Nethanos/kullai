/** The project's reference time zone for relative dates and display. */
export const PROJECT_TIMEZONE = "America/Sao_Paulo";

const isoDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: PROJECT_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Local date (YYYY-MM-DD) in the project's time zone. */
export function localDate(instant: Date): string {
  return isoDateFormatter.format(instant);
}

/** Difference in days between two `YYYY-MM-DD` dates (b - a). */
export function daysBetween(a: string, b: string): number {
  const toUtc = (value: string) => Date.parse(`${value}T00:00:00Z`);
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** Groups records (already in descending order) by the local day of `created_at`. */
export function groupByDay<T extends { created_at: string }>(items: readonly T[]): Array<{ day: string; items: T[] }> {
  const groups: Array<{ day: string; items: T[] }> = [];
  for (const item of items) {
    const day = localDate(new Date(item.created_at));
    const last = groups.at(-1);
    if (last && last.day === day) {
      last.items.push(item);
    } else {
      groups.push({ day, items: [item] });
    }
  }
  return groups;
}
