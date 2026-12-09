// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  bytesToDataUrl,
  formatValidationIssues,
  isImageAssetPath,
  loadDataPackFromFileMap,
  mimeForAssetPath,
  type DataPackV1,
} from "@stadion-engine/data";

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

function packFromFileMap(map: Map<string, string>): DataPackV1 {
  const result = loadDataPackFromFileMap(map);
  if (!result.ok) {
    throw new Error(formatValidationIssues(result.errors) || "Invalid data pack");
  }
  if (result.pack.manifest.sport !== "football") {
    throw new Error(
      `Only football packs are supported in the desktop app (got "${result.pack.manifest.sport}")`,
    );
  }
  return result.pack;
}

/** Load and validate a football data pack from an absolute directory (Tauri). */
export async function loadDataPackFromDirectory(directory: string): Promise<DataPackV1> {
  if (!isTauriRuntime()) {
    throw new Error(
      "Loading a pack folder needs the Tauri app. Run with `pnpm desktop:tauri dev`, or select the pack files manually.",
    );
  }
  const map = await readDirectoryAsFileMap(directory);
  return packFromFileMap(map);
}

/** Native folder picker (Tauri). Returns null if the user cancels. */
export async function pickDataPackFolder(): Promise<DataPackV1 | null> {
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

/** Browser fallback: build a pack from a multi-file selection (flat or webkitRelativePath). */
export async function packFromFileList(fileList: FileList): Promise<DataPackV1> {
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
  return packFromFileMap(map);
}

export { isTauriRuntime };
