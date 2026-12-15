// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import type { DataPack } from "@stadion-engine/data";
import { ClubNameCell } from "../components/ClubNameCell";
import { useLocale } from "../i18n/LocaleProvider";
import { buildCampaignHierarchy, type WizardCountryNode } from "./campaignHierarchy";
import type { LobbyClubOption } from "./clubOptions";

export interface CampaignSetupWizardProps {
  dataPack: DataPack | null;
  clubOptions: readonly LobbyClubOption[];
  managedClubId: string | null;
  busy: boolean;
  onManagedClubChange: (clubId: string) => void;
  onBack: () => void;
  onConfirmStart: () => void;
}

function CountryBadge({ country }: { country: WizardCountryNode }) {
  if (country.flag) {
    if (country.flag.kind === "image") {
      return (
        <span className="miller-flag" aria-hidden="true">
          <img className="miller-flag-img" src={country.flag.src} alt="" draggable={false} />
        </span>
      );
    }
    return (
      <span
        className="miller-flag"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: country.flag.markup }}
      />
    );
  }
  if (country.code) {
    return (
      <span className="miller-code-badge" aria-hidden="true">
        {country.code}
      </span>
    );
  }
  return null;
}

export function CampaignSetupWizard({
  dataPack,
  clubOptions,
  managedClubId,
  busy,
  onManagedClubChange,
  onBack,
  onConfirmStart,
}: CampaignSetupWizardProps) {
  const { t } = useLocale();
  const [selectedCountryId, setSelectedCountryId] = useState<string | null>(null);
  const [selectedDivisionId, setSelectedDivisionId] = useState<string | null>(null);

  const countries = useMemo(
    () =>
      buildCampaignHierarchy({
        dataPack,
        clubOptions,
        fallbackCountryLabel: t("desktop.wizard.generatedWorld"),
        fallbackDivisionLabel: t("desktop.wizard.firstDivision"),
        otherClubsDivisionLabel: t("desktop.wizard.otherClubs"),
      }),
    [clubOptions, dataPack, t],
  );

  const effectiveCountry =
    countries.find((c) => c.id === selectedCountryId) ??
    (countries.length === 1 ? countries[0] : null) ??
    null;

  const divisions = effectiveCountry?.divisions ?? [];
  const effectiveDivision =
    divisions.find((d) => d.id === selectedDivisionId) ??
    (divisions.length === 1 ? divisions[0] : null) ??
    null;

  const clubs = effectiveDivision?.clubs ?? [];
  const selectedClub = clubs.find((c) => c.id === managedClubId) ?? null;

  const handleSelectCountry = (countryId: string) => {
    setSelectedCountryId(countryId);
    const nextCountry = countries.find((c) => c.id === countryId);
    if (nextCountry && nextCountry.divisions.length === 1) {
      setSelectedDivisionId(nextCountry.divisions[0]!.id);
    } else {
      setSelectedDivisionId(null);
    }
  };

  return (
    <div className="lobby-wizard" aria-label={t("desktop.wizard.title")}>
      <header className="lobby-wizard-header">
        <div className="lobby-wizard-header-left">
          <button
            className="btn btn-secondary btn-compact"
            type="button"
            disabled={busy}
            onClick={onBack}
          >
            {t("desktop.back")}
          </button>
          <div>
            <h2 className="lobby-step-title">{t("desktop.wizard.title")}</h2>
            <p className="muted lobby-wizard-subtitle">
              {dataPack
                ? t("desktop.packReady", {
                    name: dataPack.manifest.name,
                    teams: dataPack.teams.length,
                    license: dataPack.manifest.license,
                  })
                : t("desktop.newCampaignHint")}
            </p>
          </div>
        </div>

        <nav className="lobby-wizard-steps" aria-label={t("desktop.wizard.title")}>
          <span className="lobby-wizard-step active">
            <span className="lobby-wizard-step-num">1</span>
            {t("desktop.wizard.stepClub")}
          </span>
        </nav>
      </header>

      <div className="miller-browser" role="group" aria-label={t("desktop.pickClub")}>
        <section className="miller-col" aria-label={t("desktop.wizard.countries")}>
          <header className="miller-col-header">
            <span>{t("desktop.wizard.countries")}</span>
            <span className="miller-col-count">{countries.length}</span>
          </header>
          <ul className="miller-list">
            {countries.map((country) => {
              const active = effectiveCountry?.id === country.id;
              const displayLabel = country.shortName ?? country.name;
              const tooltip = country.fullName ?? country.name;
              return (
                <li key={country.id}>
                  <button
                    type="button"
                    disabled={busy}
                    title={tooltip}
                    className={`miller-item${active ? " active" : ""}`}
                    onClick={() => handleSelectCountry(country.id)}
                  >
                    <CountryBadge country={country} />
                    <span className="miller-item-label">{displayLabel}</span>
                    <span className="miller-item-meta">{country.divisions.length}</span>
                    <span className="miller-chevron" aria-hidden="true">
                      ›
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="miller-col" aria-label={t("desktop.wizard.divisions")}>
          <header className="miller-col-header">
            <span>{t("desktop.wizard.divisions")}</span>
            {effectiveCountry ? <span className="miller-col-count">{divisions.length}</span> : null}
          </header>
          {effectiveCountry ? (
            <ul className="miller-list">
              {divisions.map((division) => {
                const active = effectiveDivision?.id === division.id;
                return (
                  <li key={division.id}>
                    <button
                      type="button"
                      disabled={busy}
                      title={division.name}
                      className={`miller-item${active ? " active" : ""}`}
                      onClick={() => setSelectedDivisionId(division.id)}
                    >
                      {division.tier !== undefined ? (
                        <span className="miller-tier-badge">D{division.tier}</span>
                      ) : division.code ? (
                        <span className="miller-code-badge">{division.code}</span>
                      ) : null}
                      <span className="miller-item-label">
                        {division.shortName ?? division.name}
                      </span>
                      <span className="miller-item-meta">{division.clubs.length}</span>
                      <span className="miller-chevron" aria-hidden="true">
                        ›
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="miller-empty muted">{t("desktop.wizard.selectCountryPrompt")}</p>
          )}
        </section>

        <section className="miller-col" aria-label={t("desktop.wizard.clubs")}>
          <header className="miller-col-header">
            <span>{t("desktop.wizard.clubs")}</span>
            {effectiveDivision ? <span className="miller-col-count">{clubs.length}</span> : null}
          </header>
          {effectiveDivision ? (
            <ul className="miller-list">
              {clubs.map((club) => {
                const active = selectedClub?.id === club.id;
                return (
                  <li key={club.id}>
                    <button
                      type="button"
                      disabled={busy}
                      title={club.name}
                      className={`miller-item miller-item-club${active ? " active" : ""}`}
                      onClick={() => onManagedClubChange(club.id)}
                    >
                      <ClubNameCell
                        name={club.shortName ?? club.name}
                        crest={club.crest}
                        size="sm"
                      />
                      {club.code ? <span className="miller-code-badge">{club.code}</span> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="miller-empty muted">{t("desktop.wizard.selectDivisionPrompt")}</p>
          )}
        </section>
      </div>

      <footer className="lobby-wizard-footer">
        <div className="lobby-wizard-selection">
          <div className="lobby-wizard-breadcrumb">
            <span className="lobby-wizard-crumb-country">
              {effectiveCountry ? <CountryBadge country={effectiveCountry} /> : null}
              <span>
                {effectiveCountry ? (effectiveCountry.shortName ?? effectiveCountry.name) : "—"}
              </span>
            </span>
            <span aria-hidden="true">›</span>
            <span>{effectiveDivision?.shortName ?? effectiveDivision?.name ?? "—"}</span>
            <span aria-hidden="true">›</span>
            <span className={selectedClub ? "lobby-wizard-crumb-club" : "muted"}>
              {selectedClub ? (
                <ClubNameCell
                  name={selectedClub.shortName ?? selectedClub.name}
                  crest={selectedClub.crest}
                  size="sm"
                />
              ) : (
                t("desktop.wizard.selectClubPrompt")
              )}
            </span>
          </div>
        </div>

        <button
          className="btn"
          type="button"
          disabled={busy || !selectedClub}
          onClick={onConfirmStart}
        >
          {busy ? (
            <>
              <span className="btn-spinner" aria-hidden="true" />
              {t("desktop.starting")}
            </>
          ) : (
            t("desktop.startCampaign")
          )}
        </button>
      </footer>
    </div>
  );
}
