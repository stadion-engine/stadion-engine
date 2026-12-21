// SPDX-License-Identifier: AGPL-3.0-or-later

/** Lightweight Data Pack integrity snapshot recorded alongside save metadata. */
export interface SavePackSnapshotMeta {
  id: string;
  name: string;
  version: string;
  type: string;
  scopeCode: string;
  fileHash: string;
}

/**
 * Metadata recorded with every save for reproducibility and listing.
 * Implementations live outside the kernel (I/O is not allowed here).
 */
export interface SaveMeta {
  id: string;
  /** ISO-8601 timestamp. */
  createdAt: string;
  engineVersion: string;
  sportId: string;
  sportVersion: string;
  seed: number;
  label?: string;
  packSnapshots?: SavePackSnapshotMeta[];
  /** Nation slugs the human can manage in this campaign. */
  playableNationSlugs?: string[];
}

export interface SaveGame<TPayload = unknown> {
  meta: SaveMeta;
  payload: TPayload;
}

/**
 * Port for durable game state. Concrete adapters (SQLite, memory, etc.)
 * belong in presentation/infrastructure packages.
 */
export interface SaveGameRepository {
  list(): SaveMeta[];
  load<TPayload = unknown>(id: string): SaveGame<TPayload> | null;
  save<TPayload = unknown>(game: SaveGame<TPayload>): void;
  delete(id: string): boolean;
}
