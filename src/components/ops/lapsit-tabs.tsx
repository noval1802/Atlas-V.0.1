import Link from "next/link";

const TABS = [
  { href: "/lapsit", label: "Buat Lapsit" },
  { href: "/lapsit/verifikasi", label: "Perlu Verifikasi" },
  { href: "/lapsit/daftar", label: "Daftar" },
  { href: "/lapsit/dokumen", label: "Dokumen masuk" },
] as const;

/** Tab row shared by the Lapsit pages; each tab is its own route so a link or refresh lands on the same tab. */
export function LapsitTabs({ current, drafts }: { current: (typeof TABS)[number]["href"]; drafts: number }) {
  return (
    <nav aria-label="Bagian Lapsit" className="mb-4 flex flex-wrap gap-1 border-b border-white/10">
      {TABS.map((tab) => {
        const active = tab.href === current;
        const count = tab.href === "/lapsit/verifikasi" && drafts > 0 ? drafts : 0;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)] ${
              active
                ? "border-[var(--gold-primary)] font-medium text-[var(--gold-primary)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-heading)]"
            }`}
          >
            {tab.label}
            {count > 0 && (
              <span className="rounded-full bg-[var(--gold-primary)] px-2 py-0.5 text-xs font-semibold tabular-nums text-black">
                {count}
                <span className="sr-only"> menunggu</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
