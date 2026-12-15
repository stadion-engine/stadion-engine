// SPDX-License-Identifier: AGPL-3.0-or-later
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
}

const NAV_KEY: Record<BuiltinGameScreenId, string> = {
  home: "desktop.nav.home",
  league: "desktop.nav.league",
  club: "desktop.nav.club",
  match: "desktop.nav.match",
  market: "desktop.nav.market",
  inbox: "desktop.nav.inbox",
};

export function TopNav({
  activeScreen,
  activeCustomScreenId,
  inboxCount,
  customScreens,
  onNavigateBuiltin,
  onNavigateCustom,
  onCreateScreen,
}: TopNavProps) {
  const { t } = useLocale();

  return (
    <nav className="top-nav" aria-label={t("desktop.nav.aria")}>
      <ul className="top-nav-tabs">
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

        {customScreens.map((screen) => {
          const isActive = activeScreen === "custom" && activeCustomScreenId === screen.id;
          return (
            <li key={screen.id} className="top-nav-item">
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
