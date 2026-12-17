// SPDX-License-Identifier: AGPL-3.0-or-later

export const USER_DATA_FOLDER_NAME = "Stadion Engine";
export const DATA_PACKS_DIR_NAME = "Data Packs";
export const SKINS_DIR_NAME = "Skins";
export const LAYOUTS_DIR_NAME = "Layouts";
export const SAVES_DIR_NAME = "Saves";

export async function resolveUserDataRoot(): Promise<string> {
  const { documentDir, join } = await import("@tauri-apps/api/path");
  const documents = await documentDir();
  return join(documents, USER_DATA_FOLDER_NAME);
}

export async function resolveDataPacksDir(): Promise<string> {
  const { join } = await import("@tauri-apps/api/path");
  return join(await resolveUserDataRoot(), DATA_PACKS_DIR_NAME);
}

export async function resolveSkinsDir(): Promise<string> {
  const { join } = await import("@tauri-apps/api/path");
  return join(await resolveUserDataRoot(), SKINS_DIR_NAME);
}

export async function resolveLayoutsDir(): Promise<string> {
  const { join } = await import("@tauri-apps/api/path");
  return join(await resolveUserDataRoot(), LAYOUTS_DIR_NAME);
}

export async function resolveSavesDir(): Promise<string> {
  const { join } = await import("@tauri-apps/api/path");
  return join(await resolveUserDataRoot(), SAVES_DIR_NAME);
}
