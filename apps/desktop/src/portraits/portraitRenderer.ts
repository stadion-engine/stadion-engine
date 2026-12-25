// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  PortraitDna,
  PortraitKitColors,
  PortraitManifest,
  PortraitPaletteStop,
} from "@stadion-engine/graphics";

const PORTRAITS_BASE_URL = "/portraits";
const MANIFEST_URL = `${PORTRAITS_BASE_URL}/portrait_manifest.json`;
const MAX_CACHE_ENTRIES = 400;

let manifestPromise: Promise<PortraitManifest | null> | null = null;
const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
const lutCache = new Map<string, Uint8Array>();
const renderCache = new Map<string, string>();

function canUseCanvas(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

export function loadPortraitManifest(): Promise<PortraitManifest | null> {
  if (!canUseCanvas()) return Promise.resolve(null);
  if (manifestPromise) return manifestPromise;
  manifestPromise = fetch(MANIFEST_URL)
    .then(async (res) => {
      if (!res.ok) return null;
      return (await res.json()) as PortraitManifest;
    })
    .catch(() => null);
  return manifestPromise;
}

function loadImage(relPath: string): Promise<HTMLImageElement | null> {
  const existing = imageCache.get(relPath);
  if (existing) return existing;
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `${PORTRAITS_BASE_URL}/${relPath}`;
  });
  imageCache.set(relPath, promise);
  return promise;
}

function buildGradientLut(cacheKey: string, stops: readonly PortraitPaletteStop[]): Uint8Array {
  const cached = lutCache.get(cacheKey);
  if (cached) return cached;
  const lut = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i += 1) {
    const t = i / 255;
    let s0 = stops[0]!;
    let s1 = stops[stops.length - 1]!;
    for (let k = 0; k < stops.length - 1; k += 1) {
      const a = stops[k]!;
      const b = stops[k + 1]!;
      if (t >= a[0] && t <= b[0]) {
        s0 = a;
        s1 = b;
        break;
      }
    }
    const span = Math.max(1e-5, s1[0] - s0[0]);
    const f = Math.min(1, Math.max(0, (t - s0[0]) / span));
    const idx = i * 3;
    lut[idx] = Math.round(s0[1][0] + (s1[1][0] - s0[1][0]) * f);
    lut[idx + 1] = Math.round(s0[1][1] + (s1[1][1] - s0[1][1]) * f);
    lut[idx + 2] = Math.round(s0[1][2] + (s1[1][2] - s0[1][2]) * f);
  }
  lutCache.set(cacheKey, lut);
  return lut;
}

function hexToRgb(hex: string): readonly [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    return [
      parseInt(clean[0]! + clean[0]!, 16) || 0,
      parseInt(clean[1]! + clean[1]!, 16) || 0,
      parseInt(clean[2]! + clean[2]!, 16) || 0,
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function tintClothPixel(
  gray: number,
  target: readonly [number, number, number],
  out: Uint8ClampedArray,
  offset: number,
): void {
  const midRef = 104;
  let r: number;
  let g: number;
  let b: number;
  if (gray <= midRef) {
    const scale = Math.pow(gray / midRef, 1.15);
    r = target[0] * scale;
    g = target[1] * scale;
    b = target[2] * scale;
  } else {
    const hiT = Math.pow(Math.min(1, Math.max(0, (gray - midRef) / (255 - midRef))), 0.9);
    const hiR = target[0] * 0.35 + 255 * 0.65;
    const hiG = target[1] * 0.35 + 255 * 0.65;
    const hiB = target[2] * 0.35 + 255 * 0.65;
    r = target[0] + (hiR - target[0]) * hiT;
    g = target[1] + (hiG - target[1]) * hiT;
    b = target[2] + (hiB - target[2]) * hiT;
  }
  const outlineW = Math.min(1, Math.max(0, (gray - 28) / 36));
  const factor = 0.35 + 0.65 * outlineW;
  out[offset] = Math.min(255, Math.max(0, Math.round(r * factor)));
  out[offset + 1] = Math.min(255, Math.max(0, Math.round(g * factor)));
  out[offset + 2] = Math.min(255, Math.max(0, Math.round(b * factor)));
}

function createCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function drawTintedLut(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  lut: Uint8Array,
  scratch: HTMLCanvasElement,
  lipOverlay?: { img: HTMLImageElement; tint: readonly [number, number, number]; strength: number },
  crop?: { x: number; y: number; width: number; height: number },
): void {
  const sctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!sctx) return;
  sctx.clearRect(0, 0, w, h);
  if (crop) {
    sctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, w, h);
  } else {
    sctx.drawImage(img, 0, 0, w, h);
  }
  const imgData = sctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  let lipData: Uint8ClampedArray | null = null;
  if (lipOverlay) {
    const lc = createCanvas(w, h);
    const lctx = lc.getContext("2d", { willReadFrequently: true });
    if (lctx) {
      if (crop) {
        lctx.drawImage(lipOverlay.img, crop.x, crop.y, crop.width, crop.height, 0, 0, w, h);
      } else {
        lctx.drawImage(lipOverlay.img, 0, 0, w, h);
      }
      lipData = lctx.getImageData(0, 0, w, h).data;
    }
  }

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]!;
    if (a === 0) continue;
    const gIdx = data[i]! * 3;
    let r = lut[gIdx]!;
    let g = lut[gIdx + 1]!;
    let b = lut[gIdx + 2]!;
    if (lipData && lipOverlay) {
      const lm = (lipData[i + 3]! / 255) * lipOverlay.strength;
      if (lm > 0.004) {
        const sr = r * 0.45 + lipOverlay.tint[0] * 0.55;
        const sg = g * 0.45 + lipOverlay.tint[1] * 0.55;
        const sb = b * 0.45 + lipOverlay.tint[2] * 0.55;
        r = Math.round(r * (1 - lm) + sr * lm);
        g = Math.round(g * (1 - lm) + sg * lm);
        b = Math.round(b * (1 - lm) + sb * lm);
      }
    }
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }

  sctx.putImageData(imgData, 0, 0);
  ctx.drawImage(scratch, 0, 0);
}

function drawTintedIris(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  irisRgb: readonly [number, number, number],
  scratch: HTMLCanvasElement,
  crop?: { x: number; y: number; width: number; height: number },
): void {
  const sctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!sctx) return;
  sctx.clearRect(0, 0, w, h);
  if (crop) {
    sctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, w, h);
  } else {
    sctx.drawImage(img, 0, 0, w, h);
  }
  const imgData = sctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const ig = data[i]! / 255;
    if (ig > 0.78) {
      const v = Math.min(255, Math.round(ig * 255));
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    } else {
      const mul = 0.2 + 1.4 * ig;
      data[i] = Math.min(255, Math.round(irisRgb[0] * mul));
      data[i + 1] = Math.min(255, Math.round(irisRgb[1] * mul));
      data[i + 2] = Math.min(255, Math.round(irisRgb[2] * mul));
    }
  }
  sctx.putImageData(imgData, 0, 0);
  ctx.drawImage(scratch, 0, 0);
}

function drawKitPiece(
  ctx: CanvasRenderingContext2D,
  baseImg: HTMLImageElement,
  maskImg: HTMLImageElement | null,
  patternImg: HTMLImageElement | null,
  w: number,
  h: number,
  primaryHex: string,
  secondaryHex: string | null,
  trimHex: string,
  scratch: HTMLCanvasElement,
  crop?: { x: number; y: number; width: number; height: number },
): void {
  const sctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!sctx) return;

  const drawCropped = (target: CanvasRenderingContext2D, img: HTMLImageElement) => {
    target.clearRect(0, 0, w, h);
    if (crop) {
      target.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, w, h);
    } else {
      target.drawImage(img, 0, 0, w, h);
    }
  };

  drawCropped(sctx, baseImg);
  const imgData = sctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  let maskData: Uint8ClampedArray | null = null;
  if (maskImg) {
    const mc = createCanvas(w, h);
    const mctx = mc.getContext("2d", { willReadFrequently: true });
    if (mctx) {
      drawCropped(mctx, maskImg);
      maskData = mctx.getImageData(0, 0, w, h).data;
    }
  }

  let patData: Uint8ClampedArray | null = null;
  if (patternImg && secondaryHex) {
    const pc = createCanvas(w, h);
    const pctx = pc.getContext("2d", { willReadFrequently: true });
    if (pctx) {
      drawCropped(pctx, patternImg);
      patData = pctx.getImageData(0, 0, w, h).data;
    }
  }

  const pRgb = hexToRgb(primaryHex);
  const sRgb = secondaryHex ? hexToRgb(secondaryHex) : pRgb;
  const tRgb = hexToRgb(trimHex);
  const tmpP = new Uint8ClampedArray(3);
  const tmpS = new Uint8ClampedArray(3);
  const tmpT = new Uint8ClampedArray(3);

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const gray = data[i]!;
    tintClothPixel(gray, pRgb, tmpP, 0);
    let r = tmpP[0]!;
    let g = tmpP[1]!;
    let b = tmpP[2]!;

    if (patData) {
      const pm = patData[i + 3]! / 255;
      if (pm > 0.004) {
        tintClothPixel(gray, sRgb, tmpS, 0);
        r = Math.round(r * (1 - pm) + tmpS[0]! * pm);
        g = Math.round(g * (1 - pm) + tmpS[1]! * pm);
        b = Math.round(b * (1 - pm) + tmpS[2]! * pm);
      }
    }

    if (maskData) {
      const tm = maskData[i + 2]! / 255;
      if (tm > 0.004) {
        tintClothPixel(gray, tRgb, tmpT, 0);
        r = Math.round(r * (1 - tm) + tmpT[0]! * tm);
        g = Math.round(g * (1 - tm) + tmpT[1]! * tm);
        b = Math.round(b * (1 - tm) + tmpT[2]! * tm);
      }
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }

  sctx.putImageData(imgData, 0, 0);
  ctx.drawImage(scratch, 0, 0);
}

function lruSet(key: string, value: string): void {
  if (renderCache.has(key)) {
    renderCache.delete(key);
  } else if (renderCache.size >= MAX_CACHE_ENTRIES) {
    const first = renderCache.keys().next().value;
    if (first !== undefined) renderCache.delete(first);
  }
  renderCache.set(key, value);
}

export interface RenderPortraitOptions {
  manifest: PortraitManifest;
  dna: PortraitDna;
  kit: PortraitKitColors;
  mode: "bust" | "profile" | "full";
  width: number;
  height: number;
}

const DEFAULT_PROFILE_CROP = { x: 132, y: 50, width: 376, height: 814 };

export async function renderPortraitDataUrl(
  options: RenderPortraitOptions,
): Promise<string | null> {
  if (!canUseCanvas()) return null;
  const { manifest, dna, kit, mode, width, height } = options;

  const cacheKey = JSON.stringify([
    manifest.version,
    mode,
    width,
    height,
    dna.skin,
    dna.hairColor,
    dna.eyeColor,
    dna.head,
    dna.eyes,
    dna.eyebrows,
    dna.nose,
    dna.mouth,
    dna.hair,
    dna.beard,
    dna.age,
    dna.jersey,
    dna.shorts,
    dna.socks,
    dna.boots,
    kit.primary,
    kit.secondary,
    kit.trim,
    kit.shorts ?? kit.secondary,
    kit.socks ?? kit.primary,
    kit.style ?? "solid",
  ]);

  const cached = renderCache.get(cacheKey);
  if (cached) {
    lruSet(cacheKey, cached);
    return cached;
  }

  const crop =
    mode === "bust"
      ? manifest.bustCrop
      : mode === "profile"
        ? (manifest.profileCrop ?? DEFAULT_PROFILE_CROP)
        : undefined;
  const skinPreset = manifest.palettes.skin[dna.skin] ?? Object.values(manifest.palettes.skin)[0]!;
  const hairStops =
    manifest.palettes.hair[dna.hairColor] ?? Object.values(manifest.palettes.hair)[0]!;
  const eyeColor =
    manifest.palettes.eyes[dna.eyeColor] ?? Object.values(manifest.palettes.eyes)[0]!;

  const skinLut = buildGradientLut(`skin:${dna.skin}`, skinPreset.stops);
  const hairLut = buildGradientLut(`hair:${dna.hairColor}`, hairStops);

  const hairAsset = dna.hair ? (manifest.assets.hair.find((h) => h.id === dna.hair) ?? null) : null;
  const eyeAsset = dna.eyes ? (manifest.assets.eyes.find((e) => e.id === dna.eyes) ?? null) : null;
  const mouthAsset = dna.mouth
    ? (manifest.assets.mouths.find((m) => m.id === dna.mouth) ?? null)
    : null;
  const jerseyAsset =
    manifest.assets.jerseys.find((j) => j.id === dna.jersey) ?? manifest.assets.jerseys[0] ?? null;
  const shortsAsset =
    manifest.assets.shorts.find((s) => s.id === dna.shorts) ?? manifest.assets.shorts[0] ?? null;
  const socksAsset =
    manifest.assets.socks.find((s) => s.id === dna.socks) ?? manifest.assets.socks[0] ?? null;
  const bootsPath =
    manifest.assets.boots.find((b) => b.endsWith(`/${dna.boots}.webp`)) ??
    manifest.assets.boots[0] ??
    null;
  const headPath =
    manifest.assets.heads.find((h) => h.endsWith(`/${dna.head}.webp`)) ??
    manifest.assets.heads[0] ??
    null;
  const bodyPath = manifest.assets.body[0] ?? null;
  const browPath = dna.eyebrows
    ? (manifest.assets.eyebrows.find((b) => b.endsWith(`/${dna.eyebrows}.webp`)) ?? null)
    : null;
  const nosePath = dna.nose
    ? (manifest.assets.noses.find((n) => n.endsWith(`/${dna.nose}.webp`)) ?? null)
    : null;
  const beardPath = dna.beard
    ? (manifest.assets.beards.find((b) => b.endsWith(`/${dna.beard}.webp`)) ?? null)
    : null;
  const agePath = dna.age
    ? (manifest.assets.age.find((a) => a.endsWith(`/${dna.age}.webp`)) ?? null)
    : null;
  const patternPath =
    kit.style && kit.style !== "solid" ? (manifest.assets.patterns[kit.style] ?? null) : null;

  const opt = (p: string | null | undefined) => (p ? loadImage(p) : Promise.resolve(null));

  const [
    hairBackImg,
    bodyImg,
    socksImg,
    socksMaskImg,
    bootsImg,
    shortsImg,
    shortsMaskImg,
    jerseyImg,
    jerseyMaskImg,
    patternImg,
    headImg,
    ageImg,
    noseImg,
    mouthImg,
    lipMaskImg,
    scleraImg,
    irisImg,
    eyelidsImg,
    browImg,
    beardImg,
    hairFrontImg,
  ] = await Promise.all([
    opt(hairAsset?.back),
    opt(bodyPath),
    mode === "full" ? opt(socksAsset?.base) : Promise.resolve(null),
    mode === "full" ? opt(socksAsset?.mask) : Promise.resolve(null),
    mode === "full" ? opt(bootsPath) : Promise.resolve(null),
    mode !== "bust" ? opt(shortsAsset?.base) : Promise.resolve(null),
    mode !== "bust" ? opt(shortsAsset?.mask) : Promise.resolve(null),
    opt(jerseyAsset?.base),
    opt(jerseyAsset?.mask),
    opt(patternPath),
    opt(headPath),
    opt(agePath),
    opt(nosePath),
    opt(mouthAsset?.base),
    opt(mouthAsset?.lipMask),
    opt(eyeAsset?.sclera),
    opt(eyeAsset?.iris),
    opt(eyeAsset?.eyelids),
    opt(browPath),
    opt(beardPath),
    opt(hairAsset?.front),
  ]);

  const outCanvas = createCanvas(width, height);
  const ctx = outCanvas.getContext("2d");
  if (!ctx) return null;
  const scratch = createCanvas(width, height);

  // Z=0: ground shadow (full body only)
  if (mode === "full") {
    ctx.save();
    ctx.translate(width * 0.5, height * (2662 / 2816));
    ctx.scale(width * 0.28, height * 0.018);
    const grad = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1);
    grad.addColorStop(0, "rgba(0,0,0,0.52)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Z=1: hair_back
  if (hairBackImg)
    drawTintedLut(ctx, hairBackImg, width, height, hairLut, scratch, undefined, crop);
  // Z=2: body_skin
  if (bodyImg) drawTintedLut(ctx, bodyImg, width, height, skinLut, scratch, undefined, crop);
  // Z=3: socks
  if (socksImg) {
    drawKitPiece(
      ctx,
      socksImg,
      socksMaskImg,
      null,
      width,
      height,
      kit.socks ?? kit.primary,
      null,
      kit.trim,
      scratch,
      crop,
    );
  }
  // Z=4: boots
  if (bootsImg) {
    if (crop) {
      ctx.drawImage(bootsImg, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
    } else {
      ctx.drawImage(bootsImg, 0, 0, width, height);
    }
  }
  // Z=5: shorts
  if (shortsImg) {
    drawKitPiece(
      ctx,
      shortsImg,
      shortsMaskImg,
      null,
      width,
      height,
      kit.shorts ?? kit.secondary,
      null,
      kit.trim,
      scratch,
      crop,
    );
  }
  // Z=6: jersey
  if (jerseyImg) {
    drawKitPiece(
      ctx,
      jerseyImg,
      jerseyMaskImg,
      patternImg,
      width,
      height,
      kit.primary,
      kit.secondary,
      kit.trim,
      scratch,
      crop,
    );
  }
  // Z=7: head_base
  if (headImg) drawTintedLut(ctx, headImg, width, height, skinLut, scratch, undefined, crop);
  // Z=8: age_details
  if (ageImg) {
    if (crop) {
      ctx.drawImage(ageImg, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
    } else {
      ctx.drawImage(ageImg, 0, 0, width, height);
    }
  }
  // Z=9: nose
  if (noseImg) drawTintedLut(ctx, noseImg, width, height, skinLut, scratch, undefined, crop);
  // Z=10: mouth (+ lip tint)
  if (mouthImg) {
    drawTintedLut(
      ctx,
      mouthImg,
      width,
      height,
      skinLut,
      scratch,
      lipMaskImg
        ? { img: lipMaskImg, tint: skinPreset.lipTint, strength: skinPreset.lipStrength }
        : undefined,
      crop,
    );
  }
  // Z=11: eyes_sclera
  if (scleraImg) {
    if (crop) {
      ctx.drawImage(scleraImg, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
    } else {
      ctx.drawImage(scleraImg, 0, 0, width, height);
    }
  }
  // Z=12: eyes_iris
  if (irisImg) drawTintedIris(ctx, irisImg, width, height, eyeColor, scratch, crop);
  // Z=13: eyes_eyelids
  if (eyelidsImg) drawTintedLut(ctx, eyelidsImg, width, height, skinLut, scratch, undefined, crop);
  // Z=14: eyebrows
  if (browImg) drawTintedLut(ctx, browImg, width, height, hairLut, scratch, undefined, crop);
  // Z=15: beard
  if (beardImg) drawTintedLut(ctx, beardImg, width, height, hairLut, scratch, undefined, crop);
  // Z=16: hair_front
  if (hairFrontImg)
    drawTintedLut(ctx, hairFrontImg, width, height, hairLut, scratch, undefined, crop);

  const url = outCanvas.toDataURL("image/png");
  lruSet(cacheKey, url);
  return url;
}
