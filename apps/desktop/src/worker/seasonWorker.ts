/// <reference lib="webworker" />
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Pack-resolve Worker only. Campaign simulation lives in the Rust Tauri process.
 */
import { generateScopePack } from "@stadion-engine/football";
import {
  materializeDefaultWorldPacks,
  type MaterializeProgress,
} from "@stadion-engine/default-world";
import { resolveDataPacks } from "@stadion-engine/pack-resolver";
import type { WorkerRequest, WorkerResponse } from "./messages";

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  try {
    if (message.type !== "resolvePacks") {
      const response: WorkerResponse = {
        type: "error",
        message: `Unsupported worker message: ${(message as { type?: string }).type ?? "unknown"}`,
      };
      self.postMessage(response);
      return;
    }

    const builtinIds = message.builtinPackIds ?? [];
    let builtinPacks: typeof message.packs = [];
    if (builtinIds.length > 0) {
      const onMaterialize: MaterializeProgress = (info) => {
        const msg: WorkerResponse = {
          type: "resolveProgress",
          progress: {
            phase: "materializing_builtin",
            packId: info.packId,
            current: info.completed,
            total: Math.max(info.total, 1),
            message: `Materializing ${info.packId}`,
          },
        };
        self.postMessage(msg);
      };
      builtinPacks = materializeDefaultWorldPacks(
        builtinIds,
        typeof message.saveSeed === "number" ? message.saveSeed : Number(message.saveSeed) || 1,
        onMaterialize,
      );
    }
    const packs = [...message.packs, ...builtinPacks];
    const result = resolveDataPacks(packs, {
      autoGenerateMissing: message.autoGenerateMissing,
      saveSeed: message.saveSeed,
      ...(message.seasonYear !== undefined ? { seasonYear: message.seasonYear } : {}),
      scopeGenerator: (opts) => generateScopePack(opts),
      onProgress: (progress) => {
        const msg: WorkerResponse = { type: "resolveProgress", progress };
        self.postMessage(msg);
      },
    });
    const response: WorkerResponse = { type: "packsResolved", result };
    self.postMessage(response);
  } catch (error) {
    const response: WorkerResponse = {
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    };
    self.postMessage(response);
  }
};
