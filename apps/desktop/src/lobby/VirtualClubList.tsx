// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useRef, useState, type UIEvent } from "react";
import { ClubNameCell } from "../components/ClubNameCell";
import type { LobbyClubOption } from "./clubOptions";

const ROW_HEIGHT_PX = 44;
const OVERSCAN = 8;
/** Below this count, render a plain list — virtualization overhead isn't worth it. */
const VIRTUALIZE_THRESHOLD = 40;

export interface VirtualClubListProps {
  clubs: readonly LobbyClubOption[];
  selectedClubId: string | null;
  campaignMode: "manager" | "observer";
  busy: boolean;
  onSelect: (clubId: string) => void;
}

function ClubRow({
  club,
  active,
  busy,
  campaignMode,
  onSelect,
}: {
  club: LobbyClubOption;
  active: boolean;
  busy: boolean;
  campaignMode: "manager" | "observer";
  onSelect: (clubId: string) => void;
}) {
  return (
    <button
      type="button"
      disabled={busy || campaignMode !== "manager"}
      title={club.name}
      className={`miller-item miller-item-club${active ? " active" : ""}`}
      onClick={() => onSelect(club.id)}
    >
      <ClubNameCell name={club.shortName ?? club.name} crest={club.crest} size="sm" />
      {club.code ? <span className="miller-code-badge">{club.code}</span> : null}
    </button>
  );
}

/** Windowed club list for large divisions — only mounts visible rows. */
export function VirtualClubList({
  clubs,
  selectedClubId,
  campaignMode,
  busy,
  onSelect,
}: VirtualClubListProps) {
  const scrollerRef = useRef<HTMLUListElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(480);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const measure = () => setViewportHeight(el.clientHeight || 480);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [clubs.length]);

  const { start, end, offsetY, totalHeight } = useMemo(() => {
    const visible = Math.ceil(viewportHeight / ROW_HEIGHT_PX) + OVERSCAN * 2;
    const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT_PX) - OVERSCAN);
    const endIdx = Math.min(clubs.length, startIdx + visible);
    return {
      start: startIdx,
      end: endIdx,
      offsetY: startIdx * ROW_HEIGHT_PX,
      totalHeight: clubs.length * ROW_HEIGHT_PX,
    };
  }, [clubs.length, scrollTop, viewportHeight]);

  function onScroll(event: UIEvent<HTMLUListElement>) {
    setScrollTop(event.currentTarget.scrollTop);
  }

  if (clubs.length <= VIRTUALIZE_THRESHOLD) {
    return (
      <ul className="miller-list">
        {clubs.map((club) => (
          <li key={club.id}>
            <ClubRow
              club={club}
              active={campaignMode === "manager" && selectedClubId === club.id}
              busy={busy}
              campaignMode={campaignMode}
              onSelect={onSelect}
            />
          </li>
        ))}
      </ul>
    );
  }

  const slice = clubs.slice(start, end);

  return (
    <ul ref={scrollerRef} className="miller-list miller-list--virtual" onScroll={onScroll}>
      <li className="miller-list-spacer" style={{ height: totalHeight }} aria-hidden="true">
        <ul className="miller-list-window" style={{ transform: `translateY(${offsetY}px)` }}>
          {slice.map((club) => (
            <li key={club.id} style={{ height: ROW_HEIGHT_PX }}>
              <ClubRow
                club={club}
                active={campaignMode === "manager" && selectedClubId === club.id}
                busy={busy}
                campaignMode={campaignMode}
                onSelect={onSelect}
              />
            </li>
          ))}
        </ul>
      </li>
    </ul>
  );
}
