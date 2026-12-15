// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClubSubId, GameScreenId, LeagueSubId } from "../state/types";

/** Snapshot of in-game UI location for back/forward navigation. */
export interface NavLocation {
  screen: GameScreenId;
  customScreenId?: string | null;
  focusedClubId: string | null;
  competitionId: string | null;
  leagueSub: LeagueSubId;
  clubSub: ClubSubId;
}

export interface NavHistoryState {
  stack: NavLocation[];
  index: number;
}

export type NavHistoryAction =
  | { type: "push"; location: NavLocation }
  | { type: "replace"; location: NavLocation }
  | { type: "back" }
  | { type: "forward" };

export function navLocationsEqual(a: NavLocation, b: NavLocation): boolean {
  return (
    a.screen === b.screen &&
    (a.customScreenId ?? null) === (b.customScreenId ?? null) &&
    a.focusedClubId === b.focusedClubId &&
    a.competitionId === b.competitionId &&
    a.leagueSub === b.leagueSub &&
    a.clubSub === b.clubSub
  );
}

export function createNavHistory(initial: NavLocation): NavHistoryState {
  return { stack: [initial], index: 0 };
}

export function navHistoryReducer(
  state: NavHistoryState,
  action: NavHistoryAction,
): NavHistoryState {
  switch (action.type) {
    case "push": {
      const current = state.stack[state.index];
      if (current && navLocationsEqual(current, action.location)) return state;
      const stack = [...state.stack.slice(0, state.index + 1), action.location];
      return { stack, index: stack.length - 1 };
    }
    case "replace": {
      const current = state.stack[state.index];
      if (current && navLocationsEqual(current, action.location)) return state;
      const stack = state.stack.slice();
      stack[state.index] = action.location;
      return { stack, index: state.index };
    }
    case "back":
      return state.index > 0 ? { ...state, index: state.index - 1 } : state;
    case "forward":
      return state.index < state.stack.length - 1 ? { ...state, index: state.index + 1 } : state;
    default:
      return state;
  }
}

export function navHistoryLocation(state: NavHistoryState): NavLocation {
  return state.stack[state.index] ?? state.stack[0]!;
}
