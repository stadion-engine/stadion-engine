// SPDX-License-Identifier: AGPL-3.0-or-later
import { isTauriRuntime } from "../pack/loadPackFolder";
import { resolveDataPacksDir, resolveUserDataRoot } from "./paths";

/** Opens the user data root (or Data Packs) in the OS file manager. */
export async function openUserDataFolder(
  target: "root" | "dataPacks" = "dataPacks",
): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("Opening folders requires the desktop (Tauri) app.");
  }
  const path = target === "root" ? await resolveUserDataRoot() : await resolveDataPacksDir();
  const { openPath } = await import("@tauri-apps/plugin-opener");
  await openPath(path);
}
