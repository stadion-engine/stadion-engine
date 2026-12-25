// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { CompetitionView, FixtureView, SeasonView, StandingView } from "../worker/messages";
import {
  competitionPhaseSlides,
  currentPhaseIndex,
  phaseDefinitionMessage,
  phaseIsUnscheduled,
} from "./competitionPhases";

const t = (key: string, params?: Record<string, string | number>) => {
  if (key === "desktop.league.qualifyingRound") return `Fase prévia ${params?.round}`;
  if (key === "desktop.league.prelim") return "Fase prévia";
  if (key === "desktop.league.prelimPlayoff") return "Play-off preliminar";
  if (key === "desktop.league.playoff") return "Play-off";
  if (key === "desktop.league.prelimWithPath") return `${params?.phase} · ${params?.path}`;
  if (key === "desktop.league.prelimPathChampions") return "campeões";
  if (key === "desktop.league.prelimPathLeague") return "liga";
  if (key === "desktop.league.prelimPathMain") return "geral";
  if (key === "desktop.league.prelimPathWest") return "oeste";
  if (key === "desktop.league.prelimPathEast") return "leste";
  if (key === "desktop.fixtureGrid.cupPhase.r16") return "Oitavas de final";
  if (key === "desktop.fixtureGrid.cupPhase.quarter") return "Quartas de final";
  if (key === "desktop.fixtureGrid.cupPhase.semi") return "Semifinais";
  if (key === "desktop.fixtureGrid.cupPhase.final") return "Final";
  if (key === "desktop.fixtureGrid.cupPhase.r32") return "16 avos de final";
  if (key === "desktop.fixtureGrid.cupPhase.roundOf") return `Fase de ${params?.teams}`;
  return key;
};

function competition(
  partial: Partial<CompetitionView> & Pick<CompetitionView, "id" | "name">,
): CompetitionView {
  return {
    kind: "roundRobin",
    reputation: 5000,
    participantIds: [],
    ...partial,
  };
}

function standing(id: string, name: string): StandingView {
  return {
    participantId: id,
    name,
    played: 1,
    won: 1,
    drawn: 0,
    lost: 0,
    scoreFor: 1,
    scoreAgainst: 0,
    points: 3,
  };
}

function fixture(
  partial: Partial<FixtureView> & Pick<FixtureView, "id" | "competitionId" | "round">,
): FixtureView {
  return {
    competitionName: partial.competitionId,
    homeId: "a",
    awayId: "b",
    homeName: "A",
    awayName: "B",
    homeScore: null,
    awayScore: null,
    scheduledOn: "2027-04-01",
    ...partial,
  };
}

function season(partial: Partial<SeasonView>): SeasonView {
  return {
    competitions: [],
    clubs: [],
    standings: [],
    standingsByCompetitionId: {},
    fixtures: [],
    currentDate: "2027-04-10",
    ...partial,
  } as SeasonView;
}

describe("competitionPhaseSlides", () => {
  it("keeps a single table slide for a round-robin league", () => {
    const league = competition({ id: "bra_a", name: "Série A" });
    const slides = competitionPhaseSlides(
      season({
        competitions: [league],
        standingsByCompetitionId: { bra_a: [standing("c1", "Clube")] },
      }),
      league,
      t,
    );
    expect(slides).toHaveLength(1);
    expect(slides[0]).toMatchObject({ kind: "table", tableId: "bra_a", label: "Série A" });
  });

  it("lists group, knockout and preliminary phases in calendar order", () => {
    const cup = competition({
      id: "sa_continental_cup",
      name: "Copa Continental",
      kind: "custom",
    });
    const slides = competitionPhaseSlides(
      season({
        competitions: [cup],
        standingsByCompetitionId: {
          sa_continental_cup: [standing("c1", "Clube"), standing("c2", "Outro")],
          sa_continental_cup__PHASE__Prelim__sa_t1_qr1: [],
          "sa_continental_cup__PHASE__Fase de Grupos__GROUP__1": [standing("c1", "Clube")],
          "sa_continental_cup__PHASE__Fase de Grupos__GROUP__2": [standing("c2", "Outro")],
          "sa_continental_cup__PHASE__Mata-mata": [],
        },
        fixtures: [
          fixture({
            id: "p1",
            competitionId: "sa_continental_cup__PHASE__Prelim__sa_t1_qr1",
            round: 1,
            scheduledOn: "2027-02-10",
          }),
          fixture({
            id: "g1",
            competitionId: "sa_continental_cup__PHASE__Fase de Grupos__GROUP__1",
            round: 1,
            scheduledOn: "2027-04-07",
          }),
          fixture({
            id: "k1",
            competitionId: "sa_continental_cup__PHASE__Mata-mata",
            round: 1,
            scheduledOn: "2027-08-01",
            homeId: "c1",
            awayId: "c2",
          }),
          fixture({
            id: "k2",
            competitionId: "sa_continental_cup__PHASE__Mata-mata",
            round: 1,
            scheduledOn: "2027-08-01",
            homeId: "c3",
            awayId: "c4",
          }),
          fixture({
            id: "k3",
            competitionId: "sa_continental_cup__PHASE__Mata-mata",
            round: 2,
            scheduledOn: "2027-09-01",
            homeId: "c1",
            awayId: "c3",
          }),
        ],
      }),
      cup,
      t,
    );

    expect(slides.map((slide) => slide.kind)).toEqual([
      "knockout",
      "groups",
      "knockout",
      "knockout",
    ]);
    expect(slides[0]?.label).toBe("Fase prévia 1");
    expect(slides[1]?.groups).toHaveLength(2);
    expect(slides[2]?.label).toBe("Semifinais");
    expect(slides[3]?.label).toBe("Final");
    expect(slides.some((slide) => slide.label === "Copa Continental")).toBe(false);
  });

  it("lists later South American preliminary rounds before they are drawn", () => {
    const cup = competition({
      id: "sa_continental_cup",
      name: "Copa Continental",
      kind: "custom",
      calendar: {
        type: "phased",
        startMonth: 1,
        endMonth: 11,
        phases: [
          {
            type: "preliminary_knockout",
            name: "sa_t1_qr1",
            order: 0,
            format: "preliminary_knockout",
            teamsQualify: 4,
            pointsCarryOver: false,
            knockoutRounds: 1,
            windowStart: "2027-01-27",
            windowEnd: "2027-02-04",
          },
          {
            type: "preliminary_knockout",
            name: "sa_t1_qr2",
            order: 1,
            format: "preliminary_knockout",
            teamsQualify: 8,
            pointsCarryOver: false,
            knockoutRounds: 1,
            windowStart: "2027-02-10",
            windowEnd: "2027-02-18",
            definedAfter: "2027-02-04",
          },
          {
            type: "preliminary_knockout",
            name: "sa_t1_qr3",
            order: 2,
            format: "preliminary_knockout",
            teamsQualify: 4,
            pointsCarryOver: false,
            knockoutRounds: 1,
            windowStart: "2027-02-24",
            windowEnd: "2027-03-04",
            definedAfter: "2027-02-18",
          },
          {
            type: "groups",
            name: "Fase de Grupos",
            order: 1,
            format: "groups",
            teamsQualify: 16,
            pointsCarryOver: false,
            windowStart: "2027-04-07",
            windowEnd: "2027-05-28",
            definedAfter: "2027-03-04",
          },
          {
            type: "knockout",
            name: "Mata-mata",
            order: 2,
            format: "knockout",
            teamsQualify: 1,
            pointsCarryOver: false,
            knockoutRounds: 4,
            windowStart: "2027-07-15",
            windowEnd: "2027-11-30",
          },
        ],
      },
    });
    const view = season({
      competitions: [cup],
      standingsByCompetitionId: {
        sa_continental_cup: [standing("c1", "Clube")],
        sa_continental_cup__PHASE__Prelim__sa_t1_qr1: [],
        sa_continental_cup__PHASE__PrelimHold__sa_t1_qr2: [],
      },
      fixtures: [
        fixture({
          id: "p1",
          competitionId: "sa_continental_cup__PHASE__Prelim__sa_t1_qr1",
          round: 1,
          scheduledOn: "2027-01-27",
        }),
      ],
    });
    const slides = competitionPhaseSlides(view, cup, t);
    expect(slides.map((slide) => slide.label)).toEqual([
      "Fase prévia 1",
      "Fase prévia 2",
      "Fase prévia 3",
      "Fase de Grupos",
      "Oitavas de final",
      "Quartas de final",
      "Semifinais",
      "Final",
    ]);
    expect(phaseIsUnscheduled(slides[1]!, view)).toBe(true);
    expect(phaseIsUnscheduled(slides[2]!, view)).toBe(true);
    expect(slides[1]).toMatchObject({
      kind: "knockout",
      windowStart: "2027-02-10",
      windowEnd: "2027-02-18",
      definedAfter: "2027-02-04",
    });
    expect(
      phaseDefinitionMessage(
        slides[1]!,
        (key, params) => {
          if (key === "desktop.league.phaseNotCalendared") {
            return "Esta fase ainda não está calendarizada.";
          }
          if (key === "desktop.league.phaseDefinedAfterPeriod") {
            return `Será definida após ${params?.date}, no período de ${params?.start} a ${params?.end}.`;
          }
          return key;
        },
        (iso) => iso,
      ),
    ).toBe(
      "Esta fase ainda não está calendarizada. Será definida após 2027-02-04, no período de 2027-02-10 a 2027-02-18.",
    );
  });

  it("keeps the parent league table when later knockout phases exist", () => {
    const cup = competition({
      id: "eu_continental_cup",
      name: "Copa Continental da Europa",
      kind: "custom",
    });
    const slides = competitionPhaseSlides(
      season({
        competitions: [cup],
        standingsByCompetitionId: {
          eu_continental_cup: [standing("c1", "Clube"), standing("c2", "Outro")],
          "eu_continental_cup__PHASE__Mata-mata": [],
        },
        fixtures: [
          fixture({
            id: "l1",
            competitionId: "eu_continental_cup",
            round: 1,
            scheduledOn: "2027-09-16",
          }),
          fixture({
            id: "k1",
            competitionId: "eu_continental_cup__PHASE__Mata-mata",
            round: 1,
            scheduledOn: "2028-02-10",
            homeId: "c1",
            awayId: "c2",
          }),
        ],
      }),
      cup,
      t,
    );
    expect(slides.map((slide) => slide.kind)).toEqual(["table", "knockout"]);
    expect(slides[0]).toMatchObject({
      kind: "table",
      tableId: "eu_continental_cup",
      label: "Copa Continental da Europa",
    });
  });

  it("names European preliminary paths apart and keeps the playoff before the knockout", () => {
    const cup = competition({
      id: "eu_continental_cup",
      name: "Copa Continental da Europa",
      kind: "custom",
      calendar: {
        type: "phased",
        startMonth: 7,
        endMonth: 5,
        phases: [
          {
            type: "league_phase",
            name: "Fase de Liga",
            order: 1,
            format: "league_phase",
            teamsQualify: 24,
            pointsCarryOver: false,
            knockoutRounds: 8,
          },
          {
            type: "playoff",
            name: "Repescagem",
            order: 2,
            format: "playoff_range",
            teamsQualify: 8,
            pointsCarryOver: false,
            knockoutRounds: 1,
          },
          {
            type: "knockout",
            name: "Mata-mata",
            order: 3,
            format: "merge_knockout",
            teamsQualify: 1,
            pointsCarryOver: false,
            knockoutRounds: 4,
          },
        ],
      },
    });
    const slides = competitionPhaseSlides(
      season({
        competitions: [cup],
        standingsByCompetitionId: {
          eu_continental_cup: [standing("c1", "Clube"), standing("c2", "Outro")],
        },
        fixtures: [
          fixture({
            id: "qr2c",
            competitionId: "eu_continental_cup__PHASE__Prelim__eu_t1_qr2_c",
            round: 1,
            scheduledOn: "2026-07-22",
          }),
          fixture({
            id: "qr2l",
            competitionId: "eu_continental_cup__PHASE__Prelim__eu_t1_qr2_l",
            round: 1,
            scheduledOn: "2026-07-22",
          }),
          fixture({
            id: "poc",
            competitionId: "eu_continental_cup__PHASE__Prelim__eu_t1_po_c",
            round: 1,
            scheduledOn: "2026-08-19",
          }),
          fixture({
            id: "pol",
            competitionId: "eu_continental_cup__PHASE__Prelim__eu_t1_po_l",
            round: 1,
            scheduledOn: "2026-08-19",
          }),
          fixture({
            id: "l1",
            competitionId: "eu_continental_cup",
            round: 1,
            scheduledOn: "2026-09-16",
          }),
        ],
      }),
      cup,
      t,
    );

    expect(slides.map((slide) => slide.label)).toEqual([
      "Fase prévia 2 · campeões",
      "Fase prévia 2 · liga",
      "Play-off · campeões",
      "Play-off · liga",
      "Fase de Liga",
      "Repescagem",
      "Oitavas de final",
      "Quartas de final",
      "Semifinais",
      "Final",
    ]);
    expect(slides.filter((slide) => slide.label === "Final")).toHaveLength(1);
  });

  it("keeps the European league phase as one table instead of repeating Fase de 36", () => {
    const clubs = Array.from({ length: 36 }, (_, index) => `c${index + 1}`);
    const cup = competition({
      id: "eu_continental_cup",
      name: "Copa Continental da Europa",
      kind: "knockout",
      format: "league_phase_knockout",
      participantIds: clubs,
      calendar: {
        type: "phased",
        startMonth: 7,
        endMonth: 5,
        phases: [
          {
            type: "preliminary_knockout",
            name: "eu_t1_qr2_c",
            order: 0,
            format: "preliminary_knockout",
            teamsQualify: 1,
            pointsCarryOver: false,
            knockoutRounds: 1,
          },
          {
            type: "league_phase",
            name: "Fase de Liga",
            order: 1,
            format: "league_phase",
            teamsQualify: 24,
            pointsCarryOver: false,
            knockoutRounds: 8,
          },
          {
            type: "playoff",
            name: "Repescagem",
            order: 2,
            format: "playoff_range",
            teamsQualify: 8,
            pointsCarryOver: false,
            knockoutRounds: 1,
          },
          {
            type: "knockout",
            name: "Mata-mata",
            order: 3,
            format: "merge_knockout",
            teamsQualify: 1,
            pointsCarryOver: false,
            knockoutRounds: 4,
          },
        ],
      },
    });
    const leagueFixtures = Array.from({ length: 8 }, (_, roundIndex) =>
      Array.from({ length: 18 }, (_, tieIndex) =>
        fixture({
          id: `lp-${roundIndex + 1}-${tieIndex + 1}`,
          competitionId: "eu_continental_cup",
          round: roundIndex + 1,
          scheduledOn: `2026-09-${String(16 + roundIndex).padStart(2, "0")}`,
          homeId: clubs[tieIndex * 2]!,
          awayId: clubs[tieIndex * 2 + 1]!,
        }),
      ),
    ).flat();
    const slides = competitionPhaseSlides(
      season({
        competitions: [cup],
        standingsByCompetitionId: {
          eu_continental_cup: clubs.map((id) => standing(id, id)),
          "eu_continental_cup__PHASE__Fase de Liga": clubs.map((id) => standing(id, id)),
        },
        fixtures: [
          fixture({
            id: "qr2c",
            competitionId: "eu_continental_cup__PHASE__Prelim__eu_t1_qr2_c",
            round: 1,
            scheduledOn: "2026-07-22",
          }),
          ...leagueFixtures,
        ],
      }),
      cup,
      t,
    );

    expect(slides.map((slide) => slide.label)).toEqual([
      "Fase prévia 2 · campeões",
      "Fase de Liga",
      "Repescagem",
      "Oitavas de final",
      "Quartas de final",
      "Semifinais",
      "Final",
    ]);
    const leaguePhase = slides.find((slide) => slide.label === "Fase de Liga");
    expect(leaguePhase).toMatchObject({ kind: "table" });
    expect(leaguePhase?.fixtures).toHaveLength(leagueFixtures.length);
    expect(slides.filter((slide) => slide.label === "Fase de Liga")).toHaveLength(1);
    expect(slides.filter((slide) => slide.label.includes("Fase de 36"))).toHaveLength(0);
  });

  it("names Asian preliminary zones apart", () => {
    const cup = competition({
      id: "as_continental_cup",
      name: "Copa Continental da Ásia",
      kind: "custom",
      calendar: {
        type: "phased",
        startMonth: 8,
        endMonth: 5,
        phases: [
          {
            type: "league_phase",
            name: "Fase de Liga",
            order: 1,
            format: "regional_leagues",
            teamsQualify: 16,
            pointsCarryOver: false,
            knockoutRounds: 8,
          },
          {
            type: "knockout",
            name: "Mata-mata",
            order: 2,
            format: "knockout",
            teamsQualify: 1,
            pointsCarryOver: false,
            knockoutRounds: 4,
          },
        ],
      },
    });
    const trophy = competition({
      id: "as_continental_trophy",
      name: "Troféu Continental da Ásia",
      kind: "custom",
    });
    const cupSlides = competitionPhaseSlides(
      season({
        competitions: [cup],
        standingsByCompetitionId: {
          "as_continental_cup__PHASE__Fase de Liga__GROUP__1": [standing("c1", "Clube")],
          "as_continental_cup__PHASE__Fase de Liga__GROUP__2": [standing("c2", "Outro")],
        },
        fixtures: [
          fixture({
            id: "west",
            competitionId: "as_continental_cup__PHASE__Prelim__as_t1_po_zone__west",
            round: 1,
            scheduledOn: "2026-08-11",
          }),
          fixture({
            id: "east",
            competitionId: "as_continental_cup__PHASE__Prelim__as_t1_po_zone__east",
            round: 1,
            scheduledOn: "2026-08-11",
          }),
          fixture({
            id: "g1",
            competitionId: "as_continental_cup__PHASE__Fase de Liga__GROUP__1",
            round: 1,
            scheduledOn: "2026-09-16",
          }),
        ],
      }),
      cup,
      t,
    );
    const trophySlides = competitionPhaseSlides(
      season({
        competitions: [trophy],
        fixtures: [
          fixture({
            id: "twest",
            competitionId: "as_continental_trophy__PHASE__Prelim__as_t3_pre_zone__west",
            round: 1,
            scheduledOn: "2026-08-11",
          }),
          fixture({
            id: "teast",
            competitionId: "as_continental_trophy__PHASE__Prelim__as_t3_pre_zone__east",
            round: 1,
            scheduledOn: "2026-08-11",
          }),
        ],
      }),
      trophy,
      t,
    );

    expect(cupSlides.map((slide) => slide.label)).toEqual([
      "Play-off · leste",
      "Play-off · oeste",
      "Fase de Liga",
      "Oitavas de final",
      "Quartas de final",
      "Semifinais",
      "Final",
    ]);
    expect(trophySlides.map((slide) => slide.label)).toEqual([
      "Fase prévia · leste",
      "Fase prévia · oeste",
    ]);
  });

  it("opens on the latest phase that has already started", () => {
    const slides = competitionPhaseSlides(
      season({
        standingsByCompetitionId: {
          cup: [standing("c1", "Clube")],
          cup__PHASE__Grupos__GROUP__1: [standing("c1", "Clube")],
          "cup__PHASE__Mata-mata": [],
        },
        fixtures: [
          fixture({
            id: "g1",
            competitionId: "cup__PHASE__Grupos__GROUP__1",
            round: 1,
            scheduledOn: "2027-04-07",
            homeScore: 1,
            awayScore: 0,
          }),
          fixture({
            id: "k1",
            competitionId: "cup__PHASE__Mata-mata",
            round: 1,
            scheduledOn: "2027-08-01",
          }),
        ],
      }),
      competition({ id: "cup", name: "Copa", kind: "custom" }),
      t,
    );
    expect(currentPhaseIndex(slides, "2027-04-10")).toBe(0);
    expect(currentPhaseIndex(slides, "2027-08-02")).toBe(1);
  });

  it("keeps the planned group stage before the club world cup groups exist", () => {
    const cup = competition({
      id: "world_club_world_cup",
      name: "Mundial de Clubes",
      kind: "roundRobin",
      format: "league_cup_hybrid",
      calendar: {
        type: "phased",
        startMonth: 6,
        endMonth: 7,
        phases: [
          {
            type: "groups",
            name: "Fase de Grupos",
            order: 1,
            format: "groups",
            teamsQualify: 16,
            pointsCarryOver: false,
            knockoutRounds: 0,
            windowStart: "2027-06-14",
            windowEnd: "2027-06-26",
          },
          {
            type: "knockout",
            name: "Mata-mata",
            order: 2,
            format: "knockout",
            teamsQualify: 1,
            pointsCarryOver: false,
            knockoutRounds: 4,
            windowStart: "2027-06-27",
            windowEnd: "2027-07-13",
          },
        ],
      },
    });
    const slides = competitionPhaseSlides(
      season({
        competitions: [cup],
        standingsByCompetitionId: { world_club_world_cup: [] },
      }),
      cup,
      t,
    );
    expect(slides.map((slide) => slide.label)).toEqual([
      "Fase de Grupos",
      "Oitavas de final",
      "Quartas de final",
      "Semifinais",
      "Final",
    ]);
    expect(slides[0]).toMatchObject({ kind: "groups", groups: [] });
  });

  it("keeps a later phase that is not calendared yet", () => {
    const cup = competition({
      id: "sa_continental_cup",
      name: "Copa Continental",
      kind: "custom",
      calendar: {
        type: "phased",
        startMonth: 2,
        endMonth: 11,
        phases: [
          {
            type: "groups",
            name: "Fase de Grupos",
            order: 1,
            format: "groups",
            teamsQualify: 16,
            pointsCarryOver: false,
            windowStart: "2027-04-07",
            windowEnd: "2027-05-28",
          },
          {
            type: "knockout",
            name: "Mata-mata",
            order: 2,
            format: "knockout",
            teamsQualify: 1,
            pointsCarryOver: false,
            windowStart: "2027-07-15",
            windowEnd: "2027-11-30",
            definedAfter: "2027-05-28",
          },
        ],
      },
    });
    const view = season({
      competitions: [cup],
      standingsByCompetitionId: {
        "sa_continental_cup__PHASE__Fase de Grupos__GROUP__1": [standing("c1", "Clube")],
      },
      fixtures: [
        fixture({
          id: "g1",
          competitionId: "sa_continental_cup__PHASE__Fase de Grupos__GROUP__1",
          round: 1,
          scheduledOn: "2027-04-07",
        }),
      ],
    });
    const slides = competitionPhaseSlides(view, cup, t);
    expect(slides.map((slide) => slide.label)).toEqual(["Fase de Grupos", "Mata-mata"]);
    expect(phaseIsUnscheduled(slides[1]!, view)).toBe(true);
    expect(slides[1]).toMatchObject({
      kind: "knockout",
      windowStart: "2027-07-15",
      windowEnd: "2027-11-30",
      definedAfter: "2027-05-28",
    });
    expect(
      phaseDefinitionMessage(
        slides[1]!,
        (key, params) => {
          if (key === "desktop.league.phaseNotCalendared") {
            return "Esta fase ainda não está calendarizada.";
          }
          if (key === "desktop.league.phaseDefinedAfterPeriod") {
            return `Será definida após ${params?.date}, no período de ${params?.start} a ${params?.end}.`;
          }
          return key;
        },
        (iso) => iso,
      ),
    ).toBe(
      "Esta fase ainda não está calendarizada. Será definida após 2027-05-28, no período de 2027-07-15 a 2027-11-30.",
    );
  });

  it("lists every national cup round, including rounds not drawn yet", () => {
    const cup = competition({
      id: "bra_copa",
      name: "Copa Nacional · Brasil",
      kind: "knockout",
      participantIds: ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"],
      calendar: {
        type: "phased",
        startMonth: 1,
        endMonth: 11,
        phases: [
          {
            type: "knockout",
            name: "Mata-mata",
            order: 1,
            format: "knockout",
            teamsQualify: 1,
            pointsCarryOver: false,
            knockoutRounds: 3,
          },
        ],
      },
      rules: {
        format: "pure_knockout",
        legs: 2,
        clubCount: 8,
        pointsWin: 3,
        pointsDraw: 1,
        pointsLoss: 0,
        tiebreakers: [],
        startMonth: 1,
        endMonth: 11,
        startDate: "2027-02-01",
        endDate: "2027-11-30",
        preferredWeekday: 3,
        weekdaySpread: 2,
        maxMatchesPerWeek: 24,
        startOffsetDays: 7,
        endWeekLast: true,
        endOffsetDays: 0,
        roundMonths: [2, 4, 6],
        promotionSlots: 0,
        relegationSlots: 0,
      },
    });
    const view = season({
      seasonYear: 2027,
      competitions: [cup],
      standingsByCompetitionId: {
        bra_copa: [standing("c1", "Clube"), standing("c2", "Outro")],
      },
      fixtures: [
        fixture({
          id: "r1a",
          competitionId: "bra_copa",
          round: 1,
          scheduledOn: "2027-02-10",
          homeId: "c1",
          awayId: "c2",
        }),
        fixture({
          id: "r1b",
          competitionId: "bra_copa",
          round: 1,
          scheduledOn: "2027-02-11",
          homeId: "c3",
          awayId: "c4",
        }),
        fixture({
          id: "r1c",
          competitionId: "bra_copa",
          round: 1,
          scheduledOn: "2027-02-11",
          homeId: "c5",
          awayId: "c6",
        }),
        fixture({
          id: "r1d",
          competitionId: "bra_copa",
          round: 1,
          scheduledOn: "2027-02-11",
          homeId: "c7",
          awayId: "c8",
        }),
      ],
      drawDays: [
        {
          date: "2027-04-03",
          competitionId: "bra_copa",
          competitionName: "Copa Nacional · Brasil",
          round: 2,
          done: false,
          ties: [],
        },
      ],
    });
    const slides = competitionPhaseSlides(view, cup, t);
    expect(slides.map((slide) => slide.kind)).toEqual(["knockout", "knockout", "knockout"]);
    expect(slides.map((slide) => slide.label)).toEqual(["Quartas de final", "Semifinais", "Final"]);
    expect(phaseIsUnscheduled(slides[0]!, view)).toBe(false);
    expect(phaseIsUnscheduled(slides[1]!, view)).toBe(true);
    expect(slides[1]).toMatchObject({
      definedOn: "2027-04-03",
      definedAfter: "2027-02-11",
      windowStart: "2027-04-01",
      windowEnd: "2027-04-30",
    });
    expect(phaseIsUnscheduled(slides[2]!, view)).toBe(true);
  });

  it("lists every planned phase of a multi-stage league", () => {
    const league = competition({
      id: "bra_serie_c",
      name: "Divisão 3 · Brasil",
      kind: "roundRobin",
      calendar: {
        type: "phased",
        startMonth: 1,
        endMonth: 11,
        phases: [
          {
            type: "round_robin",
            name: "Fase Regular",
            order: 1,
            format: "round_robin",
            teamsQualify: 8,
            pointsCarryOver: false,
          },
          {
            type: "groups",
            name: "Quadrangular",
            order: 2,
            format: "groups",
            teamsQualify: 4,
            pointsCarryOver: false,
            definedAfter: "2027-08-20",
          },
          {
            type: "knockout",
            name: "Mata-mata",
            order: 3,
            format: "knockout",
            teamsQualify: 1,
            pointsCarryOver: false,
            knockoutRounds: 2,
            definedAfter: "2027-08-20",
          },
        ],
      },
    });
    const view = season({
      competitions: [league],
      standingsByCompetitionId: {
        bra_serie_c: [standing("c1", "Clube"), standing("c2", "Outro")],
      },
      fixtures: [
        fixture({
          id: "l1",
          competitionId: "bra_serie_c",
          round: 1,
          scheduledOn: "2027-04-10",
        }),
      ],
    });
    const slides = competitionPhaseSlides(view, league, t);
    expect(slides.map((slide) => slide.label)).toEqual([
      "Fase Regular",
      "Quadrangular",
      "Semifinais",
      "Final",
    ]);
    expect(slides.map((slide) => slide.kind)).toEqual(["table", "groups", "knockout", "knockout"]);
    expect(phaseIsUnscheduled(slides[1]!, view)).toBe(true);
    expect(phaseIsUnscheduled(slides[2]!, view)).toBe(true);
  });
});
