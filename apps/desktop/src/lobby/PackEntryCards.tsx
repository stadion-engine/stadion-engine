// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocale } from "../i18n/LocaleProvider";
import type { UserDataPackEntry } from "../userData/listDataPacks";
import { PackOriginBadge } from "./PackOriginBadge";
import { flagViewForEntry, isUserPackEntry, packEntryDisplayName } from "./packEntryUtils";
import { currentFlagSrc } from "../components/flagSrc";

export function PackFlag({ entry }: { entry: UserDataPackEntry }) {
  const flag = flagViewForEntry(entry);
  if (flag?.kind === "image") {
    return (
      <span className="wb-nation-flag" aria-hidden="true">
        <img
          className="wb-nation-flag-img"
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
        className="wb-nation-flag"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: flag.markup }}
      />
    );
  }
  return <span className="wb-nation-flag wb-nation-flag-empty" aria-hidden="true" />;
}

export interface PackCardCommonProps {
  entry: UserDataPackEntry;
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export function PackNationCard({
  entry,
  selected,
  disabled,
  onClick,
  subtitle,
}: PackCardCommonProps & { subtitle?: string }) {
  const { t } = useLocale();
  const custom = isUserPackEntry(entry);
  const meta =
    subtitle ??
    [
      entry.scope?.code ?? entry.scope?.countryCode ?? entry.scope?.parentScope ?? entry.name,
      entry.teams != null ? String(entry.teams) : null,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <button
      type="button"
      className={`wb-nation-card${selected ? " selected" : ""}${custom ? " wb-nation-custom" : ""}`}
      disabled={disabled}
      aria-pressed={selected}
      title={
        custom
          ? t("desktop.worldBuilder.packOrigin.customTitle", {
              name: entry.name,
              license: entry.license ?? "—",
            })
          : entry.name
      }
      onClick={onClick}
    >
      <span className="wb-nation-card-top">
        <PackFlag entry={entry} />
        {custom ? <PackOriginBadge custom /> : null}
      </span>
      <strong>{packEntryDisplayName(entry)}</strong>
      <span className="muted">{meta}</span>
    </button>
  );
}

export function PackChoiceCard({
  entry,
  selected,
  disabled,
  onClick,
  compact = false,
}: PackCardCommonProps & { compact?: boolean }) {
  const { t } = useLocale();
  const custom = isUserPackEntry(entry);

  return (
    <button
      type="button"
      className={`wb-choice-card${compact ? " compact" : ""}${custom ? " wb-choice-custom" : ""}${selected ? " selected" : ""}`}
      disabled={disabled}
      aria-pressed={selected}
      title={entry.name}
      onClick={onClick}
    >
      <span className="wb-choice-eyebrow">
        {custom
          ? t("desktop.worldBuilder.packOrigin.customShort")
          : t("desktop.worldBuilder.packOrigin.builtinShort")}
      </span>
      <strong>{packEntryDisplayName(entry)}</strong>
      <span className="muted">{entry.type ?? entry.name}</span>
      {entry.license ? <span className="wb-choice-license muted">{entry.license}</span> : null}
    </button>
  );
}

export function PackChip({ entry, selected, disabled, onClick }: PackCardCommonProps) {
  const { t } = useLocale();
  const custom = isUserPackEntry(entry);

  return (
    <button
      type="button"
      className={`wb-chip${selected ? " selected" : ""}${custom ? " wb-chip-custom" : ""}`}
      disabled={disabled}
      title={
        custom
          ? t("desktop.worldBuilder.packOrigin.customTitle", {
              name: entry.name,
              license: entry.license ?? "—",
            })
          : t("desktop.worldBuilder.packOrigin.builtinTitle", { name: entry.name })
      }
      onClick={onClick}
    >
      <span className="wb-chip-label">{packEntryDisplayName(entry)}</span>
      <PackOriginBadge custom={custom} />
    </button>
  );
}

/** Nation card for country/region; compact choice card otherwise. */
export function PackEntryCard(props: PackCardCommonProps & { subtitle?: string }) {
  if (props.entry.type === "country" || props.entry.type === "region") {
    return <PackNationCard {...props} />;
  }
  return <PackChoiceCard {...props} compact />;
}
