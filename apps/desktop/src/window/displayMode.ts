// SPDX-License-Identifier: AGPL-3.0-or-later
import { isTauriRuntime } from "../pack/loadPackFolder";

export type DisplayMode = "fullscreen" | "borderless" | "windowed";

export const DISPLAY_MODES: readonly DisplayMode[] = [
  "fullscreen",
  "borderless",
  "windowed",
] as const;

export const DEFAULT_DISPLAY_MODE: DisplayMode = "fullscreen";

const STORAGE_KEY = "stadion.displayMode";

export function isDisplayMode(value: string): value is DisplayMode {
  return (DISPLAY_MODES as readonly string[]).includes(value);
}

export function readStoredDisplayMode(): DisplayMode {
  if (typeof localStorage === "undefined") return DEFAULT_DISPLAY_MODE;
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw && isDisplayMode(raw) ? raw : DEFAULT_DISPLAY_MODE;
}

export function storeDisplayMode(mode: DisplayMode): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, mode);
}

/** Applies window chrome / fullscreen via Tauri. No-op outside the desktop runtime. */
export async function applyDisplayMode(mode: DisplayMode): Promise<void> {
  if (!isTauriRuntime()) return;

  const { getCurrentWindow, LogicalSize } = await import("@tauri-apps/api/window");
  const win = getCurrentWindow();

  if (mode === "fullscreen") {
    await win.setDecorations(true);
    await win.setFullscreen(true);
    return;
  }

  await win.setFullscreen(false);

  if (mode === "borderless") {
    await win.setDecorations(false);
    await win.maximize();
    return;
  }

  await win.setDecorations(true);
  await win.unmaximize();
  await win.setSize(new LogicalSize(1180, 760));
  try {
    await win.center();
  } catch {
    // center is optional; some platforms may deny it
  }
}

export async function persistAndApplyDisplayMode(mode: DisplayMode): Promise<void> {
  storeDisplayMode(mode);
  await applyDisplayMode(mode);
}
