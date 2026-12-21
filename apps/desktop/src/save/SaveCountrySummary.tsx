// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SaveMeta } from "@stadion-engine/kernel";
import { useLocale } from "../i18n/LocaleProvider";
import { saveCountryChips } from "./saveCountries";
import { currentFlagSrc } from "../components/flagSrc";

const FLAG_LIMIT = 8;
const NAME_LIMIT = 3;

export function SaveCountrySummary({ meta }: { meta: SaveMeta }) {
  const { t } = useLocale();
  const countries = saveCountryChips(meta);
  if (countries.length === 0) return null;

  const visible = countries.slice(0, FLAG_LIMIT);
  const hidden = countries.length - visible.length;
  const showNames = countries.length <= NAME_LIMIT;
  const names = countries.map((country) => country.name).join(", ");

  return (
    <div
      className="save-countries"
      title={names}
      aria-label={t("desktop.saves.countries", { names })}
    >
      {visible.map((country) => (
        <span key={country.code} className="save-country">
          {country.flagSrc ? (
            <img
              className="save-country-flag"
              src={currentFlagSrc(country.flagSrc)}
              alt=""
              draggable={false}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <span className="save-country-code">{country.code}</span>
          )}
          {showNames ? <span className="save-country-name">{country.name}</span> : null}
        </span>
      ))}
      {hidden > 0 ? (
        <span className="save-country-more">
          {t("desktop.saves.moreCountries", { count: hidden })}
        </span>
      ) : null}
    </div>
  );
}
