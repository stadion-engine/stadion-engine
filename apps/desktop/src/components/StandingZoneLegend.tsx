// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocale } from "../i18n/LocaleProvider";
import { zonesInLegend, type StandingZone, type StandingZoneInfo } from "../league/standingZones";

const ZONE_LABEL: Record<StandingZone, string> = {
  champion: "desktop.table.zoneChampion",
  promotion: "desktop.table.zonePromotion",
  continental: "desktop.table.zoneContinental",
  continentalSecondary: "desktop.table.zoneContinental",
  nextPhase: "desktop.table.zoneNextPhase",
  relegation: "desktop.table.zoneRelegation",
};

export function standingZoneLabel(
  zone: StandingZoneInfo,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const label = t(ZONE_LABEL[zone.zone]);
  if (
    zone.competitionName &&
    (zone.zone === "continental" || zone.zone === "continentalSecondary")
  ) {
    return t("desktop.table.zoneContinentalNamed", { competition: zone.competitionName });
  }
  return label;
}

export function StandingZoneMarker({ zone }: { zone: StandingZoneInfo | null | undefined }) {
  const { t } = useLocale();
  if (!zone) return null;
  const label = standingZoneLabel(zone, t);
  return (
    <span
      className={`standing-zone-marker standing-zone-marker--${zone.zone}`}
      title={label}
      aria-label={label}
      role="img"
    />
  );
}

export function StandingZoneLegend({ zones }: { zones: Array<StandingZoneInfo | null> }) {
  const { t } = useLocale();
  const items = zonesInLegend(zones);
  if (items.length === 0) return null;
  return (
    <ul className="standing-zone-legend" aria-label={t("desktop.table.zoneLegend")}>
      {items.map((item) => (
        <li key={item.zone}>
          <span
            className={`standing-zone-marker standing-zone-marker--${item.zone}`}
            aria-hidden="true"
          />
          <span>{standingZoneLabel(item, t)}</span>
        </li>
      ))}
    </ul>
  );
}
