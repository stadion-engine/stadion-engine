// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  PRIMARY_MONITOR_ID,
  monitorStorageId,
  resolveMonitor,
  withMonitorIds,
  type MonitorGeometry,
} from "./monitor";

function monitor(
  name: string | null,
  x: number,
  y: number,
  width = 1920,
  height = 1080,
): MonitorGeometry {
  return {
    name,
    position: { x, y },
    size: { width, height },
    workArea: {
      position: { x, y: y + 40 },
      size: { width, height: height - 40 },
    },
    scaleFactor: 1,
  };
}

describe("monitor ids", () => {
  it("keeps two screens with the same name distinct and ordered left to right", () => {
    const listed = withMonitorIds([
      monitor("HDMI-1", 1920, 0, 2560, 1440),
      monitor("HDMI-1", 0, 0),
      monitor(null, 4480, 100),
    ]);
    expect(listed.map((item) => item.id)).toEqual(["HDMI-1@0,0", "HDMI-1@1920,0", "4480,100"]);
  });

  it("uses the saved screen, otherwise the primary display", () => {
    const listed = withMonitorIds([monitor("Left", 0, 0), monitor("Right", 1920, 0)]);
    expect(resolveMonitor(listed, "Right@1920,0", "Left@0,0")?.name).toBe("Right");
    expect(resolveMonitor(listed, PRIMARY_MONITOR_ID, "Right@1920,0")?.name).toBe("Right");
    expect(resolveMonitor(listed, "gone@9,9", "Left@0,0")?.name).toBe("Left");
    expect(monitorStorageId(monitor("Desk", 10, 20))).toBe("Desk@10,20");
  });
});
