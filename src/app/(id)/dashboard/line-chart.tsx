"use client";

import { useRef, useState } from "react";
import Link from "next/link";

const GRID = "color-mix(in oklab, var(--color-white) 9%, transparent)";
const AXIS_TEXT = "var(--text-secondary)";

export type ChartSeries = {
  name: string;
  color: string;
  /** null = no report for that point: the line breaks there instead of dropping to zero. */
  values: (number | null)[];
  /** Legend entry becomes a link, e.g. to open this series' detail. */
  href?: string;
  current?: boolean;
};

function niceMax(value: number): number {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / step) * step;
}

/* One shape per series, so lines stay apart without relying on colour (as in a printed chart). */
const SHAPES = ["circle", "diamond", "square", "triangle", "triangle-down", "cross"] as const;
type Shape = (typeof SHAPES)[number];

function Marker({ shape, cx, cy, r, color }: { shape: Shape; cx: number; cy: number; r: number; color: string }) {
  const common = { fill: color, stroke: "var(--bg-primary)", strokeWidth: 1.5 };
  if (shape === "circle") return <circle cx={cx} cy={cy} r={r} {...common} />;
  if (shape === "square") return <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} {...common} />;
  if (shape === "diamond") return <polygon points={`${cx},${cy - r * 1.3} ${cx + r * 1.3},${cy} ${cx},${cy + r * 1.3} ${cx - r * 1.3},${cy}`} {...common} />;
  if (shape === "triangle") return <polygon points={`${cx},${cy - r * 1.3} ${cx + r * 1.2},${cy + r} ${cx - r * 1.2},${cy + r}`} {...common} />;
  if (shape === "triangle-down") return <polygon points={`${cx},${cy + r * 1.3} ${cx + r * 1.2},${cy - r} ${cx - r * 1.2},${cy - r}`} {...common} />;
  const d = r * 1.1;
  return <path d={`M${cx - d},${cy - d}L${cx + d},${cy + d}M${cx + d},${cy - d}L${cx - d},${cy + d}`} stroke={color} strokeWidth={2.5} />;
}

function LegendMark({ shape, color }: { shape: Shape; color: string }) {
  return (
    <svg viewBox="0 0 22 12" className="h-3 w-5 shrink-0" aria-hidden="true">
      <line x1="0" x2="22" y1="6" y2="6" stroke={color} strokeWidth="2" />
      <Marker shape={shape} cx={11} cy={6} r={3.5} color={color} />
    </svg>
  );
}

/** Runs of consecutive points that have a value; each becomes its own polyline. */
function segments(values: (number | null)[]): [number, number][][] {
  const out: [number, number][][] = [];
  let run: [number, number][] = [];
  values.forEach((v, i) => {
    if (v === null) { if (run.length) out.push(run); run = []; }
    else run.push([i, v]);
  });
  if (run.length) out.push(run);
  return out;
}

/** Line chart over time with a crosshair: hover, touch, or arrow keys pick a point and show every series' value. One y-axis.
    `legend="right"` puts the series names beside the plot (below it on narrow screens). */
export function LineChart({
  labels,
  series,
  unit,
  period = "hari",
  legend = "top",
  yLabel,
}: {
  labels: string[];
  series: ChartSeries[];
  unit: string;
  period?: string;
  legend?: "top" | "right";
  yLabel?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const endLabels = legend === "top" && series.length > 1;
  const W = 600, H = 240, L = yLabel ? 46 : 34, R = endLabels ? 74 : 14, T = 12, B = 26;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values.filter((v): v is number => v !== null))));
  const x = (i: number) => L + (labels.length < 2 ? (W - L - R) / 2 : (i / (labels.length - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const every = Math.max(1, Math.ceil(labels.length / 7));
  const last = labels.length - 1;
  const shapeOf = (i: number): Shape => (series.length > 1 ? SHAPES[i % SHAPES.length] : "circle");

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

  const lastValue = (s: ChartSeries) => [...s.values].reverse().find((v): v is number => v !== null) ?? 0;
  const tipLeft = active === null ? 0 : (x(active) / W) * 100;

  const legendList = (
    <ul className={legend === "right" ? "flex flex-wrap gap-x-4 gap-y-1.5 text-xs md:w-44 md:shrink-0 md:flex-col md:flex-nowrap md:self-center" : "mb-2 flex flex-wrap gap-4 text-xs"}>
      {series.map((s, i) => {
        const body = (
          <>
            <LegendMark shape={shapeOf(i)} color={s.color} />
            <span className="truncate">{s.name}</span>
          </>
        );
        return (
          <li key={s.name} className="min-w-0">
            {s.href ? (
              <Link href={s.href} scroll={false} aria-current={s.current ? "true" : undefined} title={`Lihat rincian ${s.name}`}
                className={`ops-row flex min-h-7 items-center gap-2 rounded px-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--gold-primary)] ${s.current ? "font-semibold text-[var(--gold-primary)]" : "text-[var(--text-secondary)] hover:text-[var(--text-heading)]"}`}>
                {body}
              </Link>
            ) : (
              <span className="flex items-center gap-2 text-[var(--text-secondary)]">{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <figure className={legend === "right" ? "flex flex-col gap-3 md:flex-row md:items-start" : ""}>
      {series.length > 1 && legend === "top" && legendList}
      <div className="relative min-w-0 flex-1">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full touch-pan-y rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]"
          role="img"
          tabIndex={0}
          aria-label={`${series.map((s) => s.name).join(", ")} per ${period}, ${labels[0]} sampai ${labels[last]}. Tekan panah kiri atau kanan untuk membaca tiap titik.`}
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setActive(null); }}
          onKeyDown={key}
          onBlur={() => setActive(null)}
        >
          {yLabel && (
            <text transform={`translate(12 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize="11" fontWeight="600" fill={AXIS_TEXT}>{yLabel}</text>
          )}
          {[0, max / 4, max / 2, (max * 3) / 4, max].map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={GRID} />
              <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={AXIS_TEXT}>{Number.isInteger(t) ? t.toLocaleString("id-ID") : ""}</text>
            </g>
          ))}
          {labels.map((label, i) => i % every === 0 || i === last ? (
            <text key={`${label}-${i}`} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill={AXIS_TEXT}>{label}</text>
          ) : null)}
          {active !== null && <line x1={x(active)} x2={x(active)} y1={T} y2={H - B} stroke="var(--text-secondary)" strokeDasharray="3 3" />}
          {series.map((s, si) => (
            <g key={s.name}>
              {segments(s.values).map((run, k) => (
                <polyline key={k} points={run.map(([i, v]) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
              ))}
              {s.values.map((v, i) => (v === null ? null : (
                <Marker key={i} shape={shapeOf(si)} cx={x(i)} cy={y(v)} r={active === i ? 5 : 3.5} color={s.color} />
              )))}
              {endLabels && (
                <text x={W - R + 8} y={y(lastValue(s)) + 4} fontSize="11" fill="var(--text-heading)">{s.name}</text>
              )}
            </g>
          ))}
        </svg>
        {active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-6 z-10 min-w-36 -translate-x-1/2 rounded-md border border-white/15 bg-[var(--bg-secondary)] px-3 py-2 text-xs shadow-lg"
            style={{ left: `clamp(4.5rem, ${tipLeft}%, calc(100% - 4.5rem))` }}
          >
            <p className="font-semibold text-[var(--text-heading)]">{labels[active]}</p>
            {series.map((s, si) => (
              <p key={s.name} className="flex items-center justify-between gap-3 text-[var(--text-secondary)]">
                <span className="flex min-w-0 items-center gap-1.5"><LegendMark shape={shapeOf(si)} color={s.color} /><span className="truncate">{s.name}</span></span>
                <span className="tabular-nums text-[var(--text-heading)]">{s.values[active] === null ? "—" : `${(s.values[active] ?? 0).toLocaleString("id-ID")} ${unit}`}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      {series.length > 0 && legend === "right" && legendList}
    </figure>
  );
}
