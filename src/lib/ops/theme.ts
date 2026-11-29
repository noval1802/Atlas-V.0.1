/** Day/night mode for the Indonesian ops pages. The map (/peta) has its own root layout and stays dark. */
export type ThemeChoice = "auto" | "light" | "dark";
export type Theme = "light" | "dark";

export const THEME_KEY = "atlas:theme";

/** Automatic mode follows the WIB clock: day 06:00–17:59, night otherwise. */
export function autoTheme(now: Date = new Date()): Theme {
  const hour = (now.getUTCHours() + 7) % 24;
  return hour >= 6 && hour < 18 ? "light" : "dark";
}

export function readChoice(stored: string | null): ThemeChoice {
  return stored === "light" || stored === "dark" ? stored : "auto";
}

export function resolveTheme(choice: ThemeChoice, now: Date = new Date()): Theme {
  return choice === "auto" ? autoTheme(now) : choice;
}

/* Runs in <head> before paint so a day-mode page never flashes dark. Same rule as above, kept in plain ES5. */
export const THEME_BOOT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_KEY}");var h=(new Date().getUTCHours()+7)%24;document.documentElement.dataset.theme=c==="light"||c==="dark"?c:(h>=6&&h<18?"light":"dark")}catch(e){}})()`;
