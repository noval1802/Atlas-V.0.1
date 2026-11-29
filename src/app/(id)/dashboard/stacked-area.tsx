"use client";

import { useRef, useState } from "react";

const GRID = "color-mix(in oklab, var(--color-white) 14%, transparent)";
const AXIS_TEXT = "var(--text-secondary)";

/** Top of the y-axis: four equal steps of 1, 2 or 5 × 10ⁿ, so every gridline gets a whole-number label. */
/* Highlight changes ease out over half a second; reduced-motion users get the change without the movement. */
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const FADE: React.CSSProperties = { transition: `fill-opacity 0.5s ${EASE}, stroke-opacity 0.5s ${EASE}, stroke-width 0.5s ${EASE}, opacity 0.5s ${EASE}` };

export function niceMax(value: number): number {
  if (value <= 4) return 4;
  const raw = value / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((m) => m >= raw)!;
  return step * 4;
}

/** Axis label: thousands shortened as in the AG Charts example (1 500 → "1,5k"), keeping one decimal so ticks never repeat. */
export function axisLabel(value: number): string {
  return value >= 1000 ? `${(Math.round(value / 100) / 10).toLocaleString("id-ID")}k` : value.toLocaleString("id-ID");
}

/** Smooth path through points that never overshoots them (monotone cubic, Fritsch–Carlson), so a stack never dips below its layer. */
export function monotonePath(points: readonly [number, number][], move = true): string {
  const n = points.length;
  if (n === 0) return "";
  const start = `${move ? "M" : "L"}${points[0][0]},${points[0][1]}`;
  if (n === 1) return start;
  const dx: number[] = [], slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1][0] - points[i][0]);
    slope.push((points[i + 1][1] - points[i][1]) / dx[i]);
  }
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    if (slope[i - 1] * slope[i] <= 0) return 0;
    return (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / slope[i - 1] + (dx[i] + 2 * dx[i - 1]) / slope[i]);
  });
  let d = start;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[i + 1], h = dx[i] / 3;
    d += `C${x0 + h},${y0 + tangent[i] * h} ${x1 - h},${y1 - tangent[i + 1] * h} ${x1},${y1}`;
  }
  return d;
}

export type StackLayer = {
  key: string;
  name: string;
  color: string;
};

/** One day: each layer's value, null for a layer without a report that day. The whole day is null when no layer reported. */
export type StackDay = Record<string, number | null> | null;

/** Runs of consecutive days that have any report. */
function runs(values: readonly StackDay[]): number[][] {
  const out: number[][] = [];
  let run: number[] = [];
  values.forEach((v, i) => {
    if (v === null) { if (run.length) out.push(run); run = []; }
    else run.push(i);
  });
  if (run.length) out.push(run);
  return out;
}

/** Smooth stacked areas over days (AG Charts "stacked area" look): the first layer sits at the base.
    Shared hover readout, legend beside the plot (below on narrow screens), source note, and a table view. */
export function StackedArea({ labels, layers, values, unit, source }: { labels: string[]; layers: StackLayer[]; values: StackDay[]; unit: string; source: string }) {
  const [active, setActive] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const W = 600, H = 260, L = 46, R = 14, T = 14, B = 26;
  const v = (i: number, key: string) => values[i]?.[key] ?? 0;
  const totals = values.map((d, i) => (d ? layers.reduce((sum, l) => sum + v(i, l.key), 0) : 0));
  const max = niceMax(Math.max(0, ...totals));
  const last = labels.length - 1;
  const x = (i: number) => L + (last < 1 ? (W - L - R) / 2 : (i / last) * (W - L - R));
  const y = (n: number) => T + (1 - n / max) * (H - T - B);
  const every = Math.max(1, Math.ceil(labels.length / 8));
  /** Height of the stack up to and including layer `k` on day `i`. */
  const upTo = (i: number, k: number) => layers.slice(0, k + 1).reduce((sum, l) => sum + v(i, l.key), 0);

  function pick(clientX: number) {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || last < 1) return;
    const vx = ((clientX - box.left) / box.width) * W;
    setActive(Math.min(last, Math.max(0, Math.round(((vx - L) / (W - L - R)) * last))));
  }

  function key(event: React.KeyboardEvent) {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      setActive((i) => Math.min(last, Math.max(0, (i ?? (step > 0 ? -1 : last + 1)) + step)));
    } else if (event.key === "Escape") setActive(null);
  }

  const tipAt = active === null ? 0 : (x(active) / W) * 100;
  const tipOnLeft = tipAt > 55;
  const day = active === null ? null : values[active];
  const topFirst = [...layers].reverse(); // readouts list the top layer first, matching the picture
  // A chosen layer stays at full strength; the rest fade so it stands out.
  // Clicking a legend name highlights that layer and fades the rest; clicking it again shows all. Kept in the browser only.
  const [focus, setFocus] = useState<string | null>(null);
  const chosen = (l: StackLayer) => focus === l.key;
  const faded = (l: StackLayer) => focus !== null && !chosen(l);

  return (
    <figure className="flex flex-col gap-3 xl:flex-row xl:items-start">
      <div className="min-w-0 flex-1">
        <div className="relative">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="w-full touch-pan-y rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]"
            role="img"
            tabIndex={0}
            aria-label={`${layers.map((l) => l.name).join(", ")}: ${unit} per hari bertumpuk, ${labels[0]} sampai ${labels[last]}. Tekan panah kiri atau kanan untuk membaca tiap hari; semua angka ada di tabel di bawah grafik.`}
            onPointerMove={(e) => pick(e.clientX)}
            onPointerDown={(e) => pick(e.clientX)}
            onPointerLeave={(e) => { if (e.pointerType === "mouse") setActive(null); }}
            onKeyDown={key}
            onBlur={() => setActive(null)}
          >
            <text transform={`translate(12 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize="11" fontWeight="600" fill={AXIS_TEXT}>Total gempa</text>
            {[0, max / 4, max / 2, (max * 3) / 4, max].map((t) => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={GRID} strokeDasharray={t === 0 ? undefined : "2 2"} />
                <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={AXIS_TEXT}>{axisLabel(t)}</text>
              </g>
            ))}
            {labels.map((label, i) => (i % every === 0 || i === last ? (
              <text key={`${label}-${i}`} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill={AXIS_TEXT}>{label}</text>
            ) : null))}

            {runs(values).map((run) => {
              if (run.length === 1) {
                // A lone day has no neighbour to draw an area to: show it as a slim stacked column so it is not lost.
                const i = run[0];
                return layers.map((l, k) => {
                  const top = upTo(i, k), bottom = top - v(i, l.key);
                  if (top === bottom) return null;
                  return <rect key={`${i}-${l.key}`} x={x(i) - 4} y={y(top)} width={8} height={Math.max(1, y(bottom) - y(top))} fill={l.color} style={{ ...FADE, fillOpacity: faded(l) ? 0.15 : 0.85 }} className="motion-reduce:!transition-none" />;
                });
              }
              return layers.map((l, k) => {
                const top = run.map((i) => [x(i), y(upTo(i, k))] as [number, number]);
                const bottom = run.map((i) => [x(i), y(k === 0 ? 0 : upTo(i, k - 1))] as [number, number]).reverse();
                return (
                  <g key={`${run[0]}-${l.key}`}>
                    <path d={`${monotonePath(top)}${monotonePath(bottom, false)}Z`} fill={l.color} style={{ ...FADE, fillOpacity: faded(l) ? 0.12 : 0.7 }} className="motion-reduce:!transition-none" />
                    <path d={monotonePath(top)} fill="none" stroke={l.color} style={{ ...FADE, strokeWidth: chosen(l) ? 3 : 2, strokeOpacity: faded(l) ? 0.25 : 1 }} className="motion-reduce:!transition-none" />
                  </g>
                );
              });
            })}

            {values.map((d, i) => (d === null ? (
              <text key={`none-${i}`} x={x(i)} y={y(0) - 5} textAnchor="middle" fontSize="11" fill={AXIS_TEXT}>–</text>
            ) : null))}
            {active !== null && <line x1={x(active)} x2={x(active)} y1={T} y2={H - B} stroke="var(--text-heading)" strokeOpacity={0.6} strokeDasharray="3 3" />}
          </svg>

          {active !== null && (
            <div
              role="status"
              className={`pointer-events-none absolute top-4 z-10 min-w-52 rounded-md border border-white/15 bg-[var(--bg-secondary)] px-3 py-2 text-xs shadow-lg ${tipOnLeft ? "-ml-3 -translate-x-full" : "ml-3"}`}
              style={{ left: `${tipAt}%` }}
            >
              <p className="mb-1 font-semibold text-[var(--text-heading)]">{labels[active]}</p>
              {day === null ? (
                <p className="text-[var(--text-secondary)]">Tidak ada laporan tersimpan</p>
              ) : (
                <>
                  {topFirst.map((l) => (
                    <p key={l.key} className="flex items-center justify-between gap-3 text-[var(--text-secondary)]">
                      <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: l.color }} /><span className="truncate">{l.name}</span></span>
                      <span className="tabular-nums text-[var(--text-heading)]">{day[l.key] === null || day[l.key] === undefined ? "—" : day[l.key]!.toLocaleString("id-ID")}</span>
                    </p>
                  ))}
                  <p className="mt-1 flex justify-between gap-3 border-t border-white/10 pt-1 font-semibold text-[var(--text-heading)]">
                    <span>Total</span><span className="tabular-nums">{totals[active].toLocaleString("id-ID")} {unit}</span>
                  </p>
                </>
              )}
            </div>
          )}
        </div>
        <p className="mt-1 text-right text-[11px] italic text-[var(--text-secondary)]">{source}</p>
        <details className="mt-1 text-xs">
          <summary className="cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-heading)]">Lihat tabel angka</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left tabular-nums">
              <thead className="text-[var(--text-secondary)]">
                <tr><th scope="col" className="py-1 pr-3 font-medium">Hari</th>{topFirst.map((l) => <th key={l.key} scope="col" className="py-1 pr-3 text-right font-medium">{l.name}</th>)}<th scope="col" className="py-1 text-right font-medium">Total</th></tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {labels.map((label, i) => values[i] && (
                  <tr key={`${label}-${i}`}>
                    <th scope="row" className="py-1 pr-3 text-left font-normal text-[var(--text-secondary)]">{label}</th>
                    {topFirst.map((l) => <td key={l.key} className="py-1 pr-3 text-right text-[var(--text-heading)]">{values[i]![l.key] ?? "—"}</td>)}
                    <td className="py-1 text-right font-semibold text-[var(--text-heading)]">{totals[i]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>

      {/* Legend beside the plot on wide screens (below it otherwise, where the plot needs the width), top layer first like the stack. */}
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs xl:w-44 xl:shrink-0 xl:flex-col xl:flex-nowrap xl:self-center">
        {topFirst.map((l) => {
          const body = (<><span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm motion-reduce:!transition-none" style={{ ...FADE, background: l.color, opacity: faded(l) ? 0.3 : 0.85 }} /><span className="truncate">{l.name}</span></>);
          return (
            <li key={l.key} className="min-w-0">
              <button
                type="button"
                onClick={() => setFocus(chosen(l) ? null : l.key)}
                aria-pressed={chosen(l)}
                title={chosen(l) ? "Klik lagi untuk menampilkan semua gunung" : `Sorot ${l.name}`}
                className={`ops-row flex min-h-7 w-full items-center gap-2 rounded px-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--gold-primary)] motion-reduce:!transition-none ${chosen(l) ? "font-semibold text-[var(--gold-primary)]" : faded(l) ? "text-[var(--text-secondary)] opacity-50 hover:opacity-100" : "text-[var(--text-secondary)] hover:text-[var(--text-heading)]"}`}
                style={FADE}
              >
                {body}
              </button>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
