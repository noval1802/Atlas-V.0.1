/* Seismic history for the dashboard. MAGMA only links the latest report per volcano,
   so each 6-hour period is saved here as it appears. Only Level II and above: those are
   the ones worth watching, and it keeps the load on MAGMA to ~30 pages per round. */
import { loadReport, loadVolcanoes, parseSeismicCounts, reportPeriodStart } from '@/lib/magma';
import { opsDb } from '@/lib/ops/db';

const EVERY_MS = 30 * 60_000;
const PARALLEL = 3;

let running: Promise<number> | null = null;

/** Save the latest period of every Level II+ volcano. Returns how many rows were new. */
async function collect(): Promise<number> {
  const watched = (await loadVolcanoes()).filter((v) => v.level >= 2);
  const rows: { code: string; name: string; level: number; periodStart: Date; counts: Record<string, number> }[] = [];
  const queue = [...watched];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let v = queue.shift(); v; v = queue.shift()) {
      try {
        const found = await loadReport(v.code);
        if (!found) continue;
        const periodStart = reportPeriodStart(found.report.title);
        const section = found.report.sections.find((s) => /kegempaan/i.test(s.heading));
        if (!periodStart || !section) continue;
        rows.push({ code: v.code, name: v.name, level: v.level, periodStart, counts: parseSeismicCounts(section.lines) });
      } catch {
        /* one volcano's report failing must not stop the others */
      }
    }
  }));
  if (!rows.length) return 0;
  const { count } = await opsDb().volcanoSeismic.createMany({ data: rows, skipDuplicates: true });
  return count;
}

/** Run one round, or join the one already running. Never throws. */
export function collectSeismicSoon(): Promise<number> {
  if (running) return running;
  running = collect()
    .catch((error) => { console.warn('[ATLAS] Volcano seismic collection failed:', error); return 0; })
    .finally(() => { running = null; });
  return running;
}

let recorderStarted = false;

/** Called once at server start (src/instrumentation.ts): record every 30 minutes whether or not anyone has the dashboard open.
    Reports change every 6 hours (Level III–IV) or daily (Level II), so a 30-minute round never misses a period while the server runs. */
export function startSeismicRecorder(): void {
  if (recorderStarted || process.env.VITEST) return;
  recorderStarted = true;
  console.log('[ATLAS] Volcano seismic recorder started: every 30 minutes');
  const tick = () => {
    void collectSeismicSoon().then((saved) => {
      if (saved) console.log(`[ATLAS] Volcano seismic: ${saved} new report period(s) saved`);
    });
  };
  setTimeout(tick, 30_000).unref?.(); // let the server finish starting first
  setInterval(tick, EVERY_MS).unref?.();
}
