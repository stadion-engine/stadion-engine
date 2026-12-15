// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  createNavHistory,
  navHistoryLocation,
  navHistoryReducer,
  type NavLocation,
} from "./navHistory";

const base: NavLocation = {
  screen: "inbox",
  focusedClubId: "a",
  competitionId: "league-1",
  leagueSub: "table",
  clubSub: "squad",
};

describe("navHistoryReducer", () => {
  it("pushes and walks back/forward", () => {
    let state = createNavHistory(base);
    state = navHistoryReducer(state, {
      type: "push",
      location: { ...base, screen: "league" },
    });
    state = navHistoryReducer(state, {
      type: "push",
      location: { ...base, screen: "club", focusedClubId: "b" },
    });
    expect(state.stack).toHaveLength(3);
    expect(navHistoryLocation(state).screen).toBe("club");

    state = navHistoryReducer(state, { type: "back" });
    expect(navHistoryLocation(state).screen).toBe("league");
    state = navHistoryReducer(state, { type: "back" });
    expect(navHistoryLocation(state).screen).toBe("inbox");
    state = navHistoryReducer(state, { type: "forward" });
    expect(navHistoryLocation(state).screen).toBe("league");
  });

  it("clears forward stack on push after back", () => {
    let state = createNavHistory(base);
    state = navHistoryReducer(state, {
      type: "push",
      location: { ...base, screen: "league" },
    });
    state = navHistoryReducer(state, {
      type: "push",
      location: { ...base, screen: "club" },
    });
    state = navHistoryReducer(state, { type: "back" });
    state = navHistoryReducer(state, {
      type: "push",
      location: { ...base, screen: "market" },
    });
    expect(state.stack.map((entry) => entry.screen)).toEqual(["inbox", "league", "market"]);
    expect(navHistoryLocation(state).screen).toBe("market");
  });

  it("ignores duplicate push", () => {
    let state = createNavHistory(base);
    state = navHistoryReducer(state, { type: "push", location: base });
    expect(state.stack).toHaveLength(1);
  });

  it("tracks distinct custom screen ids in history", () => {
    let state = createNavHistory(base);
    state = navHistoryReducer(state, {
      type: "push",
      location: { ...base, screen: "custom", customScreenId: "screen_1" },
    });
    state = navHistoryReducer(state, {
      type: "push",
      location: { ...base, screen: "custom", customScreenId: "screen_2" },
    });
    expect(state.stack).toHaveLength(3);
    expect(navHistoryLocation(state).customScreenId).toBe("screen_2");

    state = navHistoryReducer(state, { type: "back" });
    expect(navHistoryLocation(state).customScreenId).toBe("screen_1");
  });
});
