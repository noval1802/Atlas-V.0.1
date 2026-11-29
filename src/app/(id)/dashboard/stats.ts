const WIB_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar day in WIB, as YYYY-MM-DD. Operators read days in WIB, not UTC. */
export function wibDay(time: number): string {
  return new Date(time + WIB_MS).toISOString().slice(0, 10);
}

/** One bucket per WIB day for the last `days` days, oldest first, today included. */
export function countByDay(times: readonly number[], now: number, days: number): { day: string; label: string; count: number }[] {
  const buckets = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) buckets.set(wibDay(now - i * DAY_MS), 0);
  for (const time of times) {
    const key = wibDay(time);
    if (buckets.has(key)) buckets.set(key, buckets.get(key)! + 1);
  }
  return [...buckets].map(([day, count]) => ({ day, label: `${day.slice(8, 10)}/${day.slice(5, 7)}`, count }));
}

export const RANGES = [7, 14, 30] as const;
export type Range = (typeof RANGES)[number];

/** `?hari=` from the URL; anything else falls back to 14 days. */
export function parseRange(value: string | string[] | undefined): Range {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return (RANGES as readonly number[]).includes(n) ? (n as Range) : 14;
}

/** `?unit=` from the URL, kept only when it names a Kotamaops this user may see. */
export function parseUnit(value: string | string[] | undefined, codes: readonly string[]): string | null {
  const code = Array.isArray(value) ? value[0] : value;
  return code && codes.includes(code) ? code : null;
}

/** Dashboard URL with the given filters; the default range and empty filters stay out of the URL. */
export function dashboardHref(range: Range, unit: string | null): string {
  const params = new URLSearchParams();
  if (range !== 14) params.set("hari", String(range));
  if (unit) params.set("unit", unit);
  const query = params.toString();
  return query ? `/dashboard?${query}` : "/dashboard";
}

/** Total earthquakes per volcano per WIB day; null on days with no stored report (unknown, not zero). */
export function dailyVolcanoTotals(
  rows: readonly { code: string; periodStart: Date; counts: Record<string, number> }[],
  now: number,
  days: number,
): { labels: string[]; byCode: Map<string, (number | null)[]> } {
  const buckets = countByDay([], now, days);
  const index = new Map(buckets.map((b, i) => [b.day, i]));
  const byCode = new Map<string, (number | null)[]>();
  for (const row of rows) {
    const i = index.get(wibDay(row.periodStart.getTime()));
    if (i === undefined) continue;
    const values = byCode.get(row.code) ?? byCode.set(row.code, buckets.map(() => null)).get(row.code)!;
    const total = Object.values(row.counts).reduce((sum, n) => sum + n, 0);
    values[i] = (values[i] ?? 0) + total;
  }
  return { labels: buckets.map((b) => b.label), byCode };
}

/** Which volcanoes get a line: every Level III–IV, then the busiest Level II, at most `limit`. */
export function pickVolcanoLines(
  volcanoes: readonly { code: string; level: number }[],
  byCode: Map<string, (number | null)[]>,
  limit: number,
): string[] {
  const total = (code: string) => (byCode.get(code) ?? []).reduce<number>((sum, v) => sum + (v ?? 0), 0);
  return [...volcanoes]
    .filter((v) => byCode.has(v.code))
    .sort((a, b) => Number(b.level >= 3) - Number(a.level >= 3) || total(b.code) - total(a.code) || a.code.localeCompare(b.code))
    .slice(0, limit)
    .map((v) => v.code);
}

/** Per day, each chosen volcano's total for a stacked chart; a day where none of them reported is null (a gap, not zero). */
export function stackDays(byCode: Map<string, (number | null)[]>, codes: readonly string[], days: number): (Record<string, number | null> | null)[] {
  return Array.from({ length: days }, (_, i) => {
    const day = Object.fromEntries(codes.map((code) => [code, byCode.get(code)?.[i] ?? null]));
    return Object.values(day).some((n) => n !== null) ? day : null;
  });
}
