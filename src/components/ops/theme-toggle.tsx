"use client";

import { useEffect, useState } from "react";
import { Moon, Sun, SunMoon } from "lucide-react";
import { readChoice, resolveTheme, THEME_KEY, type ThemeChoice } from "@/lib/ops/theme";

const NEXT: Record<ThemeChoice, ThemeChoice> = { auto: "light", light: "dark", dark: "auto" };
const LABEL: Record<ThemeChoice, string> = { auto: "Otomatis (ikut jam WIB)", light: "Mode siang", dark: "Mode malam" };
const ICON = { auto: SunMoon, light: Sun, dark: Moon } as const;

function apply(choice: ThemeChoice) {
  document.documentElement.dataset.theme = resolveTheme(choice);
}

/** Cycles Otomatis → Siang → Malam. Automatic mode re-checks the clock each minute so it turns at 06:00 and 18:00. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const [choice, setChoice] = useState<ThemeChoice | null>(null);

  useEffect(() => {
    let stored: string | null = null;
    try { stored = localStorage.getItem(THEME_KEY); } catch { /* private mode: stay automatic */ }
    setChoice(readChoice(stored));
  }, []);

  useEffect(() => {
    if (choice !== "auto") return;
    const iv = setInterval(() => apply("auto"), 60_000);
    return () => clearInterval(iv);
  }, [choice]);

  function cycle() {
    const next = NEXT[choice ?? "auto"];
    setChoice(next);
    try {
      if (next === "auto") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch { /* not saved; still applied for this page */ }
    apply(next);
  }

  const current = choice ?? "auto";
  const Icon = ICON[current];
  return (
    <button
      type="button"
      onClick={cycle}
      title={`${LABEL[current]} · klik untuk ganti`}
      aria-label={`Tema: ${LABEL[current]}. Ganti tema`}
      className={`ops-btn inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-[var(--control-border)] bg-[var(--bg-secondary)] text-[var(--text-heading)] hover:border-[var(--gold-primary)] hover:text-[var(--gold-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-primary)] ${className}`}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
