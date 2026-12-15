// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  buildTemplateWidgets,
  createCustomScreen,
  createWidgetInstance,
  parseCustomScreensDocument,
  reorderItems,
  serializeCustomScreensDocument,
} from "./storage";

describe("customScreens storage", () => {
  it("creates blank and template screens with valid widgets", () => {
    const blank = createCustomScreen("My View", "blank");
    expect(blank.name).toBe("My View");
    expect(blank.widgets).toHaveLength(0);

    const leagueHub = createCustomScreen("League Hub", "league-hub");
    expect(leagueHub.widgets.map((w) => w.type)).toEqual([
      "calendar-strip",
      "league-standings",
      "fixtures-results",
    ]);

    const clubDash = buildTemplateWidgets("club-dashboard");
    expect(clubDash.map((w) => w.type)).toEqual([
      "club-summary",
      "fixtures-results",
      "squad-overview",
      "club-finances",
    ]);
  });

  it("round-trips serialized documents and sanitizes invalid entries", () => {
    const screen = createCustomScreen("Central", "blank");
    screen.widgets.push(
      createWidgetInstance("league-standings", {
        title: "Serie A",
        span: 8,
        height: 380,
        config: { competitionId: "serie_a", compact: true },
      }),
    );

    const json = serializeCustomScreensDocument([screen]);
    const parsed = parseCustomScreensDocument(JSON.parse(json));
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.name).toBe("Central");
    expect(parsed[0]?.widgets[0]?.title).toBe("Serie A");
    expect(parsed[0]?.widgets[0]?.span).toBe(8);
    expect(parsed[0]?.widgets[0]?.height).toBe(380);

    // Invalid widget type and invalid span are handled gracefully
    const dirty = parseCustomScreensDocument({
      version: 1,
      screens: [
        {
          id: "s1",
          name: "Dirty",
          widgets: [
            { id: "w1", type: "unknown-widget", span: 6, config: {} },
            { id: "w2", type: "inbox-feed", span: 99, config: {} },
          ],
        },
        { id: "s1", name: "Duplicate id", widgets: [] },
        { id: "", name: "Empty id", widgets: [] },
      ],
    });

    expect(dirty).toHaveLength(1);
    expect(dirty[0]?.widgets).toHaveLength(1);
    expect(dirty[0]?.widgets[0]?.type).toBe("inbox-feed");
    expect(dirty[0]?.widgets[0]?.span).toBe(4); // default span for inbox-feed
  });

  it("reorders items safely", () => {
    expect(reorderItems(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(reorderItems(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(reorderItems(["a", "b", "c"], -1, 1)).toEqual(["a", "b", "c"]);
    expect(reorderItems(["a", "b", "c"], 1, 1)).toEqual(["a", "b", "c"]);
  });
});
