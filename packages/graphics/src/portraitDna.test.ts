// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  deriveKitPatternForClub,
  generatePlayerPortraitDna,
  isPortraitPatternStyle,
  resolvePortraitRegion,
} from "./portraitDna.js";
import type { PortraitManifest } from "./portraitTypes.js";

function makeManifest(options?: { withBeardsAndAge?: boolean }): PortraitManifest {
  const full = options?.withBeardsAndAge === true;
  return {
    version: 2,
    format: "webp",
    canvas: { width: 640, height: 1280 },
    bustCrop: { x: 160, y: 55, width: 320, height: 320 },
    assets: {
      body: ["01_body/body_skin_01.webp"],
      heads: [
        "02_heads/head_01.webp",
        "02_heads/head_02.webp",
        "02_heads/head_03.webp",
        "02_heads/head_04.webp",
      ],
      eyes: [
        {
          id: "eyes_01",
          sclera: "03_eyes/eyes_01_sclera.webp",
          iris: "03_eyes/eyes_01_iris.webp",
          eyelids: "03_eyes/eyes_01_eyelids.webp",
        },
        {
          id: "eyes_02",
          sclera: "03_eyes/eyes_02_sclera.webp",
          iris: "03_eyes/eyes_02_iris.webp",
          eyelids: "03_eyes/eyes_02_eyelids.webp",
        },
        {
          id: "eyes_03",
          sclera: "03_eyes/eyes_03_sclera.webp",
          iris: "03_eyes/eyes_03_iris.webp",
          eyelids: "03_eyes/eyes_03_eyelids.webp",
        },
      ],
      eyebrows: ["04_eyebrows/brow_01.webp"],
      noses: ["05_noses/nose_01.webp"],
      mouths: [
        {
          id: "mouth_01",
          base: "06_mouths/mouth_01.webp",
          lipMask: "06_mouths/mouth_01_lipmask.webp",
        },
      ],
      hair: [
        { id: "hair_04", front: "07_hair/hair_04_front.webp", back: null },
        { id: "hair_09", front: "07_hair/hair_09_front.webp", back: null },
      ],
      beards: full ? ["08_beards/beard_01.webp", "08_beards/beard_03.webp"] : [],
      jerseys: [
        {
          id: "kit_01",
          base: "09_kits/jerseys/kit_01.webp",
          mask: "09_kits/jerseys/kit_01_mask.webp",
        },
        {
          id: "kit_02",
          base: "09_kits/jerseys/kit_02.webp",
          mask: "09_kits/jerseys/kit_02_mask.webp",
        },
      ],
      shorts: [
        {
          id: "shorts_01",
          base: "09_kits/shorts/shorts_01.webp",
          mask: "09_kits/shorts/shorts_01_mask.webp",
        },
      ],
      socks: [
        {
          id: "socks_01",
          base: "09_kits/socks_boots/socks_01.webp",
          mask: "09_kits/socks_boots/socks_01_mask.webp",
        },
      ],
      boots: ["09_kits/socks_boots/boots_01.webp"],
      patterns: {
        stripes: "09_kits/patterns/stripes_mask.webp",
        hoops: "09_kits/patterns/hoops_mask.webp",
        sash: "09_kits/patterns/sash_mask.webp",
        pinstripes: "09_kits/patterns/pinstripes_mask.webp",
        half_split: "09_kits/patterns/half_split_mask.webp",
        chest_band: "09_kits/patterns/chest_band_mask.webp",
        chevron: "09_kits/patterns/chevron_mask.webp",
        contrast_sleeves: "09_kits/patterns/contrast_sleeves_mask.webp",
      },
      age: full ? ["10_age/age_01.webp", "10_age/age_02.webp", "10_age/age_03.webp"] : [],
    },
    assetMeta: {
      eyes_02: { tags: ["monolid", "narrow", "east_asia"] },
      hair_04: { texture: "straight" },
      hair_09: { texture: "coily" },
      beard_01: { tags: ["stubble"], minAge: 18 },
      beard_03: { tags: ["full"], minAge: 22 },
      age_01: { minAge: 26 },
      age_02: { minAge: 31 },
      age_03: { minAge: 35 },
    },
    palettes: {
      skin: {
        porcelain_rosy: {
          label: "Porcelana",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [180, 110, 110],
          lipStrength: 0.4,
        },
        fair_rosy: {
          label: "Clara",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [180, 110, 110],
          lipStrength: 0.4,
        },
        light_neutral: {
          label: "Neutra",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [176, 104, 96],
          lipStrength: 0.4,
        },
        light_warm: {
          label: "Quente",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [170, 98, 88],
          lipStrength: 0.4,
        },
        olive_light: {
          label: "Oliva Clara",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [164, 96, 86],
          lipStrength: 0.4,
        },
        medium_olive: {
          label: "Oliva",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [158, 92, 82],
          lipStrength: 0.4,
        },
        tan_golden: {
          label: "Bronzeada",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [148, 82, 74],
          lipStrength: 0.4,
        },
        tan_warm: {
          label: "Parda",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [138, 74, 68],
          lipStrength: 0.4,
        },
        caramel_deep: {
          label: "Caramelo",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [124, 68, 62],
          lipStrength: 0.4,
        },
        brown_medium: {
          label: "Marrom",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [116, 65, 60],
          lipStrength: 0.4,
        },
        brown_deep: {
          label: "Negra Média",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [110, 62, 58],
          lipStrength: 0.4,
        },
        dark_ebony: {
          label: "Negra Escura",
          stops: [
            [0, [0, 0, 0]],
            [1, [255, 255, 255]],
          ],
          lipTint: [88, 52, 52],
          lipStrength: 0.4,
        },
      },
      hair: {
        jet_black: [
          [0, [0, 0, 0]],
          [1, [90, 90, 90]],
        ],
        black: [
          [0, [0, 0, 0]],
          [1, [110, 110, 110]],
        ],
        dark_brown: [
          [0, [0, 0, 0]],
          [1, [150, 110, 80]],
        ],
        chestnut: [
          [0, [0, 0, 0]],
          [1, [180, 120, 80]],
        ],
        light_brown: [
          [0, [0, 0, 0]],
          [1, [200, 160, 110]],
        ],
        dirty_blonde: [
          [0, [0, 0, 0]],
          [1, [220, 190, 140]],
        ],
        blonde: [
          [0, [0, 0, 0]],
          [1, [240, 220, 160]],
        ],
        ginger: [
          [0, [0, 0, 0]],
          [1, [230, 140, 90]],
        ],
        salt_pepper: [
          [0, [0, 0, 0]],
          [1, [190, 195, 200]],
        ],
        grey_veteran: [
          [0, [0, 0, 0]],
          [1, [220, 220, 225]],
        ],
      },
      eyes: {
        deep_brown: [46, 30, 22],
        dark_brown: [66, 44, 30],
        brown: [94, 64, 38],
        hazel: [118, 92, 52],
        amber: [152, 106, 48],
        green: [78, 116, 84],
        blue_grey: [88, 112, 132],
        blue: [72, 118, 164],
      },
    },
  };
}

describe("resolvePortraitRegion", () => {
  it("maps ISO codes and slugs to expected regional groups", () => {
    expect(resolvePortraitRegion("JPN")).toBe("east_asia");
    expect(resolvePortraitRegion("NGA")).toBe("sub_saharan_africa");
    expect(resolvePortraitRegion("SWE")).toBe("europe_north");
    expect(resolvePortraitRegion("BRA")).toBe("latam_mixed");
    expect(resolvePortraitRegion("country:MAR")).toBe("mena");
    expect(resolvePortraitRegion("unknown_land")).toBe("global");
    expect(resolvePortraitRegion(undefined)).toBe("global");
  });
});

describe("generatePlayerPortraitDna", () => {
  it("is deterministic for the same athlete and produces variety across athletes", () => {
    const manifest = makeManifest();
    const a1 = generatePlayerPortraitDna(
      { athleteId: "ath_1", name: "Lucas Silva", age: 25, nationId: "BRA" },
      manifest,
    );
    const a2 = generatePlayerPortraitDna(
      { athleteId: "ath_1", name: "Lucas Silva", age: 25, nationId: "BRA" },
      manifest,
    );
    expect(a1).toEqual(a2);
    expect(a1.head).toMatch(/^head_\d+$/);
    expect(a1.beard).toBeNull();
    expect(a1.age).toBeNull();

    const skins = new Set<string>();
    const heads = new Set<string>();
    for (let i = 0; i < 40; i += 1) {
      const dna = generatePlayerPortraitDna(
        { athleteId: `ath_${i}`, name: `Player ${i}`, age: 22 + (i % 14), nationId: "BRA" },
        manifest,
      );
      skins.add(dna.skin);
      heads.add(dna.head);
    }
    expect(skins.size).toBeGreaterThanOrEqual(4);
    expect(heads.size).toBe(4);
  });

  it("respects regional weights for JPN, NGA, SWE", () => {
    const manifest = makeManifest();
    let jpnMonolid = 0;
    let ngaCoily = 0;
    let sweLightSkin = 0;
    const n = 60;
    for (let i = 0; i < n; i += 1) {
      const j = generatePlayerPortraitDna(
        { athleteId: `jp_${i}`, name: `Kenji ${i}`, age: 24, nationId: "JPN" },
        manifest,
      );
      const ng = generatePlayerPortraitDna(
        { athleteId: `ng_${i}`, name: `Chidi ${i}`, age: 24, nationId: "NGA" },
        manifest,
      );
      const sw = generatePlayerPortraitDna(
        { athleteId: `sw_${i}`, name: `Erik ${i}`, age: 24, nationId: "SWE" },
        manifest,
      );
      if (j.eyes === "eyes_02") jpnMonolid += 1;
      if (ng.hair === "hair_09") ngaCoily += 1;
      if (["porcelain_rosy", "fair_rosy", "light_neutral", "light_warm"].includes(sw.skin))
        sweLightSkin += 1;
    }
    expect(jpnMonolid).toBeGreaterThan(n * 0.4);
    expect(ngaCoily).toBeGreaterThan(n * 0.65);
    expect(sweLightSkin).toBeGreaterThan(n * 0.7);
  });

  it("applies age gating rules with full manifest", () => {
    const manifest = makeManifest({ withBeardsAndAge: true });
    for (let i = 0; i < 30; i += 1) {
      const young = generatePlayerPortraitDna(
        { athleteId: `y_${i}`, name: `Kid ${i}`, age: 18, nationId: "BRA" },
        manifest,
      );
      expect(young.age).toBeNull();
      expect(young.beard).not.toBe("beard_03");
      expect(young.hairColor).not.toBe("grey_veteran");
      expect(young.hairColor).not.toBe("salt_pepper");
    }
    const vet = generatePlayerPortraitDna(
      { athleteId: "vet_1", name: "Carlos Vet", age: 37, nationId: "BRA" },
      manifest,
    );
    expect(vet.age).toBe("age_03");
  });

  it("validates pattern styles and derives club patterns deterministically", () => {
    const manifest = makeManifest();
    expect(isPortraitPatternStyle("chevron")).toBe(true);
    expect(isPortraitPatternStyle("contrast_sleeves")).toBe(true);
    expect(isPortraitPatternStyle("polka_dots")).toBe(false);
    const p1 = deriveKitPatternForClub("club_1", "FC Example", manifest);
    const p2 = deriveKitPatternForClub("club_1", "FC Example", manifest);
    expect(p1).toBe(p2);
    expect(isPortraitPatternStyle(p1)).toBe(true);
  });
});
