// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackCrestAsset } from "@stadion-engine/data";
import { curatedBraUfFlag } from "./geo/bra-uf-flags.js";
import type { FlagSpec } from "./types.js";

function hashKey(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Pulls the visible palette out of any geometric flag spec. */
export function colorsFromFlag(spec: FlagSpec): string[] {
  switch (spec.kind) {
    case "h3":
    case "v3":
    case "diag":
      return [...spec.colors];
    case "h2":
    case "v2":
      return [...spec.colors];
    case "cross":
      return spec.inner ? [spec.bg, spec.fg, spec.inner] : [spec.bg, spec.fg];
    case "saltire":
      return [spec.bg, spec.fg];
    case "canton":
      return [spec.stripeA, spec.stripeB, spec.canton, spec.emblem];
    case "disc":
      return spec.stripe ? [spec.bg, spec.fg, spec.stripe] : [spec.bg, spec.fg];
    case "chevron":
      return [spec.chevron, spec.top, spec.bottom];
    case "diamond":
      return [spec.bg, spec.diamond, spec.center];
  }
}

function paletteTriplet(colors: readonly string[], seed: number): [string, string, string] {
  const fillers = ["#FFFFFF", "#111111", "#C9A227"] as const;
  const base = colors.length > 0 ? [...colors] : [...fillers];
  while (base.length < 3) {
    base.push(fillers[base.length % fillers.length]!);
  }
  const a = base[seed % base.length]!;
  const b = base[(seed + 1 + Math.floor(seed / 7)) % base.length]!;
  const c = base[(seed + 2 + Math.floor(seed / 13)) % base.length]!;
  // Prefer distinct colors when the parent palette allows it.
  if (a !== b && b !== c) return [a, b, c];
  if (a !== b) return [a, b, fillers.find((f) => f !== a && f !== b) ?? "#333333"];
  return [a, fillers[0], fillers[1]];
}

/**
 * Regional flag: curated geometric approx when available (e.g. Brazilian UFs),
 * otherwise a deterministic layout derived from the parent country palette.
 */
export function regionFlagSpec(parent: FlagSpec, regionKey: string): FlagSpec {
  const curated = curatedBraUfFlag(regionKey);
  if (curated) return curated;

  const seed = hashKey(regionKey);
  const [c1, c2, c3] = paletteTriplet(colorsFromFlag(parent), seed);
  switch (seed % 7) {
    case 0:
      return { kind: "h3", colors: [c1, c2, c3] };
    case 1:
      return { kind: "v3", colors: [c1, c2, c3] };
    case 2:
      return { kind: "h2", colors: [c1, c2] };
    case 3:
      return { kind: "v2", colors: [c1, c3] };
    case 4:
      return { kind: "diag", colors: [c1, c2, c3] };
    case 5:
      return { kind: "chevron", chevron: c1, top: c2, bottom: c3 };
    default:
      return { kind: "disc", bg: c1, fg: c2, stripe: c3 };
  }
}

/** Renders a clean 36x24 geometric SVG flag asset from a declarative `FlagSpec`. */
export function renderFlagSvg(spec: FlagSpec): DataPackCrestAsset {
  let body = "";
  switch (spec.kind) {
    case "h3": {
      const [c1, c2, c3] = spec.colors;
      body = `<rect width="36" height="8" fill="${c1}"/><rect y="8" width="36" height="8" fill="${c2}"/><rect y="16" width="36" height="8" fill="${c3}"/>`;
      break;
    }
    case "v3": {
      const [c1, c2, c3] = spec.colors;
      body = `<rect width="12" height="24" fill="${c1}"/><rect x="12" width="12" height="24" fill="${c2}"/><rect x="24" width="12" height="24" fill="${c3}"/>`;
      break;
    }
    case "h2": {
      const [c1, c2] = spec.colors;
      body = `<rect width="36" height="12" fill="${c1}"/><rect y="12" width="36" height="12" fill="${c2}"/>`;
      break;
    }
    case "v2": {
      const [c1, c2] = spec.colors;
      body = `<rect width="18" height="24" fill="${c1}"/><rect x="18" width="18" height="24" fill="${c2}"/>`;
      break;
    }
    case "cross": {
      const inner = spec.inner
        ? `<rect x="10.5" width="3" height="24" fill="${spec.inner}"/><rect y="10.5" width="36" height="3" fill="${spec.inner}"/>`
        : "";
      body = `<rect width="36" height="24" fill="${spec.bg}"/><rect x="9" width="6" height="24" fill="${spec.fg}"/><rect y="9" width="36" height="6" fill="${spec.fg}"/>${inner}`;
      break;
    }
    case "saltire": {
      body = `<rect width="36" height="24" fill="${spec.bg}"/><path d="M0 0L36 24M36 0L0 24" stroke="${spec.fg}" stroke-width="4.5"/>`;
      break;
    }
    case "canton": {
      body = `<rect width="36" height="24" fill="${spec.stripeA}"/><rect y="4" width="36" height="4" fill="${spec.stripeB}"/><rect y="12" width="36" height="4" fill="${spec.stripeB}"/><rect y="20" width="36" height="4" fill="${spec.stripeB}"/><rect width="15" height="12" fill="${spec.canton}"/><circle cx="7.5" cy="6" r="2.8" fill="${spec.emblem}"/>`;
      break;
    }
    case "disc": {
      const stripe = spec.stripe ? `<rect y="8" width="36" height="8" fill="${spec.stripe}"/>` : "";
      body = `<rect width="36" height="24" fill="${spec.bg}"/>${stripe}<circle cx="18" cy="12" r="5.5" fill="${spec.fg}"/>`;
      break;
    }
    case "diag": {
      const [c1, c2, c3] = spec.colors;
      body = `<rect width="36" height="24" fill="${c2}"/><polygon points="0,0 26,0 0,18" fill="${c1}"/><polygon points="36,24 10,24 36,6" fill="${c3}"/>`;
      break;
    }
    case "chevron": {
      body = `<rect width="36" height="12" fill="${spec.top}"/><rect y="12" width="36" height="12" fill="${spec.bottom}"/><polygon points="0,0 16,12 0,24" fill="${spec.chevron}"/>`;
      break;
    }
    case "diamond": {
      body = `<rect width="36" height="24" fill="${spec.bg}"/><polygon points="18,3 33,12 18,21 3,12" fill="${spec.diamond}"/><circle cx="18" cy="12" r="4" fill="${spec.center}"/>`;
      break;
    }
  }
  return {
    kind: "svg",
    markup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 24">${body}</svg>`,
  };
}
