// SPDX-License-Identifier: AGPL-3.0-or-later
import { DatabaseSync } from "node:sqlite";
import type {
  SaveGame,
  SaveGameRepository,
  SaveMeta,
  SavePackSnapshotMeta,
} from "@stadion-engine/kernel";

interface SaveRow {
  id: string;
  created_at: string;
  engine_version: string;
  sport_id: string;
  sport_version: string;
  seed: number;
  label: string | null;
  payload_json: string;
}

function extractPackSnapshots(payloadJson: string): SavePackSnapshotMeta[] | undefined {
  try {
    const parsed = JSON.parse(payloadJson) as { worldManifest?: { packSnapshots?: unknown } };
    const raw = parsed?.worldManifest?.packSnapshots;
    if (!Array.isArray(raw) || raw.length === 0) return undefined;
    const valid = raw.filter((item): item is SavePackSnapshotMeta => {
      if (!item || typeof item !== "object") return false;
      const obj = item as Record<string, unknown>;
      return (
        typeof obj.id === "string" &&
        typeof obj.name === "string" &&
        typeof obj.version === "string" &&
        typeof obj.type === "string" &&
        typeof obj.scopeCode === "string" &&
        typeof obj.fileHash === "string"
      );
    });
    return valid.length > 0 ? valid : undefined;
  } catch {
    return undefined;
  }
}

function rowToMeta(row: SaveRow): SaveMeta {
  const packSnapshots = extractPackSnapshots(row.payload_json);
  const meta: SaveMeta = {
    id: row.id,
    createdAt: row.created_at,
    engineVersion: row.engine_version,
    sportId: row.sport_id,
    sportVersion: row.sport_version,
    seed: row.seed,
  };
  if (row.label !== null) {
    meta.label = row.label;
  }
  if (packSnapshots !== undefined) {
    meta.packSnapshots = packSnapshots;
  }
  return meta;
}

/**
 * SQLite-backed save repository using Node's built-in `node:sqlite`.
 * Pass `:memory:` for tests or a filesystem path for durable saves.
 */
export class SqliteSaveGameRepository implements SaveGameRepository {
  private readonly db: DatabaseSync;

  constructor(filename = ":memory:") {
    this.db = new DatabaseSync(filename);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS saves (
        id TEXT PRIMARY KEY NOT NULL,
        created_at TEXT NOT NULL,
        engine_version TEXT NOT NULL,
        sport_id TEXT NOT NULL,
        sport_version TEXT NOT NULL,
        seed INTEGER NOT NULL,
        label TEXT,
        payload_json TEXT NOT NULL
      );
    `);
  }

  list(): SaveMeta[] {
    const rows = this.db
      .prepare(
        `SELECT id, created_at, engine_version, sport_id, sport_version, seed, label, payload_json
         FROM saves
         ORDER BY created_at DESC`,
      )
      .all() as unknown as SaveRow[];
    return rows.map(rowToMeta);
  }

  load<TPayload = unknown>(id: string): SaveGame<TPayload> | null {
    const row = this.db
      .prepare(
        `SELECT id, created_at, engine_version, sport_id, sport_version, seed, label, payload_json
         FROM saves
         WHERE id = ?`,
      )
      .get(id) as unknown as SaveRow | undefined;
    if (!row) {
      return null;
    }
    return {
      meta: rowToMeta(row),
      payload: JSON.parse(row.payload_json) as TPayload,
    };
  }

  save<TPayload = unknown>(game: SaveGame<TPayload>): void {
    this.db
      .prepare(
        `INSERT INTO saves (
           id, created_at, engine_version, sport_id, sport_version, seed, label, payload_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           created_at = excluded.created_at,
           engine_version = excluded.engine_version,
           sport_id = excluded.sport_id,
           sport_version = excluded.sport_version,
           seed = excluded.seed,
           label = excluded.label,
           payload_json = excluded.payload_json`,
      )
      .run(
        game.meta.id,
        game.meta.createdAt,
        game.meta.engineVersion,
        game.meta.sportId,
        game.meta.sportVersion,
        game.meta.seed,
        game.meta.label ?? null,
        JSON.stringify(game.payload),
      );
  }

  delete(id: string): boolean {
    const result = this.db.prepare(`DELETE FROM saves WHERE id = ?`).run(id);
    return Number(result.changes) > 0;
  }

  close(): void {
    this.db.close();
  }
}
