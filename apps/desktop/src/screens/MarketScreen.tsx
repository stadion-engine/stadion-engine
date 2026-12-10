// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState, type CSSProperties } from "react";
import { formatMarketEventDetail } from "@stadion-engine/football";
import { ClubColorChips, ClubCrest } from "../components/ClubCrest";
import { ReputationStars } from "../components/ReputationStars";
import { ScreenHelp } from "../components/ScreenHelp";
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import { formatMoney } from "../state/types";
import type { ClubView, MarketEventView, SeasonView, SquadPlayerView } from "../worker/messages";

type KindFilter = "all" | MarketEventView["kind"];
type MarketTabId = "buy" | "sell" | "log";

const MARKET_TABS: { id: MarketTabId; key: string }[] = [
  { id: "buy", key: "desktop.market.buyTitle" },
  { id: "sell", key: "desktop.market.sellTitle" },
  { id: "log", key: "desktop.market.logTitle" },
];

interface MarketScreenProps {
  season: SeasonView;
  focusedClub: ClubView | null;
  focusedClubId: string | null;
  onFocusClub: (id: string) => void;
  managedClubId?: string | null;
  busy: boolean;
  onBuyAthlete: (athleteId: string) => void;
  onSellAthlete: (athleteId: string) => void;
  onOpenClub: (clubId: string) => void;
}

export function MarketScreen({
  season,
  focusedClub,
  focusedClubId,
  onFocusClub,
  managedClubId,
  busy,
  onBuyAthlete,
  onSellAthlete,
  onOpenClub,
}: MarketScreenProps) {
  const { t, locale } = useLocale();
  const [tab, setTab] = useState<MarketTabId>("buy");
  const [kind, setKind] = useState<KindFilter>("all");
  const [scope, setScope] = useState<"league" | "club">("league");

  /** Market actions always use the managed club when set; focus is for browsing elsewhere. */
  const actingClubId = managedClubId ?? focusedClubId;
  const actingClub =
    (actingClubId ? season.clubs.find((club) => club.id === actingClubId) : null) ?? focusedClub;

  const events = useMemo(() => {
    let list = season.marketEvents;
    if (scope === "club" && actingClubId) {
      list = list.filter((event) => event.fromId === actingClubId || event.toId === actingClubId);
    }
    if (kind !== "all") {
      list = list.filter((event) => event.kind === kind);
    }
    return [...list].reverse();
  }, [season.marketEvents, scope, actingClubId, kind]);

  const buyTargets = useMemo(() => {
    if (!actingClubId) return [];
    const rows: Array<SquadPlayerView & { clubName: string; clubId: string }> = [];
    for (const club of season.clubs) {
      if (club.id === actingClubId) continue;
      for (const player of club.squad) {
        rows.push({ ...player, clubName: club.name, clubId: club.id });
      }
    }
    return rows
      .sort((a, b) => a.marketValue - b.marketValue || b.currentAbility - a.currentAbility)
      .slice(0, 24);
  }, [season.clubs, actingClubId]);

  const sellTargets = actingClub?.squad ?? [];
  const canAct = season.transferWindowOpen && Boolean(actingClubId) && !busy;

  const themeStyle = actingClub
    ? ({
        "--club-primary": actingClub.graphics.primary,
        "--club-secondary": actingClub.graphics.secondary,
        "--club-accent": actingClub.graphics.accent,
      } as CSSProperties)
    : undefined;

  const helpTips = [
    t("desktop.help.market"),
    season.transferWindowOpen ? t("desktop.market.windowOpen") : t("desktop.market.windowClosed"),
  ];

  const clubPicker = managedClubId ? null : (
    <div className="field club-picker market-hero-picker">
      <label htmlFor="market-club" className="market-hero-picker-label muted">
        {t("desktop.market.focusClub")}
      </label>
      <Select
        id="market-club"
        value={focusedClubId ?? ""}
        options={[...season.clubs]
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
          .map((club) => ({ value: club.id, label: club.name }))}
        onChange={onFocusClub}
      />
    </div>
  );

  return (
    <div
      className={`screen market-screen${actingClub ? " market-screen--themed" : ""}`}
      style={themeStyle}
    >
      <header className="market-hero">
        <ScreenHelp className="hero-help-btn" title={t("desktop.market.title")} tips={helpTips} />
        <div className="market-hero-top">
          <div className="market-hero-main">
            {actingClub ? (
              <ClubCrest crest={actingClub.graphics.crest} name={actingClub.name} size="lg" />
            ) : null}
            <div className="market-hero-meta">
              <p className="market-hero-eyebrow muted">{t("desktop.nav.market")}</p>
              <h2 className="market-hero-name">{t("desktop.market.title")}</h2>
              {actingClub ? <ReputationStars reputation={actingClub.reputation} /> : null}
              <div className="market-hero-extras">
                {actingClub ? (
                  <ClubColorChips
                    primary={actingClub.graphics.primary}
                    secondary={actingClub.graphics.secondary}
                    accent={actingClub.graphics.accent}
                  />
                ) : null}
                <p
                  className={`meta market-hero-status ${season.transferWindowOpen ? "status-ok" : "muted"}`}
                >
                  {season.transferWindowOpen
                    ? t("desktop.market.windowOpen")
                    : t("desktop.market.windowClosed")}
                </p>
              </div>
            </div>
          </div>
        </div>
        <div className="market-hero-bottom">
          <div
            className="sub-nav hero-sub-nav market-sub-nav"
            role="tablist"
            aria-label={t("desktop.market.title")}
          >
            {MARKET_TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="tab"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
              >
                {t(item.key)}
              </button>
            ))}
          </div>
          {clubPicker}
        </div>
      </header>

      {actingClub ? (
        <div className="finance-strip" aria-label="Focus club finances">
          <div>
            <span className="muted">{t("desktop.club.balance")}</span>
            <strong className="finance-value">{formatMoney(actingClub.balance, locale)}</strong>
          </div>
          <div>
            <span className="muted">{t("desktop.club.transferBudget")}</span>
            <strong className="finance-value">
              {formatMoney(actingClub.transferBudget, locale)}
            </strong>
          </div>
          <div>
            <span className="muted">{t("desktop.club.wageBudget")}</span>
            <strong className="finance-value">{formatMoney(actingClub.wageBudget, locale)}</strong>
          </div>
        </div>
      ) : null}

      <div className="market-view-body">
        {tab === "buy" ? (
          <section className="market-actions-block" aria-label={t("desktop.market.buyTitle")}>
            <p className="meta">{t("desktop.market.buyMeta")}</p>
            {!actingClub ? (
              <p className="empty">{t("desktop.market.noTargets")}</p>
            ) : buyTargets.length === 0 ? (
              <p className="empty">{t("desktop.market.noTargets")}</p>
            ) : (
              <ul className="market-list">
                {buyTargets.map((player) => {
                  const canAfford =
                    actingClub.transferBudget >= player.marketValue &&
                    actingClub.balance >= player.marketValue;
                  return (
                    <li key={`buy-${player.athleteId}`} className="market-row market-row-action">
                      <span className="pos">{player.position}</span>
                      <span>
                        {player.name}
                        <span className="muted">
                          {" "}
                          ·{" "}
                          <button
                            type="button"
                            className="linkish"
                            onClick={() => onOpenClub(player.clubId)}
                          >
                            {player.clubName}
                          </button>{" "}
                          · {player.age} · CA {player.currentAbility} · PA {player.potentialAbility}
                        </span>
                      </span>
                      <span className="pts">{formatMoney(player.marketValue, locale)}</span>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={!canAct || !canAfford}
                        onClick={() => onBuyAthlete(player.athleteId)}
                      >
                        {t("desktop.market.buy")}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : null}

        {tab === "sell" ? (
          <section className="market-actions-block" aria-label={t("desktop.market.sellTitle")}>
            <p className="meta">{t("desktop.market.sellMeta")}</p>
            {!actingClub || sellTargets.length === 0 ? (
              <p className="empty">{t("desktop.market.noTargets")}</p>
            ) : (
              <ul className="market-list">
                {sellTargets.map((player) => (
                  <li key={`sell-${player.athleteId}`} className="market-row market-row-action">
                    <span className="pos">{player.position}</span>
                    <span>
                      {player.name}
                      <span className="muted">
                        {" "}
                        · {player.age} · CA {player.currentAbility} · PA {player.potentialAbility}
                      </span>
                    </span>
                    <span className="pts">{formatMoney(player.marketValue, locale)}</span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!canAct}
                      onClick={() => onSellAthlete(player.athleteId)}
                    >
                      {t("desktop.market.sell")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {tab === "log" ? (
          <section className="market-log-block" aria-label={t("desktop.market.logTitle")}>
            <div className="market-filters">
              <div className="field">
                <label htmlFor="market-scope">{t("desktop.market.scope")}</label>
                <Select
                  id="market-scope"
                  value={scope}
                  options={[
                    { value: "league", label: t("desktop.market.wholeLeague") },
                    { value: "club", label: t("desktop.market.focusClub") },
                  ]}
                  onChange={(value) => setScope(value as "league" | "club")}
                />
              </div>
              <div className="field">
                <label htmlFor="market-kind">{t("desktop.market.kind")}</label>
                <Select
                  id="market-kind"
                  value={kind}
                  options={[
                    { value: "all", label: t("desktop.market.all") },
                    { value: "transfer", label: t("desktop.market.transfers") },
                    { value: "renewal", label: t("desktop.market.renewals") },
                    { value: "listed", label: t("desktop.market.listed") },
                  ]}
                  onChange={(value) => setKind(value as KindFilter)}
                />
              </div>
            </div>
            <p className="meta">
              {t("desktop.market.meta", { count: season.marketEvents.length })}
            </p>
            {events.length === 0 ? (
              <p className="empty">{t("desktop.market.empty")}</p>
            ) : (
              <ul className="market-list">
                {events.map((event, index) => (
                  <li key={`${event.kind}-${event.athleteId}-${index}`} className="market-row">
                    <span className="pos">{t(`desktop.inbox.kind.${event.kind}`)}</span>
                    <span>{formatMarketEventDetail(event, t)}</span>
                    {event.fee !== undefined ? (
                      <span className="pts">{formatMoney(event.fee, locale)}</span>
                    ) : event.wage !== undefined ? (
                      <span className="muted">
                        {t("desktop.market.wage", { value: formatMoney(event.wage, locale) })}
                      </span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
