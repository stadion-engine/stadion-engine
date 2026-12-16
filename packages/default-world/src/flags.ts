// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackCrestAsset } from "@stadion-engine/data";
import type { FlagSpec } from "./types.js";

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
