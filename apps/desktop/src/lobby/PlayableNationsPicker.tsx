// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import type { ClubCrestView } from "../worker/messages";
import { currentFlagSrc } from "../components/flagSrc";
import {
  groupPlayableNationsByContinent,
  OTHER_PLAYABLE_CONTINENT,
  type PlayableNationOption,
} from "./playableNations";

export interface PlayableNationsPickerProps {
  options: readonly PlayableNationOption[];
  selectedSlugs: readonly string[];
  lockedSlug?: string | null;
  busy?: boolean;
  compact?: boolean;
  onChange: (slugs: string[]) => void;
}

function NationFlag({ flag, code }: { flag?: ClubCrestView; code?: string }) {
  if (flag?.kind === "image") {
    return (
      <span className="playable-nation-flag" aria-hidden="true">
        <img
          className="playable-nation-flag-img"
          src={currentFlagSrc(flag.src)}
          alt=""
          draggable={false}
          loading="lazy"
          decoding="async"
        />
      </span>
    );
  }
  if (flag?.kind === "svg") {
    return (
      <span
        className="playable-nation-flag"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: flag.markup }}
      />
    );
  }
  return (
    <span className="playable-nation-code" aria-hidden="true">
      {(code ?? "?").slice(0, 3).toUpperCase()}
    </span>
  );
}

export function PlayableNationsPicker({
  options,
  selectedSlugs,
  lockedSlug = null,
  busy = false,
  compact = false,
  onChange,
}: PlayableNationsPickerProps) {
  const { t } = useLocale();
  const sections = useMemo(() => groupPlayableNationsByContinent(options), [options]);
  if (options.length <= 1) return null;

  const selectedCount = options.filter((n) => selectedSlugs.includes(n.slug)).length;
  const unlocked = options.filter((n) => n.slug !== lockedSlug);

  function withLocked(next: string[]): string[] {
    if (lockedSlug && !next.includes(lockedSlug)) next.unshift(lockedSlug);
    return next;
  }

  function toggle(slug: string) {
    if (busy || (lockedSlug !== null && slug === lockedSlug)) return;
    const selected = selectedSlugs.includes(slug);
    const next = selected ? selectedSlugs.filter((s) => s !== slug) : [...selectedSlugs, slug];
    onChange(withLocked([...next]));
  }

  function selectAll() {
    if (busy) return;
    onChange(options.map((n) => n.slug));
  }

  function selectHomeOnly() {
    if (busy || !lockedSlug) return;
    onChange([lockedSlug]);
  }

  function includeContinent(nations: readonly PlayableNationOption[]) {
    if (busy) return;
    const next = new Set(selectedSlugs);
    for (const nation of nations) next.add(nation.slug);
    onChange(withLocked([...next]));
  }

  function excludeContinent(nations: readonly PlayableNationOption[]) {
    if (busy) return;
    const drop = new Set(nations.map((nation) => nation.slug));
    const next = selectedSlugs.filter((slug) => !drop.has(slug) || slug === lockedSlug);
    onChange(withLocked([...next]));
  }

  return (
    <section
      className={`playable-nations-picker${compact ? " playable-nations-picker--compact" : ""}`}
      aria-label={t("desktop.wizard.playableNations")}
    >
      <header className="playable-nations-picker-header">
        <div className="playable-nations-picker-titles">
          <h3 className="playable-nations-picker-title">{t("desktop.wizard.playableNations")}</h3>
          <p className="playable-nations-picker-hint muted">
            {t("desktop.wizard.playableNationsHint")}
          </p>
        </div>
        <div className="playable-nations-picker-meta">
          <span className="playable-nations-picker-count">
            {t("desktop.wizard.playableNationsCount", {
              selected: selectedCount,
              total: options.length,
            })}
          </span>
          <div className="playable-nations-picker-bulk" role="group">
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              disabled={busy || selectedCount === options.length}
              onClick={selectAll}
            >
              {t("desktop.wizard.playableNationsAll")}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              disabled={
                busy || !lockedSlug || (selectedCount === 1 && selectedSlugs[0] === lockedSlug)
              }
              onClick={selectHomeOnly}
            >
              {t("desktop.wizard.playableNationsHomeOnly")}
            </button>
          </div>
        </div>
      </header>

      <div className="playable-nations-groups">
        {sections.map((section) => {
          const selectedInSection = section.nations.filter(
            (nation) =>
              selectedSlugs.includes(nation.slug) ||
              (lockedSlug !== null && lockedSlug === nation.slug),
          ).length;
          const allSelected = selectedInSection === section.nations.length;
          const unlockedSelected = section.nations.filter(
            (nation) =>
              selectedSlugs.includes(nation.slug) &&
              !(lockedSlug !== null && lockedSlug === nation.slug),
          ).length;
          const title =
            section.key === OTHER_PLAYABLE_CONTINENT
              ? t("desktop.wizard.playableNationsOtherContinent")
              : t(`desktop.wizard.continent.${section.key}`);
          return (
            <section key={section.key} className="playable-nations-continent">
              <header className="playable-nations-continent-header">
                <div className="playable-nations-continent-title">
                  <h4>{title}</h4>
                  <span className="muted">
                    {t("desktop.wizard.playableNationsContinentCount", {
                      selected: selectedInSection,
                      total: section.nations.length,
                    })}
                  </span>
                </div>
                <div className="playable-nations-picker-bulk" role="group">
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    disabled={busy || allSelected}
                    onClick={() => includeContinent(section.nations)}
                  >
                    {t("desktop.wizard.playableNationsIncludeContinent")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    disabled={busy || unlockedSelected === 0}
                    onClick={() => excludeContinent(section.nations)}
                  >
                    {t("desktop.wizard.playableNationsExcludeContinent")}
                  </button>
                </div>
              </header>
              <ul className="playable-nations-grid">
                {section.nations.map((nation) => {
                  const locked = lockedSlug !== null && lockedSlug === nation.slug;
                  const selected = locked || selectedSlugs.includes(nation.slug);
                  return (
                    <li key={nation.slug}>
                      <button
                        type="button"
                        disabled={busy || locked}
                        aria-pressed={selected}
                        aria-disabled={locked || undefined}
                        title={
                          locked
                            ? t("desktop.wizard.playableNationLocked")
                            : (nation.code ?? nation.slug)
                        }
                        className={`playable-nation-card${selected ? " is-selected" : ""}${locked ? " is-locked" : ""}`}
                        onClick={() => toggle(nation.slug)}
                      >
                        <NationFlag flag={nation.flag} code={nation.code ?? nation.slug} />
                        <span className="playable-nation-card-body">
                          <span className="playable-nation-card-name">{nation.name}</span>
                          {nation.code ? (
                            <span className="playable-nation-card-code">{nation.code}</span>
                          ) : null}
                        </span>
                        <span className="playable-nation-card-state" aria-hidden="true">
                          {locked ? "◆" : selected ? "✓" : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {unlocked.length > 0 && selectedCount === 1 && lockedSlug ? (
        <p className="playable-nations-picker-footnote muted">
          {t("desktop.wizard.playableNationsFootnote")}
        </p>
      ) : null}
    </section>
  );
}
