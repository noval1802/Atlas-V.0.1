import Link from "next/link";
import { LinkPending } from "./link-pending";

/* Plain SVG/HTML charts for the dashboard: few enough that a chart library would cost more than it saves.
   Colors: series blue/orange from --series-1/2 (validated on both day and night --bg-primary), status green/amber/red only for situation state.
   shortcut: hover is the native <title> tooltip per mark, no crosshair; upgrade if people need exact multi-series readouts. */

// Fallbacks are the night-mode values, so a chart never loses its colours if the stylesheet lags behind.
export const SERIES = [
  "var(--series-1, #338ced)", "var(--series-2, #e76624)", "var(--series-3, #00a888)",
  "var(--series-4, #d28e05)", "var(--series-5, #e24d8b)", "var(--series-6, #0aac23)",
] as const;
export const STATUS = { KONDUSIF: "#0aac23", WASPADA: "#fbb315", SIAGA: "#dc3c3d" } as const;

const GRID = "color-mix(in oklab, var(--color-white) 9%, transparent)";

export function Panel({ title, note, children, className = "" }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4 ${className}`}>
      <h2 className="text-sm font-semibold text-[var(--text-heading)]">{title}</h2>
      {note && <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Sparkline({ values, color = SERIES[0] }: { values: number[]; color?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - (v / max) * 26}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="mt-2 h-8 w-full" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export function StatTile({ label, value, tone, trend, hint }: { label: string; value: number | string; tone?: string; trend?: number[]; hint?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[var(--bg-primary)] p-4">
      <p className="text-xs text-[var(--text-secondary)]">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums" style={{ color: tone ?? "var(--text-heading)" }}>
        {typeof value === "number" ? value.toLocaleString("id-ID") : value}
      </p>
      {hint && <p className="text-xs text-[var(--text-secondary)]">{hint}</p>}
      {trend && <Sparkline values={trend} />}
    </div>
  );
}

/** Ranked horizontal bars with the name and value as text, so color carries nothing on its own. With `href`, each row is a link (filter). */
export function BarList({ data, unit, color = SERIES[0], selected }: { data: { label: string; count: number; href?: string }[]; unit: string; color?: string; selected?: string | null }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  if (!data.length) return <p className="text-sm text-[var(--text-secondary)]">Belum ada data.</p>;
  return (
    <ul className="grid gap-2 text-xs">
      {data.map((d) => (
        <li key={d.label}>
          <Row href={d.href} current={selected === d.label} title={`${d.label}: ${d.count} ${unit}`}>
            <span className={`truncate ${selected === d.label ? "font-semibold text-[var(--gold-primary)]" : "text-[var(--text-secondary)]"}`}>{d.label}</span>
            <span className="h-3 rounded-r" style={{ width: `${Math.max(1, (d.count / max) * 100)}%`, background: d.count ? color : GRID, opacity: selected && selected !== d.label ? 0.45 : 1 }} />
            <span className="tabular-nums text-[var(--text-heading)]">{d.count.toLocaleString("id-ID")}</span>
          </Row>
        </li>
      ))}
    </ul>
  );
}

function Row({ href, current, title, children }: { href?: string; current: boolean; title: string; children: React.ReactNode }) {
  const grid = "grid grid-cols-[minmax(0,9rem)_1fr_auto_0.5rem] items-center gap-3 rounded px-1 py-1";
  if (!href) return <div className={grid} title={title}>{children}</div>;
  return (
    <Link href={href} scroll={false} aria-current={current ? "true" : undefined} title={title}
      className={`${grid} ops-row hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--gold-primary)] ${current ? "bg-white/5" : ""}`}>
      {children}
      <LinkPending />
    </Link>
  );
}

/** One bar split by situation state; every segment also named with its count below. */
export function StatusBar({ counts }: { counts: { KONDUSIF: number; WASPADA: number; SIAGA: number } }) {
  const total = counts.KONDUSIF + counts.WASPADA + counts.SIAGA;
  const entries = (Object.keys(STATUS) as (keyof typeof STATUS)[]).map((key) => ({ key, count: counts[key] }));
  return (
    <div>
      <div className="flex h-5 gap-[2px] overflow-hidden rounded" role="img" aria-label={entries.map((e) => `${e.key} ${e.count}`).join(", ")}>
        {total === 0 ? <span className="flex-1" style={{ background: GRID }} /> : entries.filter((e) => e.count).map((e) => (
          <span key={e.key} style={{ flexGrow: e.count, background: STATUS[e.key] }} title={`${e.key}: ${e.count}`} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-3 gap-2 text-xs">
        {entries.map((e) => (
          <li key={e.key}>
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS[e.key] }} />{e.key}</span>
            <span className="text-xl font-semibold tabular-nums text-[var(--text-heading)]">{e.count}</span>
            <span className="ml-1 text-[var(--text-secondary)]">{total ? Math.round((e.count / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
