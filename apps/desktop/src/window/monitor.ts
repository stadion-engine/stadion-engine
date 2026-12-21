// SPDX-License-Identifier: AGPL-3.0-or-later
import { isTauriRuntime } from "../pack/loadPackFolder";

export const PRIMARY_MONITOR_ID = "primary";

const STORAGE_KEY = "stadion.monitor";

export interface MonitorGeometry {
  name: string | null;
  position: { x: number; y: number };
  size: { width: number; height: number };
  workArea: {
    position: { x: number; y: number };
    size: { width: number; height: number };
  };
  scaleFactor: number;
}

export interface DisplayMonitor extends MonitorGeometry {
  id: string;
}

export function monitorStorageId(monitor: MonitorGeometry): string {
  const name = monitor.name?.trim();
  const place = `${monitor.position.x},${monitor.position.y}`;
  return name ? `${name}@${place}` : place;
}

export function sortMonitors<T extends MonitorGeometry>(monitors: readonly T[]): T[] {
  return [...monitors].sort(
    (left, right) => left.position.x - right.position.x || left.position.y - right.position.y,
  );
}

export function withMonitorIds(monitors: readonly MonitorGeometry[]): DisplayMonitor[] {
  return sortMonitors(monitors).map((monitor) => ({
    ...monitor,
    id: monitorStorageId(monitor),
  }));
}

/** Stored choice, falling back to the primary display when that monitor is gone. */
export function resolveMonitor(
  monitors: readonly DisplayMonitor[],
  storedId: string,
  primaryId: string | null,
): DisplayMonitor | null {
  if (monitors.length === 0) return null;
  if (storedId !== PRIMARY_MONITOR_ID) {
    const chosen = monitors.find((monitor) => monitor.id === storedId);
    if (chosen) return chosen;
  }
  if (primaryId) {
    const primary = monitors.find((monitor) => monitor.id === primaryId);
    if (primary) return primary;
  }
  return monitors[0] ?? null;
}

export function readStoredMonitorId(): string {
  if (typeof localStorage === "undefined") return PRIMARY_MONITOR_ID;
  const raw = localStorage.getItem(STORAGE_KEY)?.trim();
  return raw ? raw : PRIMARY_MONITOR_ID;
}

export function storeMonitorId(id: string): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, id);
}

interface TauriMonitorLike {
  name: string | null;
  scaleFactor: number;
  position: { x: number; y: number };
  size: { width: number; height: number };
  workArea: {
    position: { x: number; y: number };
    size: { width: number; height: number };
  };
}

function toGeometry(monitor: TauriMonitorLike): MonitorGeometry {
  return {
    name: monitor.name,
    scaleFactor: monitor.scaleFactor,
    position: { x: monitor.position.x, y: monitor.position.y },
    size: { width: monitor.size.width, height: monitor.size.height },
    workArea: {
      position: { x: monitor.workArea.position.x, y: monitor.workArea.position.y },
      size: { width: monitor.workArea.size.width, height: monitor.workArea.size.height },
    },
  };
}

export async function listDisplayMonitors(): Promise<{
  monitors: DisplayMonitor[];
  primaryId: string | null;
}> {
  if (!isTauriRuntime()) return { monitors: [], primaryId: null };
  const { availableMonitors, primaryMonitor } = await import("@tauri-apps/api/window");
  const [available, primary] = await Promise.all([availableMonitors(), primaryMonitor()]);
  return {
    monitors: withMonitorIds(available.map(toGeometry)),
    primaryId: primary ? monitorStorageId(toGeometry(primary)) : null,
  };
}

export async function resolveStoredMonitor(): Promise<DisplayMonitor | null> {
  const { monitors, primaryId } = await listDisplayMonitors();
  return resolveMonitor(monitors, readStoredMonitorId(), primaryId);
}
