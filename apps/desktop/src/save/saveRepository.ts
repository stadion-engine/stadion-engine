// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SaveGame, SaveMeta } from "@stadion-engine/kernel";
import { isTauriRuntime } from "../customScreens/storage";
import { resolveSavesDir } from "../userData/paths";
import { LocalSaveGameRepository } from "./localRepository";

const INDEX_FILE_NAME = "index.json";
const IDB_NAME = "stadion-engine-saves";
const IDB_VERSION = 1;
const IDB_STORE_NAME = "saves";

/** Async save persistence contract supporting disk (Tauri) and IndexedDB (browser). */
export interface AsyncSaveGameRepository {
  list(): Promise<SaveMeta[]>;
  load<TPayload = unknown>(id: string): Promise<SaveGame<TPayload> | null>;
  save<TPayload = unknown>(game: SaveGame<TPayload>): Promise<void>;
  delete(id: string): Promise<boolean>;
}

export interface DiskSaveDirEntry {
  name: string;
  isFile?: boolean;
}

/** Minimal filesystem adapter for disk-backed save storage (injectable for tests). */
export interface DiskSaveFs {
  resolveDir(): Promise<string>;
  join(...paths: string[]): Promise<string>;
  mkdir(path: string, options?: { recursive?: boolean }): Promise<void>;
  exists(path: string): Promise<boolean>;
  readDir(path: string): Promise<DiskSaveDirEntry[]>;
  readTextFile(path: string): Promise<string>;
  writeTextFile(path: string, contents: string): Promise<void>;
  remove(path: string): Promise<void>;
}

interface DiskSaveIndexDocument {
  version: 1;
  saves: SaveMeta[];
}

function createTauriDiskSaveFs(): DiskSaveFs {
  return {
    resolveDir: resolveSavesDir,
    async join(...paths: string[]) {
      const { join } = await import("@tauri-apps/api/path");
      return join(...paths);
    },
    async mkdir(path: string, options?: { recursive?: boolean }) {
      const { mkdir } = await import("@tauri-apps/plugin-fs");
      await mkdir(path, options);
    },
    async exists(path: string) {
      const { exists } = await import("@tauri-apps/plugin-fs");
      return exists(path);
    },
    async readDir(path: string) {
      const { readDir } = await import("@tauri-apps/plugin-fs");
      return readDir(path);
    },
    async readTextFile(path: string) {
      const { readTextFile } = await import("@tauri-apps/plugin-fs");
      return readTextFile(path);
    },
    async writeTextFile(path: string, contents: string) {
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      await writeTextFile(path, contents);
    },
    async remove(path: string) {
      const { remove } = await import("@tauri-apps/plugin-fs");
      await remove(path);
    },
  };
}

function safeSaveFileName(id: string): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${safe || "save"}.json`;
}

function sortByCreatedAtDesc(metas: readonly SaveMeta[]): SaveMeta[] {
  return [...metas].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function isValidSaveMeta(raw: unknown): raw is SaveMeta {
  if (typeof raw !== "object" || raw === null) return false;
  const candidate = raw as Record<string, unknown>;
  return typeof candidate.id === "string" && typeof candidate.createdAt === "string";
}

function parseIndexDocument(raw: string): SaveMeta[] | null {
  try {
    const parsed = JSON.parse(raw) as Partial<DiskSaveIndexDocument>;
    if (!parsed || !Array.isArray(parsed.saves)) return null;
    return parsed.saves.filter(isValidSaveMeta);
  } catch {
    return null;
  }
}

/** Disk-backed repository under `<Documents>/Stadion Engine/Saves/` for Tauri desktop. */
export class DiskSaveGameRepository implements AsyncSaveGameRepository {
  constructor(private readonly fs: DiskSaveFs = createTauriDiskSaveFs()) {}

  async list(): Promise<SaveMeta[]> {
    const dir = await this.fs.resolveDir();
    if (!(await this.fs.exists(dir))) return [];

    const indexPath = await this.fs.join(dir, INDEX_FILE_NAME);
    if (await this.fs.exists(indexPath)) {
      try {
        const parsed = parseIndexDocument(await this.fs.readTextFile(indexPath));
        if (parsed) return sortByCreatedAtDesc(parsed);
      } catch {
        // Fall through to scanning individual save files.
      }
    }

    const entries = await this.fs.readDir(dir);
    const metas: SaveMeta[] = [];
    for (const entry of entries) {
      if (entry.isFile === false) continue;
      if (!entry.name.endsWith(".json") || entry.name === INDEX_FILE_NAME) continue;
      try {
        const filePath = await this.fs.join(dir, entry.name);
        const parsed = JSON.parse(await this.fs.readTextFile(filePath)) as Partial<
          SaveGame<unknown>
        >;
        if (parsed && isValidSaveMeta(parsed.meta)) {
          metas.push(parsed.meta);
        }
      } catch {
        // Skip unreadable or corrupted save files when rebuilding index.
      }
    }

    const sorted = sortByCreatedAtDesc(metas);
    await this.writeIndex(dir, sorted);
    return sorted;
  }

  async load<TPayload = unknown>(id: string): Promise<SaveGame<TPayload> | null> {
    const dir = await this.fs.resolveDir();
    const filePath = await this.fs.join(dir, safeSaveFileName(id));
    if (!(await this.fs.exists(filePath))) return null;
    try {
      const text = await this.fs.readTextFile(filePath);
      return JSON.parse(text) as SaveGame<TPayload>;
    } catch {
      return null;
    }
  }

  async save<TPayload = unknown>(game: SaveGame<TPayload>): Promise<void> {
    const dir = await this.fs.resolveDir();
    await this.fs.mkdir(dir, { recursive: true });
    const filePath = await this.fs.join(dir, safeSaveFileName(game.meta.id));
    await this.fs.writeTextFile(filePath, JSON.stringify(game));

    const existing = await this.readIndexSafe(dir);
    const next = sortByCreatedAtDesc([
      game.meta,
      ...existing.filter((meta) => meta.id !== game.meta.id),
    ]);
    await this.writeIndex(dir, next);
  }

  async delete(id: string): Promise<boolean> {
    const dir = await this.fs.resolveDir();
    const filePath = await this.fs.join(dir, safeSaveFileName(id));
    const existed = await this.fs.exists(filePath);
    if (existed) {
      await this.fs.remove(filePath);
    }

    const existing = await this.readIndexSafe(dir);
    const filtered = existing.filter((meta) => meta.id !== id);
    if (
      filtered.length !== existing.length ||
      (await this.fs.exists(await this.fs.join(dir, INDEX_FILE_NAME)))
    ) {
      await this.writeIndex(dir, filtered);
    }
    return existed;
  }

  private async readIndexSafe(dir: string): Promise<SaveMeta[]> {
    const indexPath = await this.fs.join(dir, INDEX_FILE_NAME);
    if (!(await this.fs.exists(indexPath))) return [];
    try {
      return parseIndexDocument(await this.fs.readTextFile(indexPath)) ?? [];
    } catch {
      return [];
    }
  }

  private async writeIndex(dir: string, saves: readonly SaveMeta[]): Promise<void> {
    const indexPath = await this.fs.join(dir, INDEX_FILE_NAME);
    const doc: DiskSaveIndexDocument = { version: 1, saves: [...saves] };
    await this.fs.writeTextFile(indexPath, JSON.stringify(doc, null, 2));
  }
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
  });
}

/** IndexedDB-backed repository for browser sessions without the 5 MB localStorage cap. */
export class IndexedDbSaveGameRepository implements AsyncSaveGameRepository {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME, { keyPath: "meta.id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        this.dbPromise = null;
        reject(request.error ?? new Error("Failed to open IndexedDB saves database"));
      };
    });
    return this.dbPromise;
  }

  async list(): Promise<SaveMeta[]> {
    const db = await this.openDb();
    const tx = db.transaction(IDB_STORE_NAME, "readonly");
    const store = tx.objectStore(IDB_STORE_NAME);
    const records = (await requestToPromise(store.getAll())) as SaveGame<unknown>[];
    await transactionDone(tx);
    return sortByCreatedAtDesc(records.map((record) => record.meta).filter(isValidSaveMeta));
  }

  async load<TPayload = unknown>(id: string): Promise<SaveGame<TPayload> | null> {
    const db = await this.openDb();
    const tx = db.transaction(IDB_STORE_NAME, "readonly");
    const store = tx.objectStore(IDB_STORE_NAME);
    const record = (await requestToPromise(store.get(id))) as SaveGame<TPayload> | undefined;
    await transactionDone(tx);
    return record ?? null;
  }

  async save<TPayload = unknown>(game: SaveGame<TPayload>): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction(IDB_STORE_NAME, "readwrite");
    const store = tx.objectStore(IDB_STORE_NAME);
    store.put(game);
    await transactionDone(tx);
  }

  async delete(id: string): Promise<boolean> {
    const db = await this.openDb();
    const tx = db.transaction(IDB_STORE_NAME, "readwrite");
    const store = tx.objectStore(IDB_STORE_NAME);
    const existing = await requestToPromise(store.getKey(id));
    if (existing === undefined) {
      await transactionDone(tx);
      return false;
    }
    store.delete(id);
    await transactionDone(tx);
    return true;
  }
}

function wrapLocalSaveRepository(): AsyncSaveGameRepository {
  const repo = new LocalSaveGameRepository();
  return {
    list: async () => repo.list(),
    load: async <TPayload = unknown>(id: string) => repo.load<TPayload>(id),
    save: async <TPayload = unknown>(game: SaveGame<TPayload>) => {
      repo.save(game);
    },
    delete: async (id: string) => repo.delete(id),
  };
}

/** Creates the appropriate save repository for the current runtime (Tauri disk or browser IndexedDB). */
export function createDefaultSaveRepository(): AsyncSaveGameRepository {
  if (isTauriRuntime()) {
    return new DiskSaveGameRepository();
  }
  if (typeof indexedDB !== "undefined") {
    return new IndexedDbSaveGameRepository();
  }
  return wrapLocalSaveRepository();
}
