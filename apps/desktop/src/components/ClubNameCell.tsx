// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClubCrestView } from "../worker/messages";
import { ClubCrest } from "./ClubCrest";

interface ClubNameCellProps {
  name: string;
  crest?: ClubCrestView;
  size?: "sm" | "md";
  clubId?: string;
  onOpenClub?: (clubId: string) => void;
}

/** Club name with optional crest; opens the club screen when `onOpenClub` is set. */
export function ClubNameCell({ name, crest, size = "sm", clubId, onOpenClub }: ClubNameCellProps) {
  const interactive = Boolean(clubId && onOpenClub);
  const content = (
    <>
      {crest ? <ClubCrest crest={crest} name={name} size={size} /> : null}
      <span className="club-name-cell-label">{name}</span>
    </>
  );

  if (!interactive || !clubId || !onOpenClub) {
    return <span className="club-name-cell">{content}</span>;
  }

  return (
    <button
      type="button"
      className="club-name-cell club-name-cell--link"
      onClick={(event) => {
        event.stopPropagation();
        onOpenClub(clubId);
      }}
    >
      {content}
    </button>
  );
}
