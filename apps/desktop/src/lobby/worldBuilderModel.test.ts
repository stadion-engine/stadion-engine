// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { parseUserDataPackManifestEntry, type UserDataPackEntry } from "../userData/listDataPacks";
import {
  buildWorldPackTree,
  collectSubtreePaths,
  evaluateWorldSelection,
  isRestrictiveLicense,
  subtreeSelectionState,
} from "./worldBuilderModel";

function makeEntry(overrides: Partial<UserDataPackEntry> = {}): UserDataPackEntry {
  return {
    id: overrides.id ?? "pack-a",
    path: overrides.path ?? `/packs/${overrides.id ?? "pack-a"}`,
    name: overrides.name ?? "Pack A",
    type: overrides.type ?? "country",
    scope: overrides.scope ?? { code: "BRA" },
    playable: overrides.playable ?? true,
    standalone: overrides.standalone ?? false,
    sport: overrides.sport ?? "football",
    license: overrides.license ?? "MIT",
    links: overrides.links ?? [],
    fallbackScopes: overrides.fallbackScopes ?? [],
    validManifest: overrides.validManifest ?? true,
    teams: null,
    ...overrides,
  };
}

describe("worldBuilderModel", () => {
  it("rejects legacy manifests missing type and avoids CSV team counts on discovery", () => {
    const legacy = parseUserDataPackManifestEntry(
      {
        schemaVersion: 2,
        id: "legacy-pack",
        name: "Legacy Pack",
        sport: "football",
        license: "MIT",
        author: "Test",
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      "legacy-pack",
      "/packs/legacy-pack",
    );
    expect(legacy.validManifest).toBe(false);
    expect(legacy.manifestError).toContain("missing_pack_type");
    expect(legacy.teams).toBeNull();

    const modern = parseUserDataPackManifestEntry(
      {
        schemaVersion: 2,
        id: "bra-2026",
        name: "Brasil 2026",
        type: "country",
        scope: { code: "BRA", countryCode: "BRA" },
        sport: "football",
        license: "Fair use",
        author: "Community",
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      "bra-2026",
      "/packs/bra-2026",
    );
    expect(modern.validManifest).toBe(true);
    expect(modern.type).toBe("country");
    expect(modern.scope?.code).toBe("BRA");
    expect(modern.teams).toBeNull();
    expect(isRestrictiveLicense(modern.license)).toBe(true);
    expect(isRestrictiveLicense("Procedural (100% Fictional)")).toBe(false);
  });

  it("nests continental -> country -> region -> local recursively and separates atlas/incompatible", () => {
    const atlas = makeEntry({
      id: "atlas-global",
      name: "Atlas",
      type: "atlas",
      scope: { code: "WORLD" },
      playable: false,
    });
    const broken = makeEntry({
      id: "old-pack",
      name: "Old Pack",
      type: null,
      scope: null,
      validManifest: false,
      manifestError: "missing_pack_type",
    });
    const continental = makeEntry({
      id: "conmebol",
      name: "Sul-América",
      type: "continental",
      scope: { code: "CONMEBOL" },
      links: [
        {
          competitionId: "lib",
          targetType: "country",
          targetScope: "BRA",
          slots: 4,
          source: { kind: "ranking" },
        },
      ],
    });
    const country = makeEntry({
      id: "bra",
      name: "Brasil",
      type: "country",
      scope: { code: "BRA", parentScope: "CONMEBOL" },
    });
    const region = makeEntry({
      id: "br-sp",
      name: "São Paulo",
      type: "region",
      scope: { code: "BR-SP", parentScope: "BRA" },
    });
    const local = makeEntry({
      id: "br-sp-cps",
      name: "Campinas",
      type: "local",
      scope: { code: "BR-SP-CPS", parentScope: "BR-SP" },
    });

    const tree = buildWorldPackTree([local, broken, country, region, continental, atlas]);
    expect(tree.atlas.map((a) => a.id)).toEqual(["atlas-global"]);
    expect(tree.incompatible.map((i) => i.id)).toEqual(["old-pack"]);
    expect(tree.playableRoots).toHaveLength(1);
    expect(tree.playableRoots[0]?.entry.id).toBe("conmebol");
    expect(tree.playableRoots[0]?.children[0]?.entry.id).toBe("bra");
    expect(tree.playableRoots[0]?.children[0]?.children[0]?.entry.id).toBe("br-sp");
    expect(tree.playableRoots[0]?.children[0]?.children[0]?.children[0]?.entry.id).toBe(
      "br-sp-cps",
    );

    const root = tree.playableRoots[0]!;
    expect(collectSubtreePaths(root)).toEqual([
      "/packs/conmebol",
      "/packs/bra",
      "/packs/br-sp",
      "/packs/br-sp-cps",
    ]);
    expect(subtreeSelectionState(root, new Set())).toBe("none");
    expect(subtreeSelectionState(root, new Set([root.entry.path]))).toBe("partial");
    expect(subtreeSelectionState(root, new Set(collectSubtreePaths(root)))).toBe("all");
  });

  it("detects duplicate scopes, cycles, and missing link coverage in real-time preview", () => {
    const bra1 = makeEntry({
      id: "bra-1",
      name: "Brasil 1",
      type: "country",
      scope: { code: "BRA" },
    });
    const bra2 = makeEntry({
      id: "bra-2",
      name: "Brasil 2",
      type: "country",
      scope: { code: "BRA" },
    });
    const dupEval = evaluateWorldSelection([bra1, bra2], new Set([bra1.path, bra2.path]), true);
    expect(dupEval.canProceed).toBe(false);
    expect(dupEval.duplicateScopeConflicts).toHaveLength(1);

    const cycA = makeEntry({
      id: "cyc-a",
      name: "Cycle A",
      type: "region",
      scope: { code: "A" },
      links: [
        {
          competitionId: "ca",
          targetType: "region",
          targetScope: "B",
          slots: 1,
          source: { kind: "ranking" },
        },
      ],
    });
    const cycB = makeEntry({
      id: "cyc-b",
      name: "Cycle B",
      type: "region",
      scope: { code: "B" },
      links: [
        {
          competitionId: "cb",
          targetType: "region",
          targetScope: "A",
          slots: 1,
          source: { kind: "ranking" },
        },
      ],
    });
    const cycEval = evaluateWorldSelection([cycA, cycB], new Set([cycA.path, cycB.path]), true);
    expect(cycEval.canProceed).toBe(false);
    expect(cycEval.cyclePackNames.sort()).toEqual(["Cycle A", "Cycle B"]);

    const parentWithMissing = makeEntry({
      id: "cont",
      name: "Continental",
      type: "continental",
      scope: { code: "SA" },
      license: "Proprietary",
      links: [
        {
          competitionId: "cup",
          targetType: "country",
          targetScope: "BRA",
          slots: 2,
          source: { kind: "ranking" },
        },
        {
          competitionId: "cup",
          targetType: "country",
          targetScope: "ARG",
          slots: 2,
          source: { kind: "ranking" },
        },
      ],
    });
    const blockedWithoutGen = evaluateWorldSelection(
      [parentWithMissing, bra1],
      new Set([parentWithMissing.path, bra1.path]),
      false,
    );
    expect(blockedWithoutGen.canProceed).toBe(false);
    expect(blockedWithoutGen.completeness[0]).toMatchObject({ loadedTargets: 1, totalTargets: 2 });
    expect(blockedWithoutGen.uncoveredMissingScopes).toEqual([
      { parentName: "Continental", targetScope: "ARG" },
    ]);
    expect(blockedWithoutGen.restrictiveLicenses).toHaveLength(1);

    const allowedWithGen = evaluateWorldSelection(
      [parentWithMissing, bra1],
      new Set([parentWithMissing.path, bra1.path]),
      true,
    );
    expect(allowedWithGen.canProceed).toBe(true);
  });
});
