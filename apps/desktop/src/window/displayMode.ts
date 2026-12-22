// SPDX-License-Identifier: AGPL-3.0-or-later
import { isTauriRuntime } from "../pack/loadPackFolder";
import { resolveStoredMonitor, type DisplayMonitor } from "./monitor";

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

const WINDOWED_WIDTH = 1180;
const WINDOWED_HEIGHT = 760;

/** Applies window chrome / fullscreen on the chosen monitor. No-op outside the desktop runtime. */
export async function applyDisplayMode(mode: DisplayMode): Promise<void> {
  if (!isTauriRuntime()) return;

  const monitor = await resolveStoredMonitor().catch(() => null);
  const { getCurrentWindow, LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize } =
    await import("@tauri-apps/api/window");
  const win = getCurrentWindow();

  if (mode === "fullscreen") {
    await win.setDecorations(true);
    if (monitor) {
      try {
        await win.setFullscreenOnMonitor(
          new PhysicalPosition(monitor.position.x, monitor.position.y),
        );
        return;
      } catch {
        await win.setPosition(new PhysicalPosition(monitor.position.x, monitor.position.y));
      }
    }
    await win.setFullscreen(true);
    return;
  }

  await win.setFullscreen(false);

  if (mode === "borderless") {
    await win.setDecorations(false);
    if (monitor) {
      await win.setPosition(new PhysicalPosition(monitor.position.x, monitor.position.y));
      await win.setSize(new PhysicalSize(monitor.size.width, monitor.size.height));
      return;
    }
    await win.maximize();
    return;
  }

  await win.setDecorations(true);
  await win.unmaximize();
  await win.setSize(new LogicalSize(WINDOWED_WIDTH, WINDOWED_HEIGHT));
  const centered = windowedOrigin(monitor);
  if (centered) {
    await win.setPosition(new LogicalPosition(centered.x, centered.y));
    return;
  }
  try {
    await win.center();
  } catch {
    // center is optional; some platforms may deny it
  }
}

function windowedOrigin(monitor: DisplayMonitor | null): { x: number; y: number } | null {
  if (!monitor) return null;
  const scale = monitor.scaleFactor || 1;
  const areaWidth = monitor.workArea.size.width / scale;
  const areaHeight = monitor.workArea.size.height / scale;
  return {
    x: Math.round(
      monitor.workArea.position.x / scale + Math.max(0, (areaWidth - WINDOWED_WIDTH) / 2),
    ),
    y: Math.round(
      monitor.workArea.position.y / scale + Math.max(0, (areaHeight - WINDOWED_HEIGHT) / 2),
    ),
  };
}

export async function persistAndApplyDisplayMode(mode: DisplayMode): Promise<void> {
  storeDisplayMode(mode);
  await applyDisplayMode(mode);
}
