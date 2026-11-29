import Link from "next/link";
import { redirect } from "next/navigation";
import { canManageUsers, situationWhere } from "@/lib/ops/access";
import { currentUser } from "@/lib/ops/current-user";
import { opsDb } from "@/lib/ops/db";
import { formatWib, situationTotals } from "@/lib/ops/operator-view";
import { OpsShell } from "@/components/ops/ops-shell";
import { loadVolcanoes, type Volcano } from "@/lib/magma";
import { FeedStatus } from "./feed-status";
import { AutoRefresh } from "./auto-refresh";
import { BarList, Panel, SERIES, StatTile, StatusBar, STATUS } from "./charts";
import { StackedArea } from "./stacked-area";
import { LineChart } from "./line-chart";
import { LinkPending } from "./link-pending";
import { countByDay, dailyVolcanoTotals, dashboardHref, parseRange, parseUnit, pickVolcanoLines, RANGES, stackDays } from "./stats";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

async function volcanoesOrNull(): Promise<Volcano[] | null> {
  try {
    return await Promise.race([loadVolcanoes(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 4_000))]);
  } catch {
    return null;
  }
}

/* PVMBG activity levels. Normal stays neutral; colour only for the levels that ask for attention. */
const LEVELS = [
  { level: 1, name: "Normal", swatch: "#0aac23", tone: undefined },
  { level: 2, name: "Waspada", swatch: "#fbb315", tone: undefined },
  { level: 3, name: "Siaga", swatch: "#f18a59", tone: "var(--alert-orange)" },
  { level: 4, name: "Awas", swatch: "#dc3c3d", tone: "var(--alert-red)" },
] as const;
const levelOf = (n: number) => LEVELS[Math.min(4, Math.max(1, n)) - 1];

/** Statistics over everything ATLAS holds: Kotamaops situations, their history, live feeds, volcanoes, and (for admins) accounts. */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect("/masuk?next=/dashboard");
  const scope = situationWhere(user.role, user.kotamaopsId);
  const admin = canManageUsers(user.role);
  // Server component, force-dynamic: it renders once per request, so "now" is that request's time.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const params = await searchParams;
  const TREND_DAYS = parseRange(params.hari);
  const trendSince = new Date(now - TREND_DAYS * DAY_MS);

  const rows = await opsDb().situation.findMany({ where: scope, include: { kotamaops: true } });
  // The unit filter is checked against the rows this user may see, so a hand-typed code cannot widen the scope.
  const unit = parseUnit(params.unit, rows.map((r) => r.kotamaops.code));
  const unitRow = unit ? rows.find((r) => r.kotamaops.code === unit) ?? null : null;
  const historyScope = unitRow ? { kotamaopsId: unitRow.kotamaopsId } : scope;

  // Seismic history is recorded by the server every 30 minutes (src/instrumentation.ts); this page only reads it.
  const volcanoes = await volcanoesOrNull();
  const watched = (volcanoes ?? []).filter((v) => v.level >= 2).sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));

  const [history, recent, accounts, logins] = await Promise.all([
    opsDb().situationRevision.findMany({ where: { ...historyScope, createdAt: { gte: trendSince } }, select: { createdAt: true } }),
    opsDb().situationRevision.findMany({
      where: historyScope,
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { kotamaops: { select: { code: true, name: true } }, editor: { select: { name: true } } },
    }),
    admin ? opsDb().user.groupBy({ by: ["accountStatus"], _count: { _all: true } }) : [],
    admin
      ? opsDb().authAudit.findMany({
          where: { createdAt: { gte: trendSince }, action: { in: ["login_success", "login_failure"] } },
          select: { createdAt: true, action: true },
        })
      : [],
  ]);
  const allSeismic = watched.length
    ? await opsDb().volcanoSeismic.findMany({ where: { code: { in: watched.map((v) => v.code) }, periodStart: { gte: trendSince } }, orderBy: { periodStart: "asc" } })
    : [];
  const daily = dailyVolcanoTotals(allSeismic.map((row) => ({ code: row.code, periodStart: row.periodStart, counts: row.counts as Record<string, number> })), now, TREND_DAYS);
  const stackCodes = pickVolcanoLines(watched, daily.byCode, SERIES.length);
  const volcanoLayers = stackCodes.map((code, i) => {
    const v = watched.find((w) => w.code === code)!;
    return { key: code, name: v.name, color: SERIES[i] };
  });
  const volcanoStack = stackDays(daily.byCode, stackCodes, daily.labels.length);
  const levelCount = (n: number) => (volcanoes ?? []).filter((v) => v.level === n).length;
  const alertVolcanoes = (volcanoes ?? []).filter((v) => v.level >= 3 || v.erupting || v.vona).sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));

  const totals = situationTotals(rows.map((row) => ({
    id: row.id,
    code: row.kotamaops.code,
    name: row.kotamaops.name,
    region: row.kotamaops.region,
    location: row.kotamaops.location,
    status: row.status,
    personnel: row.personnel,
    deployed: row.deployed,
    incidentCount: row.incidentCount,
    updatedAt: row.updatedAt.toISOString(),
  })));
  const personnel = rows.reduce((sum, row) => sum + row.personnel, 0);
  const updates = countByDay(history.map((r) => r.createdAt.getTime()), now, TREND_DAYS);
  const incidentsByUnit = rows
    .map((row) => ({ label: row.kotamaops.code, count: row.incidentCount, href: dashboardHref(TREND_DAYS, unit === row.kotamaops.code ? null : row.kotamaops.code) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
  const matra = (["AD", "AL", "AU"] as const).map((m) => ({ label: m, count: rows.filter((r) => r.kotamaops.matra === m).length }));
  const accountCount = (status: string) => accounts.find((a) => a.accountStatus === status)?._count._all ?? 0;
  const loginDays = (action: string) => countByDay(logins.filter((l) => l.action === action).map((l) => l.createdAt.getTime()), now, TREND_DAYS);
  const loginOk = loginDays("login_success");
  const loginFail = loginDays("login_failure");

  return (
    <OpsShell title="Dashboard" subtitle="Statistik seluruh data ATLAS" role={user.role} user={{ name: user.name, role: user.role }}>
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Rentang waktu tren" className="flex items-center gap-1 rounded-lg border border-white/10 bg-[var(--bg-primary)] p-1 text-xs">
            {RANGES.map((days) => (
              <Link key={days} href={dashboardHref(days, unit)} scroll={false} aria-current={days === TREND_DAYS ? "page" : undefined}
                className={`ops-btn inline-flex min-h-9 items-center gap-1.5 rounded px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--gold-primary)] ${days === TREND_DAYS ? "bg-[var(--gold-primary)] font-semibold text-[var(--on-gold)]" : "text-[var(--text-secondary)] hover:bg-white/5"}`}>
                {days} hari
                <LinkPending />
              </Link>
            ))}
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            {unit && (
              <Link href={dashboardHref(TREND_DAYS, null)} scroll={false} className="ops-btn inline-flex min-h-9 items-center gap-2 rounded border border-[var(--gold-primary)] px-3 text-xs text-[var(--gold-primary)] hover:bg-white/5">
                Filter: {unit} <span aria-hidden="true">×</span><span className="sr-only">hapus filter</span>
                <LinkPending />
              </Link>
            )}
            <AutoRefresh />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          <StatTile label="Kotamaops" value={totals.units} hint={matra.map((m) => `${m.label} ${m.count}`).join(" · ")} />
          <StatTile label="Siaga" value={totals.siaga} tone={totals.siaga ? "var(--alert-red)" : undefined} hint="satuan berstatus siaga" />
          <StatTile label="Waspada" value={totals.waspada} tone={totals.waspada ? "var(--alert-orange)" : undefined} hint="satuan berstatus waspada" />
          <StatTile label="Kejadian tercatat" value={totals.incidentStored} hint="total semua Kotamaops" />
          <StatTile label="Personel dikerahkan" value={totals.deployed} hint={personnel ? `${Math.round((totals.deployed / personnel) * 100)}% dari ${personnel.toLocaleString("id-ID")} personel` : "belum ada data personel"} />
          <StatTile label="Pembaruan situasi" value={updates[updates.length - 1]?.count ?? 0} hint={`hari ini · tren ${TREND_DAYS} hari`} trend={updates.map((d) => d.count)} />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="Sebaran status Kotamaops" note={totals.latestUpdate ? `Pembaruan terakhir ${formatWib(totals.latestUpdate)}` : "Belum ada pembaruan"}>
            <StatusBar counts={{ KONDUSIF: totals.kondusif, WASPADA: totals.waspada, SIAGA: totals.siaga }} />
          </Panel>
          <Panel title={unit ? `Pembaruan situasi ${unit} per hari` : "Pembaruan situasi per hari"} note={`${TREND_DAYS} hari terakhir, WIB · arahkan kursor atau gunakan tombol panah untuk membaca nilai`} className="lg:col-span-2">
            <LineChart labels={updates.map((d) => d.label)} series={[{ name: "Pembaruan", color: SERIES[0], values: updates.map((d) => d.count) }]} unit="pembaruan" />
          </Panel>
        </div>

        <div className="grid gap-4">
          <Panel title="Kejadian per Kotamaops" note="10 terbanyak · klik satu Kotamaops untuk memfilter tren dan riwayat">
            <BarList data={incidentsByUnit} unit="kejadian" selected={unit} />
            {unitRow && (
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 text-xs sm:grid-cols-4">
                <div className="col-span-2 sm:col-span-4">
                  <dt className="sr-only">Kotamaops</dt>
                  <dd className="text-sm font-semibold text-[var(--text-heading)]">{unitRow.kotamaops.code} · {unitRow.kotamaops.name}</dd>
                  <dd className="text-[var(--text-secondary)]">{unitRow.kotamaops.region} · {unitRow.kotamaops.location}</dd>
                </div>
                <div><dt className="text-[var(--text-secondary)]">Status</dt><dd className="flex items-center gap-1.5 font-semibold text-[var(--text-heading)]"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS[unitRow.status] }} />{unitRow.status}</dd></div>
                <div><dt className="text-[var(--text-secondary)]">Personel</dt><dd className="font-semibold tabular-nums text-[var(--text-heading)]">{unitRow.personnel.toLocaleString("id-ID")}</dd></div>
                <div><dt className="text-[var(--text-secondary)]">Dikerahkan</dt><dd className="font-semibold tabular-nums text-[var(--text-heading)]">{unitRow.deployed.toLocaleString("id-ID")}</dd></div>
                <div><dt className="text-[var(--text-secondary)]">Diperbarui</dt><dd className="font-semibold text-[var(--text-heading)]">{formatWib(unitRow.updatedAt.toISOString())}</dd></div>
                {unitRow.note && <div className="col-span-2 sm:col-span-4"><dt className="text-[var(--text-secondary)]">Catatan</dt><dd className="whitespace-pre-line text-[var(--text-primary)]">{unitRow.note}</dd></div>}
              </dl>
            )}
          </Panel>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="Tingkat aktivitas gunung api" note={volcanoes ? `PVMBG · ${volcanoes.length} gunung api dipantau` : "MAGMA belum menjawab, coba muat ulang"}>
            <div className="grid grid-cols-2 gap-3">
              {LEVELS.map((l) => (
                <div key={l.level} className="rounded-lg border border-white/10 bg-[var(--bg-secondary)] p-3">
                  <p className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: l.swatch }} />Level {"I".repeat(l.level).replace("IIII", "IV")} · {l.name}</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums" style={{ color: levelCount(l.level) && l.tone ? l.tone : "var(--text-heading)" }}>{levelCount(l.level)}</p>
                </div>
              ))}
            </div>
            <h3 className="mt-4 text-xs font-semibold text-[var(--text-heading)]">Perlu perhatian</h3>
            {alertVolcanoes.length === 0 ? (
              <p className="mt-1 text-xs text-[var(--text-secondary)]">Tidak ada gunung api Level III–IV, erupsi, atau VONA.</p>
            ) : (
              <ul className="mt-1 divide-y divide-white/10 text-xs">
                {alertVolcanoes.map((v) => (
                  <li key={v.code} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate text-[var(--text-heading)]">{v.name}<span className="text-[var(--text-secondary)]"> · {v.province}</span></span>
                    <span className="flex shrink-0 items-center gap-1.5 text-[var(--text-secondary)]">
                      <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ background: levelOf(v.level).swatch }} />{levelOf(v.level).name}
                      {v.erupting && <span className="rounded border border-[var(--alert-red)] px-1 text-[var(--alert-red)]">Erupsi</span>}
                      {v.vona && <span className="rounded border border-[var(--alert-orange)] px-1 text-[var(--alert-orange)]">VONA</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Total gempa per gunung api"
            note={`Jumlah semua jenis gempa per hari (WIB), bertumpuk per gunung, ${TREND_DAYS} hari terakhir · Level III–IV ditambah Level II tersibuk · klik nama gunung untuk menyorotnya`}
            className="lg:col-span-2"
          >
            {volcanoLayers.length === 0 ? (
              <p className="rounded-lg bg-[var(--bg-secondary)] px-4 py-6 text-sm text-[var(--text-secondary)]">Riwayat kegempaan mulai dikumpulkan dari laporan MAGMA. Grafik muncul setelah laporan tersimpan.</p>
            ) : (
              <StackedArea labels={daily.labels} layers={volcanoLayers} values={volcanoStack} unit="gempa" source="Sumber: MAGMA Indonesia (PVMBG)" />
            )}
          </Panel>
        </div>

        <Panel title="Sumber data langsung" note="Diperbarui tiap menit">
          <FeedStatus />
        </Panel>

        <div className={`grid gap-4 ${admin ? "lg:grid-cols-3" : ""}`}>
          {admin && (
            <Panel title="Aktivitas masuk per hari" note={`${TREND_DAYS} hari terakhir · ${accountCount("ACTIVE")} akun aktif, ${accountCount("PENDING")} menunggu persetujuan`} className="lg:col-span-2">
              <LineChart
                labels={loginOk.map((d) => d.label)}
                series={[
                  { name: "Berhasil", color: SERIES[0], values: loginOk.map((d) => d.count) },
                  { name: "Gagal", color: SERIES[1], values: loginFail.map((d) => d.count) },
                ]}
                unit="kali"
              />
            </Panel>
          )}
          <Panel title={unit ? `Pembaruan terakhir ${unit}` : "Pembaruan situasi terakhir"}>
            {recent.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">Belum ada pembaruan.</p>
            ) : (
              <ul className="divide-y divide-white/10 text-xs">
                {recent.map((r) => (
                  <li key={r.id} className="py-2">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text-heading)]">{r.kotamaops.code}</span>
                      <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                        <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ background: STATUS[r.status] }} />{r.status}
                      </span>
                    </span>
                    <span className="text-[var(--text-secondary)]">{r.incidentCount} kejadian · {r.editor?.name || "Petugas tidak tercatat"} · {formatWib(r.createdAt.toISOString())}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </OpsShell>
  );
}
