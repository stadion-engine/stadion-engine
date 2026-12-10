// SPDX-License-Identifier: AGPL-3.0-or-later
import { dateLocaleTag } from "../i18n/dateLocaleTag";
import { formatFixtureDate } from "../state/types";

interface FixtureDateStackProps {
  iso: string | undefined;
  locale: string;
  className?: string;
}

/** Large day number with short month initials underneath (fixture list style). */
export function FixtureDateStack({ iso, locale, className }: FixtureDateStackProps) {
  const classes = ["fixture-date-stack", className].filter(Boolean).join(" ");
  if (!iso) {
    return (
      <span className={classes} aria-hidden>
        <span className="fixture-date-day">—</span>
      </span>
    );
  }
  const tag = dateLocaleTag(locale);
  const date = new Date(`${iso}T12:00:00.000Z`);
  const day = date.toLocaleDateString(tag, { day: "2-digit" });
  const month = date.toLocaleDateString(tag, { month: "short" }).replace(/\./g, "").slice(0, 3);
  return (
    <span className={classes} title={formatFixtureDate(iso, locale)}>
      <span className="fixture-date-day">{day}</span>
      <span className="fixture-date-month">{month}</span>
    </span>
  );
}
