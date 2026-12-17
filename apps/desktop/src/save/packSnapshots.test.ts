// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SaveGame, SavePackSnapshotMeta } from "@stadion-engine/kernel";
import { describe, expect, it } from "vitest";
import { compareSavePackSnapshots, computeFileMapSha256 } from "./packSnapshots";
import { DiskSaveGameRepository, type DiskSaveFs } from "./saveRepository";

function createMemoryDiskFs(): { fs: DiskSaveFs; files: Map<string, string> } {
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

  return { fs, files };
}

describe("packSnapshots & integrity checks (v0.9 phase 6)", () => {
  it("computes deterministic SHA-256 digests over file maps regardless of insertion order", async () => {
    const mapA = new Map<string, string>([
      ["manifest.json", '{"id":"bra-2026","version":"1.0.0"}'],
      ["teams.csv", "id,name\nfla,Flamengo"],
      ["competitions.json", '{"competitions":[]}'],
    ]);
    const mapB = new Map<string, string>([
      ["competitions.json", '{"competitions":[]}'],
      ["teams.csv", "id,name\nfla,Flamengo"],
      ["manifest.json", '{"id":"bra-2026","version":"1.0.0"}'],
    ]);
    const mapModified = new Map<string, string>([
      ["manifest.json", '{"id":"bra-2026","version":"1.1.0"}'],
      ["teams.csv", "id,name\nfla,Flamengo"],
      ["competitions.json", '{"competitions":[]}'],
    ]);

    const hashA = await computeFileMapSha256(mapA);
    const hashB = await computeFileMapSha256(mapB);
    const hashMod = await computeFileMapSha256(mapModified);

    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashMod);
  });

  it("compares save pack snapshots against disk packs (unchanged, updated, removed)", () => {
    const snapshots: SavePackSnapshotMeta[] = [
      {
        id: "bra-2026",
        name: "Brasil 2026",
        version: "1.0.0",
        type: "country",
        scopeCode: "BRA",
        fileHash: "aaaa",
      },
      {
        id: "br-sp-2026",
        name: "Paulistão 2026",
        version: "1.0.0",
        type: "region",
        scopeCode: "BR-SP",
        fileHash: "bbbb",
      },
      {
        id: "conmebol-2026",
        name: "Continental",
        version: "1.0.0",
        type: "continental",
        scopeCode: "CONMEBOL",
        fileHash: "cccc",
      },
    ];

    const onDisk = new Map<string, { fileHash: string; version?: string }>([
      ["bra-2026", { fileHash: "aaaa", version: "1.0.0" }],
      ["br-sp-2026", { fileHash: "bbbb-edited", version: "1.1.0" }],
    ]);

    const report = compareSavePackSnapshots(snapshots, onDisk);
    expect(report.map((r) => r.status)).toEqual(["unchanged", "updated", "removed"]);
    expect(report[1]?.currentVersion).toBe("1.1.0");
    expect(report[2]?.currentVersion).toBeUndefined();
  });

  it("persists and lists packSnapshots inside SaveMeta via DiskSaveGameRepository", async () => {
    const { fs } = createMemoryDiskFs();
    const repo = new DiskSaveGameRepository(fs);

    const save: SaveGame<{ ok: boolean }> = {
      meta: {
        id: "world-save-1",
        createdAt: "2026-12-16T10:00:00.000Z",
        engineVersion: "0.9.0",
        sportId: "football",
        sportVersion: "0.9.0",
        seed: 77,
        label: "Temporada 2026 · Brasil",
        packSnapshots: [
          {
            id: "bra-2026",
            name: "Brasil 2026",
            version: "1.0.0",
            type: "country",
            scopeCode: "BRA",
            fileHash: "deadbeef".repeat(8),
          },
        ],
      },
      payload: { ok: true },
    };

    await repo.save(save);
    const listed = await repo.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.packSnapshots).toEqual(save.meta.packSnapshots);
  });
});
