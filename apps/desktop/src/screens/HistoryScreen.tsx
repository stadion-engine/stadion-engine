// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { ClubNameCell } from "../components/ClubNameCell";
import { useLocale } from "../i18n/LocaleProvider";
import type { HonourView, SeasonView } from "../worker/messages";

interface HistoryScreenProps {
  season: SeasonView;
  competitionId: string | null;
  onOpenClub: (clubId: string) => void;
}

export function HistoryScreen({ season, competitionId, onOpenClub }: HistoryScreenProps) {
  const { t } = useLocale();
  const honours = season.honours;
  const rows = useMemo(
    () => honoursForCompetition(honours ?? [], competitionId),
    [honours, competitionId],
  );

  return (
    <div className="history-screen">
      <p className="meta">{t("desktop.history.meta")}</p>

      {honours === undefined ? null : rows.length === 0 ? (
        <p className="empty">{t("desktop.history.empty")}</p>
      ) : (
        <div className="table-wrap">
          <table className="table history-table">
            <thead>
              <tr>
                <th>{t("desktop.history.season")}</th>
                <th>{t("desktop.history.champion")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const club = season.clubs.find((item) => item.id === row.championId);
                return (
                  <tr key={`${row.seasonYear}-${row.competitionId}`}>
                    <td>{row.seasonYear}</td>
                    <td>
                      <ClubNameCell
                        name={row.championName}
                        crest={club?.graphics.crest}
                        clubId={row.championId}
                        onOpenClub={onOpenClub}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function honoursForCompetition(honours: HonourView[], competitionId: string | null): HonourView[] {
  if (!competitionId) return [];
  return honours
    .filter((row) => row.competitionId === competitionId)
    .sort((left, right) => right.seasonYear - left.seasonYear);
}
