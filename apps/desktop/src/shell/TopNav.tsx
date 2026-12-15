// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLayoutEffect, useRef, useState } from "react";
import { reorderItems } from "../customScreens/storage";
import { useLocale } from "../i18n/LocaleProvider";
import { GAME_NAV_IDS, type BuiltinGameScreenId, type GameScreenId } from "../state/types";

export interface TopNavCustomScreenItem {
  id: string;
  name: string;
}

interface TopNavProps {
  activeScreen: GameScreenId;
  activeCustomScreenId: string | null;
  inboxCount: number;
  customScreens: readonly TopNavCustomScreenItem[];
  onNavigateBuiltin: (id: BuiltinGameScreenId) => void;
  onNavigateCustom: (customScreenId: string) => void;
  onCreateScreen: () => void;
  onReorderCustomScreens?: (fromIndex: number, toIndex: number) => void;
}

const NAV_KEY: Record<BuiltinGameScreenId, string> = {
  inbox: "desktop.nav.inbox",
  league: "desktop.nav.league",
  club: "desktop.nav.club",
  match: "desktop.nav.match",
  market: "desktop.nav.market",
};

export function TopNav({
  activeScreen,
  activeCustomScreenId,
  inboxCount,
  customScreens,
  onNavigateBuiltin,
  onNavigateCustom,
  onCreateScreen,
  onReorderCustomScreens,
}: TopNavProps) {
  const { t } = useLocale();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [previewOrder, setPreviewOrder] = useState<string[] | null>(null);
  const tabRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const prevRectsRef = useRef<Map<string, DOMRect> | null>(null);
  const lastSwapRef = useRef<{ at: number } | null>(null);
  const droppedRef = useRef(false);

  const captureTabRects = () => {
    const rects = new Map<string, DOMRect>();
    for (const [id, el] of tabRefs.current) {
      rects.set(id, el.getBoundingClientRect());
    }
    prevRectsRef.current = rects;
  };

  useLayoutEffect(() => {
    const prevRects = prevRectsRef.current;
    prevRectsRef.current = null;
    if (!prevRects) return;

    for (const [id, el] of tabRefs.current) {
      if (id === draggingId) continue;
      const prev = prevRects.get(id);
      if (!prev) continue;
      const next = el.getBoundingClientRect();
      const dx = prev.left - next.left;
      if (Math.abs(dx) < 0.5) continue;

      el.style.transition = "none";
      el.style.transform = `translate3d(${dx}px, 0, 0)`;
      void el.getBoundingClientRect();
      el.style.transition = "transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)";
      el.style.transform = "";
      const cleanup = (event: TransitionEvent) => {
        if (event.target !== el) return;
        el.style.transition = "";
        el.removeEventListener("transitionend", cleanup);
      };
      el.addEventListener("transitionend", cleanup);
    }
  }, [previewOrder]);

  const displayedCustomScreens = (() => {
    if (!previewOrder) return customScreens;
    const byId = new Map(customScreens.map((s) => [s.id, s]));
    return previewOrder
      .map((id) => byId.get(id))
      .filter((s): s is TopNavCustomScreenItem => s !== undefined);
  })();

  const canReorder = Boolean(onReorderCustomScreens && customScreens.length > 1);

  return (
    <nav className="top-nav" aria-label={t("desktop.nav.aria")}>
      <ul
        className={`top-nav-tabs${draggingId ? " is-dragging-tabs" : ""}`}
        onDragOver={(event) => {
          if (!draggingId) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
        }}
        onDrop={(event) => {
          if (!draggingId || !previewOrder || !onReorderCustomScreens) return;
          event.preventDefault();
          droppedRef.current = true;
          const originalIndex = customScreens.findIndex((s) => s.id === draggingId);
          const finalIndex = previewOrder.indexOf(draggingId);
          if (originalIndex !== -1 && finalIndex !== -1 && originalIndex !== finalIndex) {
            onReorderCustomScreens(originalIndex, finalIndex);
          }
          setDraggingId(null);
          setPreviewOrder(null);
          lastSwapRef.current = null;
        }}
      >
        {GAME_NAV_IDS.map((id) => {
          const isActive = activeScreen === id;
          return (
            <li key={id} className="top-nav-item">
              <button
                type="button"
                className={`top-nav-tab${isActive ? " active" : ""}`}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onNavigateBuiltin(id)}
              >
                <span>{t(NAV_KEY[id])}</span>
                {id === "inbox" && inboxCount > 0 ? (
                  <span className="top-nav-badge">{inboxCount}</span>
                ) : null}
              </button>
            </li>
          );
        })}

        {customScreens.length > 0 ? <li className="top-nav-divider" aria-hidden="true" /> : null}

        {displayedCustomScreens.map((screen) => {
          const isActive = activeScreen === "custom" && activeCustomScreenId === screen.id;
          const isDragging = draggingId === screen.id;
          return (
            <li
              key={screen.id}
              ref={(el) => {
                if (el) {
                  tabRefs.current.set(screen.id, el);
                } else {
                  tabRefs.current.delete(screen.id);
                }
              }}
              className={`top-nav-item${isDragging ? " is-dragging" : ""}`}
              draggable={canReorder}
              onDragStart={(event) => {
                if (!canReorder) return;
                window.getSelection()?.removeAllRanges();
                droppedRef.current = false;
                lastSwapRef.current = null;
                setDraggingId(screen.id);
                setPreviewOrder(customScreens.map((s) => s.id));
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", screen.id);
              }}
              onDragOver={(event) => {
                if (!draggingId) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (screen.id === draggingId || !previewOrder) return;
                const now = performance.now();
                if (lastSwapRef.current && now - lastSwapRef.current.at < 180) {
                  return;
                }
                const dragEl = tabRefs.current.get(draggingId);
                const targetEl = tabRefs.current.get(screen.id);
                if (dragEl && targetEl) {
                  const dragRect = dragEl.getBoundingClientRect();
                  const targetRect = targetEl.getBoundingClientRect();
                  const targetMidX = targetRect.left + targetRect.width * 0.5;
                  if (dragRect.left < targetRect.left && event.clientX < targetMidX) return;
                  if (dragRect.left > targetRect.left && event.clientX > targetMidX) return;
                }
                const fromIndex = previewOrder.indexOf(draggingId);
                const toIndex = previewOrder.indexOf(screen.id);
                if (fromIndex !== -1 && toIndex !== -1 && fromIndex !== toIndex) {
                  captureTabRects();
                  lastSwapRef.current = { at: now };
                  setPreviewOrder(reorderItems(previewOrder, fromIndex, toIndex));
                }
              }}
              onDragEnd={() => {
                if (!droppedRef.current && previewOrder) {
                  captureTabRects();
                }
                setDraggingId(null);
                setPreviewOrder(null);
                lastSwapRef.current = null;
                droppedRef.current = false;
              }}
            >
              <button
                type="button"
                className={`top-nav-tab top-nav-tab--custom${isActive ? " active" : ""}`}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onNavigateCustom(screen.id)}
                title={screen.name}
              >
                <span className="top-nav-tab-label">{screen.name}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="top-nav-actions">
        <button
          type="button"
          className="top-nav-build-btn"
          onClick={onCreateScreen}
          title={t("desktop.customScreens.buildScreenHint")}
        >
          <span aria-hidden="true">+</span>
          <span>{t("desktop.customScreens.buildScreen")}</span>
        </button>
      </div>
    </nav>
  );
}
