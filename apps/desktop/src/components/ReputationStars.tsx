// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocale } from "../i18n/LocaleProvider";

/** Club reputation is ~2k–9k; map onto a half-star 0.5–5.0 scale. */
export function reputationToStars(reputation: number): number {
  const raw = reputation / 2000;
  const halfSteps = Math.round(raw * 2) / 2;
  return Math.min(5, Math.max(0.5, halfSteps));
}

interface ReputationStarsProps {
  reputation: number;
  size?: "sm" | "md";
  className?: string;
}

/** Accessible star rating for club reputation. */
export function ReputationStars({ reputation, size = "md", className }: ReputationStarsProps) {
  const { t } = useLocale();
  const stars = reputationToStars(reputation);
  const label = t("desktop.club.reputationStars", { stars: stars.toFixed(1) });

  return (
    <span
      className={["reputation-stars", `reputation-stars--${size}`, className]
        .filter(Boolean)
        .join(" ")}
      role="img"
      aria-label={label}
      title={label}
    >
      {Array.from({ length: 5 }, (_, index) => {
        const threshold = index + 1;
        const fill = stars >= threshold ? "full" : stars >= threshold - 0.5 ? "half" : "empty";
        return (
          <span key={threshold} className={`reputation-star is-${fill}`} aria-hidden="true">
            ★
          </span>
        );
      })}
    </span>
  );
}
