import Link from "next/link";

const TABS = [
  { href: "/operator", label: "Situasi" },
  { href: "/operator/siap-gerak", label: "Satuan Siap Gerak" },
] as const;

/** Tab row of the Kotamaops pages; each tab is its own route so a link or refresh lands on the same tab. */
export function KotamaopsTabs({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="Bagian Kotamaops" className="mb-4 flex flex-wrap gap-1 border-b border-white/10">
      {TABS.map((tab) => {
        const active = tab.href === current;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-4 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)] ${
              active
                ? "border-[var(--gold-primary)] font-medium text-[var(--gold-primary)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-heading)]"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
