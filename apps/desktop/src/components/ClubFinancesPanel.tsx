// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import { formatMoney } from "../state/types";
import type {
  ClubView,
  FinanceEntryKindView,
  FinanceLedgerEntryView,
  StandingView,
} from "../worker/messages";
import { ReputationStars, reputationToStars } from "./ReputationStars";

interface ClubFinancesPanelProps {
  club: ClubView;
  ledger: readonly FinanceLedgerEntryView[];
  standing?: StandingView;
}

function kindLabelKey(kind: FinanceEntryKindView): string {
  switch (kind) {
    case "opening":
      return "desktop.club.financeKindOpening";
    case "projected":
      return "desktop.club.financeKindProjected";
    case "matchday":
      return "desktop.club.financeKindMatchday";
    case "wages":
      return "desktop.club.financeKindWages";
    case "transfer_in":
      return "desktop.club.financeKindTransferIn";
    case "transfer_out":
      return "desktop.club.financeKindTransferOut";
  }
}

function BalanceChart({
  points,
  locale,
  label,
}: {
  points: { date: string; balance: number }[];
  locale: string;
  label: string;
}) {
  const width = 640;
  const height = 180;
  const padX = 12;
  const padY = 16;

  if (points.length === 0) {
    return (
      <div className="finance-chart finance-chart--empty" role="img" aria-label={label}>
        <p className="muted">{label}</p>
      </div>
    );
  }

  const balances = points.map((point) => point.balance);
  const min = Math.min(...balances);
  const max = Math.max(...balances);
  const span = Math.max(max - min, 1);
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((point, index) => {
    const x =
      points.length === 1 ? padX + innerW / 2 : padX + (index / (points.length - 1)) * innerW;
    const y = padY + innerH - ((point.balance - min) / span) * innerH;
    return { x, y, ...point };
  });

  const line = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L${coords[coords.length - 1]!.x.toFixed(1)} ${(padY + innerH).toFixed(1)} L${coords[0]!.x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`;
  const last = coords[coords.length - 1]!;
  const first = coords[0]!;

  return (
    <div className="finance-chart" role="img" aria-label={label}>
      <svg viewBox={`0 0 ${width} ${height}`} className="finance-chart-svg" aria-hidden>
        <path className="finance-chart-area" d={area} />
        <path className="finance-chart-line" d={line} fill="none" />
        <circle className="finance-chart-dot" cx={last.x} cy={last.y} r="3.5" />
      </svg>
      <div className="finance-chart-meta">
        <span>{formatMoney(first.balance, locale)}</span>
        <span>{formatMoney(last.balance, locale)}</span>
      </div>
    </div>
  );
}

export function ClubFinancesPanel({ club, ledger, standing }: ClubFinancesPanelProps) {
  const { t, locale } = useLocale();

  const clubLedger = useMemo(() => {
    return ledger
      .filter((entry) => entry.clubId === club.id)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  }, [ledger, club.id]);

  const chartPoints = useMemo(
    () =>
      clubLedger.map((entry) => ({
        date: entry.date,
        balance: entry.balanceAfter,
      })),
    [clubLedger],
  );

  const movements = useMemo(
    () => clubLedger.filter((entry) => entry.kind !== "opening" && entry.kind !== "projected"),
    [clubLedger],
  );

  const income = useMemo(
    () =>
      movements.filter((entry) => entry.amount > 0).reduce((sum, entry) => sum + entry.amount, 0),
    [movements],
  );
  const expenses = useMemo(
    () =>
      movements
        .filter((entry) => entry.amount < 0)
        .reduce((sum, entry) => sum + Math.abs(entry.amount), 0),
    [movements],
  );
  const net = income - expenses;
  const wagePressure = club.wageBudget > 0 ? club.wageBill / club.wageBudget : 0;

  const recent = useMemo(() => [...movements].reverse().slice(0, 40), [movements]);

  return (
    <div className="finance-panel">
      <div className="finance-strip" aria-label={t("desktop.club.finances")}>
        <div>
          <span className="muted">{t("desktop.club.balance")}</span>
          <strong className="finance-value">{formatMoney(club.balance, locale)}</strong>
        </div>
        <div>
          <span className="muted">{t("desktop.club.transferBudget")}</span>
          <strong className="finance-value">{formatMoney(club.transferBudget, locale)}</strong>
        </div>
        <div>
          <span className="muted">{t("desktop.club.wageBudget")}</span>
          <strong className="finance-value">{formatMoney(club.wageBudget, locale)}</strong>
        </div>
        <div>
          <span className="muted">{t("desktop.club.wageBill")}</span>
          <strong className="finance-value">{formatMoney(club.wageBill, locale)}</strong>
        </div>
        <div>
          <span className="muted">{t("desktop.club.squadValue")}</span>
          <strong className="finance-value">{formatMoney(club.squadValue, locale)}</strong>
        </div>
        <div>
          <span className="muted">{t("desktop.club.financeNet")}</span>
          <strong className={`finance-value${net >= 0 ? " is-positive" : " is-negative"}`}>
            {formatMoney(net, locale)}
          </strong>
        </div>
      </div>

      <div className="finance-summary-row">
        <p className="meta finance-summary-line">
          {t("desktop.club.financeCashflow", {
            income: formatMoney(income, locale),
            expenses: formatMoney(expenses, locale),
          })}
        </p>
        <p className="meta finance-summary-line">
          {t("desktop.club.financeWagePressure", {
            pct: Math.round(wagePressure * 100),
          })}
        </p>
        <div className="finance-summary-line finance-reputation-row">
          <span className="muted">{t("desktop.club.reputation")}</span>
          <ReputationStars reputation={club.reputation} size="sm" />
        </div>
        {standing ? (
          <p className="meta finance-summary-line">
            {t("desktop.club.financeMeta", {
              points: standing.points,
              gd: standing.scoreFor - standing.scoreAgainst,
              reputation: reputationToStars(club.reputation).toFixed(1),
            })}
          </p>
        ) : null}
      </div>

      <section className="finance-section" aria-labelledby="finance-balance-heading">
        <h3 id="finance-balance-heading" className="finance-section-title">
          {t("desktop.club.financeBalanceChart")}
        </h3>
        <BalanceChart
          points={chartPoints}
          locale={locale}
          label={
            chartPoints.length === 0
              ? t("desktop.club.financeChartEmpty")
              : t("desktop.club.financeBalanceChart")
          }
        />
      </section>

      <section className="finance-section" aria-labelledby="finance-ledger-heading">
        <div className="finance-section-head">
          <h3 id="finance-ledger-heading" className="finance-section-title">
            {t("desktop.club.financeLedger")}
          </h3>
          <span className="muted finance-ledger-count">
            {t("desktop.club.financeLedgerCount", { count: recent.length })}
          </span>
        </div>
        {recent.length === 0 ? (
          <p className="muted">{t("desktop.club.financeLedgerEmpty")}</p>
        ) : (
          <ul className="finance-ledger-list">
            {recent.map((entry) => {
              const positive = entry.amount > 0;
              const neutral = entry.amount === 0;
              return (
                <li key={entry.id} className="finance-ledger-row">
                  <div className="finance-ledger-main">
                    <span className="finance-ledger-kind">{t(kindLabelKey(entry.kind))}</span>
                    <span className="finance-ledger-label">{entry.label}</span>
                    <span className="muted finance-ledger-date">{entry.date}</span>
                  </div>
                  <div className="finance-ledger-amounts">
                    <strong
                      className={`finance-ledger-amount${neutral ? "" : positive ? " is-positive" : " is-negative"}`}
                    >
                      {neutral
                        ? "—"
                        : `${positive ? "+" : "−"}${formatMoney(Math.abs(entry.amount), locale)}`}
                    </strong>
                    <span className="muted finance-ledger-balance">
                      {formatMoney(entry.balanceAfter, locale)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
