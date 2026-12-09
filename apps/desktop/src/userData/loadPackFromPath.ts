// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackV1 } from "@stadion-engine/data";
import { loadDataPackFromDirectory } from "../pack/loadPackFolder";

export async function loadUserDataPack(directory: string): Promise<DataPackV1> {
  return loadDataPackFromDirectory(directory);
}
