"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useReducedMotion } from "framer-motion";
import { Activity, FileText, LayoutDashboard, LayoutGrid, LogOut, Map as MapIcon, PanelLeftClose, PanelLeftOpen, Users } from "lucide-react";
import { portalLabel, portalLinks } from "@/lib/ops/access";

const icons = { "/peta": MapIcon, "/operator": LayoutDashboard, "/dashboard": Activity, "/lapsit": FileText, "/pengguna": Users } as const;

async function logout() {
  await fetch("/api/ops/logout", { method: "POST" }).catch(() => undefined);
  window.location.assign("/masuk");
}

const navItem =
  "flex min-h-11 w-full items-center gap-3 rounded px-3 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--gold-primary)]";

const COLLAPSE_KEY = "atlas:sidenav-collapsed";
const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
const COLLAPSE_EVENT = "atlas:sidenav";

// Each ops page mounts its own shell, so the collapsed choice lives in localStorage to survive navigation.
function subscribeCollapsed(onChange: () => void) {
  window.addEventListener(COLLAPSE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(COLLAPSE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
function readCollapsed() {
  try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; }
}
function writeCollapsed(value: boolean) {
  try {
    if (value) localStorage.setItem(COLLAPSE_KEY, "1");
    else localStorage.removeItem(COLLAPSE_KEY);
  } catch { /* private mode: applies to this page only */ }
  window.dispatchEvent(new Event(COLLAPSE_EVENT));
}

/** Sidebar on wide screens: the same RBAC page list as the portal menu. Collapses to icons only. */
export function SideNav({ role }: { role: string }) {
  const pathname = usePathname();
  const [leaving, setLeaving] = useState(false);
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  // Animate only after a click: a stored "collapsed" applied on load should snap, not slide.
  const [animate, setAnimate] = useState(false);
  const Toggle = collapsed ? PanelLeftOpen : PanelLeftClose;
  const reduceMotion = useReducedMotion();
  const run = animate && !reduceMotion;
  // Inline transitions: the unlayered `* { transition }` theme rule in globals.css beats Tailwind's transition utilities.
  // Rail width: 240ms ease-out curve; labels only cross-fade in 120ms while the rail clips them. Icons never move.
  const widthMotion = { transition: run ? `width 240ms ${EASE}` : "none" };
  const fadeMotion = { transition: run ? `opacity 120ms ${EASE}` : "none" };
  const hoverMotion = { transition: `color 150ms ${EASE}, background-color 150ms ${EASE}` };
  const fade = collapsed ? "opacity-0" : "opacity-100";
  // Labels stay in the DOM so screen readers still read them.
  const label = (text: string) => <span style={fadeMotion} className={`whitespace-nowrap ${fade}`}>{text}</span>;
  const item = `${navItem.replace("px-3", "px-[14px]")} overflow-hidden`; // 14px centres the 16px icon in the 44px collapsed rail
  return (
    <aside
      className={`sticky top-0 hidden h-screen shrink-0 flex-col overflow-x-hidden border-r border-[rgba(var(--cyan-rgb),0.12)] bg-[var(--bg-primary)] p-3 font-sans text-[var(--text-heading)] lg:flex ${collapsed ? "w-[4.25rem]" : "w-60"}`}
      style={widthMotion}
    >
      {/* The toggle is pinned to the right edge, so it rides the edge while the rail narrows. */}
      <div className="relative mb-4 mt-1 flex h-11 items-center">
        <p aria-hidden={collapsed} style={fadeMotion} className={`whitespace-nowrap pl-3 text-[11px] font-bold tracking-[0.22em] text-[var(--gold-primary)] ${fade}`}>ATLAS</p>
        <button
          type="button"
          aria-expanded={!collapsed}
          title={collapsed ? "Lebarkan menu" : "Ciutkan menu"}
          onClick={() => { setAnimate(true); writeCollapsed(!collapsed); }}
          style={{ transition: `transform 120ms ${EASE}, color 150ms ${EASE}, background-color 150ms ${EASE}` }}
          className="absolute right-0 top-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--gold-primary)] active:scale-[0.96] motion-reduce:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--gold-primary)]"
        >
          <Toggle className="h-5 w-5" aria-hidden="true" />
          <span className="sr-only">{collapsed ? "Lebarkan menu" : "Ciutkan menu"}</span>
        </button>
      </div>
      <nav aria-label="Navigasi portal" className="flex flex-1 flex-col gap-1">
        {portalLinks(role).map((link) => {
          const Icon = icons[link.href];
          const current = pathname === link.href || pathname.startsWith(`${link.href}/`);
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={current ? "page" : undefined}
              title={collapsed ? link.label : undefined}
              style={hoverMotion}
              className={`${item} ${current ? "bg-[var(--hover-accent)] text-[var(--gold-primary)]" : "hover:bg-white/5"}`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {label(link.label)}
            </Link>
          );
        })}
      </nav>
      <button
        type="button"
        disabled={leaving}
        title={collapsed ? "Keluar" : undefined}
        onClick={() => { setLeaving(true); void logout(); }}
        style={hoverMotion}
        className={`${item} border-t border-white/10 pt-2 text-[var(--alert-red)] hover:bg-white/5 disabled:opacity-60`}
      >
        <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
        {label(leaving ? "Keluar..." : "Keluar")}
      </button>
    </aside>
  );
}

/** Ikon menu portal: halaman yang diizinkan peran (RBAC) plus Keluar. */
export function PortalMenu({ role, name, className = "" }: { role: string; name?: string; className?: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const item = navItem;

  return (
    <div ref={root} className={`relative pointer-events-auto font-sans tracking-normal ${className}`}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="portal-menu"
        title="Menu portal"
        onClick={() => setOpen((value) => !value)}
        className="ops-btn inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-[var(--control-border)] bg-black/60 text-[var(--text-heading)] backdrop-blur hover:border-[var(--gold-primary)] hover:text-[var(--gold-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)]"
      >
        <LayoutGrid className="h-5 w-5" aria-hidden="true" />
        <span className="sr-only">Menu portal</span>
      </button>
      {open && (
        <div
          id="portal-menu"
          role="menu"
          aria-label="Menu portal"
          className="ops-fade absolute right-0 top-full z-[400] mt-2 w-64 rounded-lg border border-[var(--control-border)] bg-[var(--bg-primary)] p-2 text-[var(--text-heading)] shadow-2xl"
        >
          <p className="px-3 pb-2 pt-1 text-xs text-[var(--text-secondary)]">
            {name ? `${name} · ` : ""}
            {portalLabel(role)}
          </p>
          {portalLinks(role).map((link) => {
            const Icon = icons[link.href];
            const current = pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                role="menuitem"
                aria-current={current ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`${item} ${current ? "bg-[var(--hover-accent)] text-[var(--gold-primary)]" : "hover:bg-white/5"}`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {link.label}
              </Link>
            );
          })}
          <div className="my-1 border-t border-white/10" />
          <button type="button" role="menuitem" disabled={leaving} onClick={() => { setLeaving(true); void logout(); }} className={`${item} text-[var(--alert-red)] hover:bg-white/5 disabled:opacity-60`}>
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            {leaving ? "Keluar..." : "Keluar"}
          </button>
        </div>
      )}
    </div>
  );
}
