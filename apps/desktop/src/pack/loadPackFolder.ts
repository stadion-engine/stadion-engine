// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  bytesToDataUrl,
  formatValidationIssues,
  isImageAssetPath,
  loadDataPackFromFileMap,
  mimeForAssetPath,
  type DataPack,
  type ValidateDataPackResult,
} from "@stadion-engine/data";
import { computeFileMapSha256 } from "../save/packSnapshots";

export interface LoadedPackWithHash {
  pack: DataPack;
  fileHash: string;
  directory?: string;
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function readDirectoryAsFileMap(directory: string): Promise<Map<string, string>> {
  const { join } = await import("@tauri-apps/api/path");
  const { readDir, readFile, readTextFile } = await import("@tauri-apps/plugin-fs");
  const map = new Map<string, string>();

  async function walk(current: string, relative: string): Promise<void> {
    const entries = await readDir(current);
    for (const entry of entries) {
      if (!entry.name || entry.name.startsWith(".")) continue;
      const absolute = await join(current, entry.name);
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory) {
        await walk(absolute, rel);
        continue;
      }
      if (isImageAssetPath(entry.name)) {
        const mime = mimeForAssetPath(entry.name) ?? "application/octet-stream";
        const bytes = await readFile(absolute);
        map.set(rel, bytesToDataUrl(bytes, mime));
        continue;
      }
      map.set(rel, await readTextFile(absolute));
    }
  }

  await walk(directory, "");
  return map;
}

function packFromFileMap(map: Map<string, string>): DataPack {
  const result = loadDataPackFromFileMap(map);
  if (!result.ok) {
    throw new Error(formatValidationIssues(result.errors) || "Invalid data pack");
  }
  if (result.pack.manifest.type !== "atlas" && result.pack.manifest.sport !== "football") {
    throw new Error(
      `Only football packs are supported in the desktop app (got "${result.pack.manifest.sport}")`,
    );
  }
  return result.pack;
}

/** Computes the deterministic SHA-256 digest of all files inside a Data Pack directory. */
export async function computeDirectoryPackHash(directory: string): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("Computing pack folder hash requires the Tauri desktop runtime.");
  }
  const map = await readDirectoryAsFileMap(directory);
  return computeFileMapSha256(map);
}

/** Load, validate, and compute SHA-256 hash of a football data pack directory (Tauri). */
export async function loadDataPackWithHashFromDirectory(
  directory: string,
): Promise<LoadedPackWithHash> {
  if (!isTauriRuntime()) {
    throw new Error(
      "Loading a pack folder needs the Tauri app. Run with `pnpm desktop:tauri dev`, or select the pack files manually.",
    );
  }
  const map = await readDirectoryAsFileMap(directory);
  const [fileHash, pack] = await Promise.all([
    computeFileMapSha256(map),
    Promise.resolve(packFromFileMap(map)),
  ]);
  return { pack, fileHash, directory };
}

/** Load and validate a football data pack from an absolute directory (Tauri). */
export async function loadDataPackFromDirectory(directory: string): Promise<DataPack> {
  const { pack } = await loadDataPackWithHashFromDirectory(directory);
  return pack;
}

/** Validate a Data Pack directory without throwing; returns full issues for UI. */
export async function validateDataPackFromDirectory(
  directory: string,
): Promise<ValidateDataPackResult> {
  if (!isTauriRuntime()) {
    return {
      ok: false,
      errors: [
        {
          path: "files",
          code: "runtime",
          message: "Validating a pack folder requires the Tauri desktop runtime.",
        },
      ],
      warnings: [],
    };
  }
  const map = await readDirectoryAsFileMap(directory);
  return loadDataPackFromFileMap(map);
}

/** Loads, validates, and hashes multiple data pack directories in order (Tauri). */
export async function loadDataPacksWithHashesFromDirectories(
  directories: readonly string[],
): Promise<LoadedPackWithHash[]> {
  const loaded: LoadedPackWithHash[] = [];
  for (const directory of directories) {
    try {
      loaded.push(await loadDataPackWithHashFromDirectory(directory));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`${directory}: ${message}`, { cause: err });
    }
  }
  return loaded;
}

/** Loads and validates multiple data pack directories in order (Tauri). */
export async function loadDataPacksFromDirectories(
  directories: readonly string[],
): Promise<DataPack[]> {
  const loaded = await loadDataPacksWithHashesFromDirectories(directories);
  return loaded.map((item) => item.pack);
}

/** Native folder picker (Tauri). Returns null if the user cancels. */
export async function pickDataPackFolder(): Promise<DataPack | null> {
  if (!isTauriRuntime()) {
    throw new Error(
      "Folder picker needs the Tauri app. Run with `pnpm desktop:tauri dev`, or select the pack files manually.",
    );
  }

  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    directory: true,
    recursive: true,
    multiple: false,
    title: "Select data pack folder",
  });
  if (selected === null) return null;
  const directory = Array.isArray(selected) ? selected[0] : selected;
  if (!directory) return null;

  return loadDataPackFromDirectory(directory);
}

/** Browser fallback: build a pack + SHA-256 hash from a multi-file selection. */
export async function packWithHashFromFileList(fileList: FileList): Promise<LoadedPackWithHash> {
  const map = new Map<string, string>();
  for (const file of fileList) {
    const relative =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    if (isImageAssetPath(file.name) || isImageAssetPath(relative)) {
      const mime =
        mimeForAssetPath(file.name) ??
        mimeForAssetPath(relative) ??
        (file.type || "application/octet-stream");
      const bytes = new Uint8Array(await file.arrayBuffer());
      map.set(relative, bytesToDataUrl(bytes, mime));
      continue;
    }
    map.set(relative, await file.text());
  }
  const [fileHash, pack] = await Promise.all([
    computeFileMapSha256(map),
    Promise.resolve(packFromFileMap(map)),
  ]);
  return { pack, fileHash };
}

/** Browser fallback: build a pack from a multi-file selection (flat or webkitRelativePath). */
export async function packFromFileList(fileList: FileList): Promise<DataPack> {
  const { pack } = await packWithHashFromFileList(fileList);
  return pack;
}

export { isTauriRuntime };
