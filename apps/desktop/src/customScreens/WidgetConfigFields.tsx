// SPDX-License-Identifier: AGPL-3.0-or-later
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import type { SeasonView } from "../worker/messages";
import {
  ALL_COMPETITIONS_ID,
  ALL_CUPS_TARGET_ID,
  AUTO_TARGET_ID,
  CLUB_LEAGUE_TARGET_ID,
  MANAGED_CLUB_TARGET_ID,
  WIDGET_HEIGHT_PRESETS,
  WIDGET_SPANS,
  type WidgetConfigMap,
  type WidgetSpan,
  type WidgetTypeId,
} from "./types";

interface WidgetConfigFieldsProps<T extends WidgetTypeId> {
  type: T;
  title: string;
  onTitleChange: (title: string) => void;
  span: WidgetSpan;
  onSpanChange: (span: WidgetSpan) => void;
  height: number | undefined;
  onHeightChange: (height: number | undefined) => void;
  config: WidgetConfigMap[T];
  onConfigChange: (config: WidgetConfigMap[T]) => void;
  season: SeasonView;
}

const SPAN_LABEL_KEY: Record<WidgetSpan, string> = {
  4: "desktop.customScreens.span.third",
  6: "desktop.customScreens.span.half",
  8: "desktop.customScreens.span.twoThirds",
  12: "desktop.customScreens.span.full",
};

const HEIGHT_LABEL_KEY: Record<"auto" | "sm" | "md" | "lg", string> = {
  auto: "desktop.customScreens.height.auto",
  sm: "desktop.customScreens.height.sm",
  md: "desktop.customScreens.height.md",
  lg: "desktop.customScreens.height.lg",
};

export function WidgetConfigFields<T extends WidgetTypeId>({
  type,
  title,
  onTitleChange,
  span,
  onSpanChange,
  height,
  onHeightChange,
  config,
  onConfigChange,
  season,
}: WidgetConfigFieldsProps<T>) {
  const { t } = useLocale();

  const competitionOptions = (includeAll: boolean, includeCups = false) => {
    const opts: { value: string; label: string }[] = [];
    if (includeAll) {
      opts.push({
        value: ALL_COMPETITIONS_ID,
        label: t("desktop.widgets.options.allCompetitions"),
      });
    }
    if (includeCups) {
      opts.push({
        value: ALL_CUPS_TARGET_ID,
        label: t("desktop.widgets.options.allCups"),
      });
    }
    opts.push({
      value: CLUB_LEAGUE_TARGET_ID,
      label: t("desktop.widgets.options.clubLeague"),
    });
    opts.push({
      value: AUTO_TARGET_ID,
      label: t("desktop.widgets.options.autoCompetition"),
    });
    for (const comp of season.competitions) {
      opts.push({ value: comp.id, label: comp.name });
    }
    return opts;
  };

  const clubOptions = () => {
    const opts: { value: string; label: string }[] = [
      { value: AUTO_TARGET_ID, label: t("desktop.widgets.options.autoClub") },
    ];
    if (season.managedClubId) {
      opts.push({
        value: MANAGED_CLUB_TARGET_ID,
        label: t("desktop.widgets.options.managedClub"),
      });
    }
    const sorted = [...season.clubs].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
    for (const club of sorted) {
      opts.push({ value: club.id, label: club.name });
    }
    return opts;
  };

  const patch = (partial: Record<string, unknown>) => {
    onConfigChange({ ...config, ...partial } as WidgetConfigMap[T]);
  };

  const groupNumbersFor = (competitionId: string): string[] => {
    if (
      !competitionId ||
      competitionId === ALL_COMPETITIONS_ID ||
      competitionId === ALL_CUPS_TARGET_ID ||
      competitionId === CLUB_LEAGUE_TARGET_ID ||
      competitionId === AUTO_TARGET_ID
    ) {
      return [];
    }
    const prefix = `${competitionId}__PHASE__`;
    const fromStandings = Object.keys(season.standingsByCompetitionId)
      .filter((id) => id.startsWith(prefix) && id.includes("__GROUP__"))
      .map((id) => id.split("__GROUP__")[1] ?? "")
      .filter(Boolean);
    if (fromStandings.length > 0) {
      return [...new Set(fromStandings)].sort((a, b) => Number(a) - Number(b));
    }
    const comp = season.competitions.find((c) => c.id === competitionId);
    const groupPhase = comp?.calendar?.phases.find((p) => p.format === "groups" && p.groupStage);
    if (groupPhase?.groupStage?.groupCount) {
      return Array.from({ length: groupPhase.groupStage.groupCount }, (_, i) => String(i + 1));
    }
    return [];
  };

  const standingsGroups =
    type === "league-standings"
      ? groupNumbersFor((config as WidgetConfigMap["league-standings"]).competitionId)
      : [];

  const fixturesGroups =
    type === "fixtures-results"
      ? groupNumbersFor((config as WidgetConfigMap["fixtures-results"]).competitionId)
      : [];

  return (
    <div className="cs-config-fields">
      <div className="field">
        <label htmlFor="cw-cfg-title">{t("desktop.customScreens.widgetTitleLabel")}</label>
        <input
          id="cw-cfg-title"
          type="text"
          value={title}
          maxLength={48}
          placeholder={t("desktop.customScreens.widgetTitlePlaceholder")}
          onChange={(event) => onTitleChange(event.target.value)}
        />
      </div>

      <div className="field">
        <span className="cs-field-label">{t("desktop.customScreens.widthLabel")}</span>
        <div className="cs-span-pills" role="group">
          {WIDGET_SPANS.map((option) => (
            <button
              key={option}
              type="button"
              className={`cs-span-pill${span === option ? " active" : ""}`}
              onClick={() => onSpanChange(option)}
            >
              {t(SPAN_LABEL_KEY[option])}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="cs-field-label">
          {t("desktop.customScreens.heightLabel")}
          {height !== undefined ? ` (${height}px)` : ""}
        </span>
        <div className="cs-span-pills" role="group">
          {WIDGET_HEIGHT_PRESETS.map((preset) => {
            const isActive = preset.px === undefined ? height === undefined : height === preset.px;
            return (
              <button
                key={preset.id}
                type="button"
                className={`cs-span-pill${isActive ? " active" : ""}`}
                onClick={() => onHeightChange(preset.px)}
              >
                {t(HEIGHT_LABEL_KEY[preset.id])}
              </button>
            );
          })}
        </div>
      </div>

      {type === "league-standings" ? (
        <>
          <div className="field">
            <label htmlFor="cw-cfg-comp">{t("desktop.widgets.fields.competition")}</label>
            <Select
              id="cw-cfg-comp"
              value={(config as WidgetConfigMap["league-standings"]).competitionId}
              options={competitionOptions(false)}
              onChange={(value) =>
                patch({
                  competitionId: value,
                  groupFilter: AUTO_TARGET_ID,
                  selectedGroup: undefined,
                })
              }
            />
          </div>
          {standingsGroups.length > 1 ? (
            <div className="field">
              <label htmlFor="cw-cfg-group">{t("desktop.widgets.fields.group")}</label>
              <Select
                id="cw-cfg-group"
                value={
                  (config as WidgetConfigMap["league-standings"]).groupFilter ??
                  ((config as WidgetConfigMap["league-standings"]).showAllGroups
                    ? ALL_COMPETITIONS_ID
                    : AUTO_TARGET_ID)
                }
                options={[
                  { value: AUTO_TARGET_ID, label: t("desktop.widgets.options.groupAuto") },
                  { value: ALL_COMPETITIONS_ID, label: t("desktop.league.allGroups") },
                  ...standingsGroups.map((num) => ({
                    value: num,
                    label: t("desktop.league.groupLabel", { group: num }),
                  })),
                ]}
                onChange={(value) =>
                  patch({
                    groupFilter: value,
                    showAllGroups: value === ALL_COMPETITIONS_ID,
                    selectedGroup: undefined,
                  })
                }
              />
            </div>
          ) : null}
          <label className="cs-checkbox">
            <input
              type="checkbox"
              checked={(config as WidgetConfigMap["league-standings"]).compact}
              onChange={(event) => patch({ compact: event.target.checked })}
            />
            <span>{t("desktop.widgets.fields.compactTable")}</span>
          </label>
          {standingsGroups.length > 1 ? (
            <label className="cs-checkbox">
              <input
                type="checkbox"
                checked={(config as WidgetConfigMap["league-standings"]).twoColumnGroups !== false}
                onChange={(event) => patch({ twoColumnGroups: event.target.checked })}
              />
              <span>{t("desktop.widgets.fields.twoColumnGroups")}</span>
            </label>
          ) : null}
        </>
      ) : null}

      {type === "fixtures-results" ? (
        <>
          <div className="field">
            <label htmlFor="cw-cfg-comp">{t("desktop.widgets.fields.competition")}</label>
            <Select
              id="cw-cfg-comp"
              value={(config as WidgetConfigMap["fixtures-results"]).competitionId}
              options={competitionOptions(true, true)}
              onChange={(value) =>
                patch({
                  competitionId: value,
                  groupFilter: AUTO_TARGET_ID,
                  selectedGroup: undefined,
                })
              }
            />
          </div>
          {fixturesGroups.length > 1 ? (
            <div className="field">
              <label htmlFor="cw-cfg-group">{t("desktop.widgets.fields.group")}</label>
              <Select
                id="cw-cfg-group"
                value={
                  (config as WidgetConfigMap["fixtures-results"]).groupFilter ?? AUTO_TARGET_ID
                }
                options={[
                  { value: AUTO_TARGET_ID, label: t("desktop.widgets.options.groupAuto") },
                  { value: ALL_COMPETITIONS_ID, label: t("desktop.league.allGroups") },
                  ...fixturesGroups.map((num) => ({
                    value: num,
                    label: t("desktop.league.groupLabel", { group: num }),
                  })),
                ]}
                onChange={(value) => patch({ groupFilter: value, selectedGroup: undefined })}
              />
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="cw-cfg-mode">{t("desktop.widgets.fields.fixtureMode")}</label>
            <Select
              id="cw-cfg-mode"
              value={(config as WidgetConfigMap["fixtures-results"]).mode}
              options={[
                { value: "upcoming", label: t("desktop.widgets.options.fixtureMode.upcoming") },
                { value: "results", label: t("desktop.widgets.options.fixtureMode.results") },
                { value: "club", label: t("desktop.widgets.options.fixtureMode.club") },
              ]}
              onChange={(value) => patch({ mode: value })}
            />
          </div>
          <div className="field">
            <label htmlFor="cw-cfg-limit">{t("desktop.widgets.fields.itemLimit")}</label>
            <Select
              id="cw-cfg-limit"
              value={String((config as WidgetConfigMap["fixtures-results"]).limit)}
              options={[
                { value: "6", label: "6" },
                { value: "10", label: "10" },
                { value: "16", label: "16" },
                { value: "24", label: "24" },
              ]}
              onChange={(value) => patch({ limit: Number(value) })}
            />
          </div>
        </>
      ) : null}

      {type === "calendar-strip" ? (
        <>
          <div className="field">
            <label htmlFor="cw-cfg-comp">{t("desktop.widgets.fields.competition")}</label>
            <Select
              id="cw-cfg-comp"
              value={(config as WidgetConfigMap["calendar-strip"]).competitionId}
              options={competitionOptions(true, true)}
              onChange={(value) => patch({ competitionId: value })}
            />
          </div>
          <div className="field">
            <label htmlFor="cw-cfg-days">{t("desktop.widgets.fields.calendarDays")}</label>
            <Select
              id="cw-cfg-days"
              value={String((config as WidgetConfigMap["calendar-strip"]).maxDays)}
              options={[
                { value: "6", label: "6" },
                { value: "14", label: "14" },
                { value: "0", label: t("desktop.widgets.options.allDays") },
              ]}
              onChange={(value) => patch({ maxDays: Number(value) })}
            />
          </div>
          <label className="cs-checkbox">
            <input
              type="checkbox"
              checked={(config as WidgetConfigMap["calendar-strip"]).showCompetitions}
              onChange={(event) => patch({ showCompetitions: event.target.checked })}
            />
            <span>{t("desktop.widgets.fields.showCompetitions")}</span>
          </label>
        </>
      ) : null}

      {type === "club-summary" || type === "club-finances" ? (
        <div className="field">
          <label htmlFor="cw-cfg-club">{t("desktop.widgets.fields.club")}</label>
          <Select
            id="cw-cfg-club"
            value={(config as WidgetConfigMap["club-summary"]).clubId}
            options={clubOptions()}
            onChange={(value) => patch({ clubId: value })}
          />
        </div>
      ) : null}

      {type === "squad-overview" ? (
        <>
          <div className="field">
            <label htmlFor="cw-cfg-club">{t("desktop.widgets.fields.club")}</label>
            <Select
              id="cw-cfg-club"
              value={(config as WidgetConfigMap["squad-overview"]).clubId}
              options={clubOptions()}
              onChange={(value) => patch({ clubId: value })}
            />
          </div>
          <div className="field">
            <label htmlFor="cw-cfg-sort">{t("desktop.widgets.fields.sortBy")}</label>
            <Select
              id="cw-cfg-sort"
              value={(config as WidgetConfigMap["squad-overview"]).sortBy}
              options={[
                { value: "overall", label: t("desktop.widgets.options.sortOverall") },
                { value: "position", label: t("desktop.widgets.options.sortPosition") },
              ]}
              onChange={(value) => patch({ sortBy: value })}
            />
          </div>
          <div className="field">
            <label htmlFor="cw-cfg-limit">{t("desktop.widgets.fields.itemLimit")}</label>
            <Select
              id="cw-cfg-limit"
              value={String((config as WidgetConfigMap["squad-overview"]).limit)}
              options={[
                { value: "8", label: "8" },
                { value: "12", label: "12" },
                { value: "20", label: "20" },
              ]}
              onChange={(value) => patch({ limit: Number(value) })}
            />
          </div>
        </>
      ) : null}

      {type === "inbox-feed" || type === "market-activity" ? (
        <div className="field">
          <label htmlFor="cw-cfg-limit">{t("desktop.widgets.fields.itemLimit")}</label>
          <Select
            id="cw-cfg-limit"
            value={String((config as WidgetConfigMap["inbox-feed"]).limit)}
            options={[
              { value: "5", label: "5" },
              { value: "10", label: "10" },
              { value: "15", label: "15" },
            ]}
            onChange={(value) => patch({ limit: Number(value) })}
          />
        </div>
      ) : null}
    </div>
  );
}
