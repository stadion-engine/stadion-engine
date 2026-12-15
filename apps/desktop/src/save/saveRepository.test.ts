// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SaveGame } from "@stadion-engine/kernel";
import { describe, expect, it } from "vitest";
import { DiskSaveGameRepository, type DiskSaveFs } from "./saveRepository";

function createMemoryDiskFs(): { fs: DiskSaveFs; files: Map<string, string>; dirs: Set<string> } {
  const files = new Map<string, string>();
  const dirs = new Set<string>();
  const root = "/docs/Stadion Engine/Saves";

  const fs: DiskSaveFs = {
    resolveDir: async () => root,
    join: async (...parts: string[]) => parts.join("/").replace(/\/+/g, "/"),
    mkdir: async (path: string) => {
      dirs.add(path);
    },
    exists: async (path: string) => dirs.has(path) || files.has(path),
    readDir: async (path: string) => {
      const prefix = `${path}/`;
      return [...files.keys()]
        .filter((key) => key.startsWith(prefix))
        .map((key) => ({ name: key.slice(prefix.length), isFile: true }));
    },
    readTextFile: async (path: string) => {
      const text = files.get(path);
      if (text === undefined) throw new Error(`Missing file: ${path}`);
      return text;
    },
    writeTextFile: async (path: string, contents: string) => {
      const slash = path.lastIndexOf("/");
      if (slash > 0) dirs.add(path.slice(0, slash));
      files.set(path, contents);
    },
    remove: async (path: string) => {
      files.delete(path);
    },
  };

  return { fs, files, dirs };
}

function makeSave(id: string, createdAt: string, label: string): SaveGame<{ round: number }> {
  return {
    meta: {
      id,
      createdAt,
      engineVersion: "0.7.0",
      sportId: "football",
      sportVersion: "0.7.0",
      seed: 123,
      label,
    },
    payload: { round: 5 },
  };
}

describe("DiskSaveGameRepository", () => {
  it("saves, lists newest-first, loads, overwrites without duplicate index entries, and deletes", async () => {
    const { fs, files } = createMemoryDiskFs();
    const repo = new DiskSaveGameRepository(fs);

    expect(await repo.list()).toEqual([]);

    const older = makeSave("save-1", "2026-12-10T10:00:00.000Z", "Older");
    const newer = makeSave("save-2", "2026-12-12T10:00:00.000Z", "Newer");

    await repo.save(older);
    await repo.save(newer);

    const list1 = await repo.list();
    expect(list1.map((m) => m.id)).toEqual(["save-2", "save-1"]);

    // Overwrite save-1 with a newer timestamp and verify no duplicate entry in index.
    const updated = makeSave("save-1", "2026-12-15T10:00:00.000Z", "Updated");
    await repo.save(updated);

    const list2 = await repo.list();
    expect(list2.map((m) => [m.id, m.label])).toEqual([
      ["save-1", "Updated"],
      ["save-2", "Newer"],
    ]);

    const loaded = await repo.load<{ round: number }>("save-1");
    expect(loaded?.meta.label).toBe("Updated");
    expect(loaded?.payload.round).toBe(5);

    expect(await repo.delete("save-1")).toBe(true);
    expect(await repo.delete("save-1")).toBe(false);
    expect(await repo.load("save-1")).toBeNull();
    expect((await repo.list()).map((m) => m.id)).toEqual(["save-2"]);
    expect(files.has("/docs/Stadion Engine/Saves/save-1.json")).toBe(false);
  });

  it("rebuilds index.json by scanning save files when index.json is missing", async () => {
    const { fs, files } = createMemoryDiskFs();
    const repo = new DiskSaveGameRepository(fs);

    await repo.save(makeSave("alpha", "2026-12-01T10:00:00.000Z", "Alpha"));
    await repo.save(makeSave("beta", "2026-12-02T10:00:00.000Z", "Beta"));

    files.delete("/docs/Stadion Engine/Saves/index.json");

    const rebuilt = await repo.list();
    expect(rebuilt.map((m) => m.id)).toEqual(["beta", "alpha"]);
    expect(files.has("/docs/Stadion Engine/Saves/index.json")).toBe(true);
  });
});
