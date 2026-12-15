// SPDX-License-Identifier: AGPL-3.0-or-later
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import type { SeasonView } from "../worker/messages";
import {
  ALL_COMPETITIONS_ID,
  AUTO_TARGET_ID,
  MANAGED_CLUB_TARGET_ID,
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

export function WidgetConfigFields<T extends WidgetTypeId>({
  type,
  title,
  onTitleChange,
  span,
  onSpanChange,
  config,
  onConfigChange,
  season,
}: WidgetConfigFieldsProps<T>) {
  const { t } = useLocale();

  const competitionOptions = (includeAll: boolean) => {
    const opts: { value: string; label: string }[] = [];
    if (includeAll) {
      opts.push({
        value: ALL_COMPETITIONS_ID,
        label: t("desktop.widgets.options.allCompetitions"),
      });
    }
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

      {type === "league-standings" ? (
        <>
          <div className="field">
            <label htmlFor="cw-cfg-comp">{t("desktop.widgets.fields.competition")}</label>
            <Select
              id="cw-cfg-comp"
              value={(config as WidgetConfigMap["league-standings"]).competitionId}
              options={competitionOptions(false)}
              onChange={(value) => patch({ competitionId: value })}
            />
          </div>
          <label className="cs-checkbox">
            <input
              type="checkbox"
              checked={(config as WidgetConfigMap["league-standings"]).compact}
              onChange={(event) => patch({ compact: event.target.checked })}
            />
            <span>{t("desktop.widgets.fields.compactTable")}</span>
          </label>
        </>
      ) : null}

      {type === "fixtures-results" ? (
        <>
          <div className="field">
            <label htmlFor="cw-cfg-comp">{t("desktop.widgets.fields.competition")}</label>
            <Select
              id="cw-cfg-comp"
              value={(config as WidgetConfigMap["fixtures-results"]).competitionId}
              options={competitionOptions(true)}
              onChange={(value) => patch({ competitionId: value })}
            />
          </div>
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
              options={competitionOptions(true)}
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
