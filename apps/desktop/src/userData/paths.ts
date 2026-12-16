// SPDX-License-Identifier: AGPL-3.0-or-later

export const USER_DATA_FOLDER_NAME = "Stadion Engine";
export const DATA_PACKS_DIR_NAME = "Data Packs";
export const SKINS_DIR_NAME = "Skins";
export const LAYOUTS_DIR_NAME = "Layouts";
export const SAVES_DIR_NAME = "Saves";
export const TEMPLATE_PACK_ID = "sample-fictional";

/** Relative paths inside the bundled template (public/datapack-template). */
export const TEMPLATE_RELATIVE_FILES = [
  "manifest.json",
  "teams.csv",
  "athletes.csv",
  "competitions.json",
  "countries.json",
  "territories.json",
  "graphics.json",
  "logos/north-fc.png",
  "logos/sample-league.svg",
  "logos/sample-cup.svg",
] as const;

export const TEMPLATE_BINARY_EXT = /\.(png|jpe?g|gif|webp|svg)$/i;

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

export async function resolveTemplatePackDir(): Promise<string> {
  const { join } = await import("@tauri-apps/api/path");
  return join(await resolveDataPacksDir(), TEMPLATE_PACK_ID);
}
