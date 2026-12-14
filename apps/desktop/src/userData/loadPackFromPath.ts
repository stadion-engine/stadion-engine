// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack } from "@stadion-engine/data";
import { loadDataPackFromDirectory } from "../pack/loadPackFolder";

export async function loadUserDataPack(directory: string): Promise<DataPack> {
  return loadDataPackFromDirectory(directory);
}
