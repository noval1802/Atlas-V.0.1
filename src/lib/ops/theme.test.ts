import { describe, expect, it } from "vitest";
import { autoTheme, readChoice, resolveTheme, THEME_BOOT_SCRIPT } from "./theme";

describe("ops theme", () => {
  it("follows the WIB clock in automatic mode", () => {
    expect(autoTheme(new Date("2026-11-25T22:59:00Z"))).toBe("dark"); // 05:59 WIB
    expect(autoTheme(new Date("2026-11-25T23:00:00Z"))).toBe("light"); // 06:00 WIB
    expect(autoTheme(new Date("2026-11-26T10:59:00Z"))).toBe("light"); // 17:59 WIB
    expect(autoTheme(new Date("2026-11-26T11:00:00Z"))).toBe("dark"); // 18:00 WIB
  });

  it("keeps an explicit choice and treats anything else as automatic", () => {
    expect(readChoice("light")).toBe("light");
    expect(readChoice("dark")).toBe("dark");
    expect(readChoice(null)).toBe("auto");
    expect(readChoice("ungu")).toBe("auto");
    expect(resolveTheme("dark", new Date("2026-11-26T03:00:00Z"))).toBe("dark");
  });

  it("boot script applies the same rule before paint", () => {
    const store = new Map<string, string>();
    const root = { dataset: {} as Record<string, string> };
    const run = () => new Function("localStorage", "document", "Date", THEME_BOOT_SCRIPT)(
      { getItem: (k: string) => store.get(k) ?? null },
      { documentElement: root },
      class extends Date { constructor() { super("2026-11-26T03:00:00Z"); } }, // 10:00 WIB
    );
    run();
    expect(root.dataset.theme).toBe("light");
    store.set("atlas:theme", "dark");
    run();
    expect(root.dataset.theme).toBe("dark");
  });
});
