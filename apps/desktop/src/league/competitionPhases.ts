// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  countKnockoutTies,
  cupPhaseId,
  cupPhaseMessageKey,
  cupPhaseTeamsRemaining,
} from "../fixtures/cupPhaseLabel";
import type { CompetitionView, FixtureView, SeasonView, StandingView } from "../worker/messages";

export type CompetitionPhaseKind = "table" | "groups" | "knockout";

export interface CompetitionPhaseGroup {
  id: string;
  number: string;
  label?: string;
}

export interface CompetitionPhaseSlide {
  key: string;
  label: string;
  kind: CompetitionPhaseKind;
  startDate: string;
  tableId?: string;
  groups?: CompetitionPhaseGroup[];
  fixtures: FixtureView[];
  windowStart?: string;
  windowEnd?: string;
  definedOn?: string;
  definedAfter?: string;
}

interface PhaseBucket {
  key: string;
  name: string;
  prelim: boolean;
  startDate: string;
  order: number;
  tableIds: string[];
  groups: Map<string, string>;
  fixtures: FixtureView[];
  windowStart?: string;
  windowEnd?: string;
  definedOn?: string;
  definedAfter?: string;
}

const GENERIC_KNOCKOUT = /^(mata-mata|knockout|knockout stage|eliminatórias|eliminatorias)$/i;

export function belongsToCompetition(id: string, competitionId: string): boolean {
  return id === competitionId || id.startsWith(`${competitionId}__PHASE__`);
}

export function phaseNameFromId(competitionId: string): string | null {
  const idx = competitionId.indexOf("__PHASE__");
  if (idx === -1) return null;
  const rest = competitionId.slice(idx + "__PHASE__".length);
  const groupIdx = rest.indexOf("__GROUP__");
  const name = groupIdx === -1 ? rest : rest.slice(0, groupIdx);
  return name.length > 0 ? name : null;
}

export function groupNumberFromId(competitionId: string): string | null {
  const idx = competitionId.indexOf("__GROUP__");
  if (idx === -1) return null;
  const raw = competitionId.slice(idx + "__GROUP__".length);
  return raw.length > 0 ? raw : null;
}

function isPrelimHold(phaseName: string): boolean {
  return phaseName.startsWith("PrelimHold");
}

export function isPrelimPhase(phaseName: string): boolean {
  return phaseName === "Prelim" || phaseName.startsWith("Prelim__");
}

function isPlannedPrelimPhase(phase: { name: string; format: string }): boolean {
  return (
    phase.format === "preliminary_knockout" ||
    phase.format === "centralized_groups" ||
    /^[a-z]{2}_t\d_/.test(phase.name)
  );
}

export function openingCompetitionPhase<T extends { name: string; format: string; order: number }>(
  planned: readonly T[],
): T | undefined {
  return [...planned]
    .sort((left, right) => left.order - right.order)
    .find((phase) => !isPlannedPrelimPhase(phase));
}

function prelimRoundId(phaseName: string): string {
  return phaseName.startsWith("Prelim__") ? phaseName.slice("Prelim__".length) : phaseName;
}

function earliestDate(fixtures: readonly FixtureView[]): string {
  return (
    fixtures
      .map((fixture) => fixture.scheduledOn ?? "")
      .filter(Boolean)
      .sort()[0] ?? ""
  );
}

function hasTableRows(rows: StandingView[] | undefined): boolean {
  return Boolean(rows && rows.length > 0);
}

function collectIds(season: SeasonView, competitionId: string): string[] {
  const ids = new Set<string>();
  for (const id of Object.keys(season.standingsByCompetitionId)) {
    if (belongsToCompetition(id, competitionId)) ids.add(id);
  }
  for (const fixture of season.fixtures) {
    if (belongsToCompetition(fixture.competitionId, competitionId)) ids.add(fixture.competitionId);
  }
  ids.add(competitionId);
  return [...ids];
}

function bucketKey(competitionId: string, childId: string): string {
  if (childId === competitionId) return competitionId;
  const phaseName = phaseNameFromId(childId);
  if (!phaseName) return childId;
  return `${competitionId}__PHASE__${phaseName}`;
}

function ensureBucket(
  buckets: Map<string, PhaseBucket>,
  key: string,
  name: string,
  prelim: boolean,
): PhaseBucket {
  const existing = buckets.get(key);
  if (existing) return existing;
  const created: PhaseBucket = {
    key,
    name,
    prelim,
    startDate: "",
    order: prelim ? -1 : Number.MAX_SAFE_INTEGER,
    tableIds: [],
    groups: new Map(),
    fixtures: [],
  };
  buckets.set(key, created);
  return created;
}

function groupLabel(
  competition: CompetitionView,
  phaseName: string,
  groupNumber: string,
): string | undefined {
  const phases = competition.calendar?.phases;
  if (!phases || phases.length === 0) return undefined;
  const phase =
    phases.find((item) => item.name === phaseName) ??
    phases.find((item) => item.groupStage?.groupNames);
  const idx = Number(groupNumber) - 1;
  if (!Number.isInteger(idx) || idx < 0) return undefined;
  return phase?.groupStage?.groupNames?.[idx];
}

function prelimPathKey(roundId: string): string | null {
  const lower = roundId.toLowerCase();
  if (/(?:^|_)c$/.test(lower)) return "desktop.league.prelimPathChampions";
  if (/(?:^|_)l$/.test(lower)) return "desktop.league.prelimPathLeague";
  if (/(?:^|_)m$/.test(lower)) return "desktop.league.prelimPathMain";
  if (/(?:^|_)west$/.test(lower)) return "desktop.league.prelimPathWest";
  if (/(?:^|_)east$/.test(lower)) return "desktop.league.prelimPathEast";
  return null;
}

export function prelimPhaseLabel(
  roundId: string,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const lower = roundId.toLowerCase();
  let label: string;
  if (lower.includes("pre_po") || lower.includes("pre-po")) {
    label = t("desktop.league.prelimPlayoff");
  } else if (/(^|_)po(_|$)/.test(lower)) {
    label = t("desktop.league.playoff");
  } else {
    const qualifying = lower.match(/qr(\d)/) ?? lower.match(/prelim[_-]?(\d)/);
    label = qualifying?.[1]
      ? t("desktop.league.qualifyingRound", { round: qualifying[1] })
      : t("desktop.league.prelim");
  }
  const pathKey = prelimPathKey(roundId);
  if (!pathKey) return label;
  return t("desktop.league.prelimWithPath", { phase: label, path: t(pathKey) });
}

function knockoutRoundLabel(
  phaseName: string,
  fixtures: readonly FixtureView[],
  roundCount: number,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const teams = cupPhaseTeamsRemaining(countKnockoutTies(fixtures));
  const phase = cupPhaseId(teams);
  const cupLabel =
    phase === "roundOf" ? t(cupPhaseMessageKey(phase), { teams }) : t(cupPhaseMessageKey(phase));
  if (!phaseName || GENERIC_KNOCKOUT.test(phaseName) || isPrelimPhase(phaseName)) {
    return cupLabel;
  }
  if (roundCount <= 1) return phaseName;
  return `${phaseName} · ${cupLabel}`;
}

const GROUP_FORMATS = new Set(["groups", "split_groups", "all_groups", "regional_leagues"]);

const KNOCKOUT_FORMATS = new Set([
  "knockout",
  "single_match",
  "playoff_range",
  "merge_knockout",
  "preliminary_knockout",
  "seeded_knockout",
]);

function plannedPhaseKind(format: string): CompetitionPhaseKind {
  if (GROUP_FORMATS.has(format)) return "groups";
  if (KNOCKOUT_FORMATS.has(format)) return "knockout";
  return "table";
}

export function isKnockoutPhaseFormat(format: string): boolean {
  return KNOCKOUT_FORMATS.has(format);
}

function applyPhasePlan(
  bucket: PhaseBucket,
  phase: NonNullable<CompetitionView["calendar"]>["phases"][number],
): void {
  bucket.order = phase.order;
  if (phase.windowStart) bucket.windowStart = phase.windowStart;
  if (phase.windowEnd) bucket.windowEnd = phase.windowEnd;
  if (phase.definedOn) bucket.definedOn = phase.definedOn;
  if (phase.definedAfter) bucket.definedAfter = phase.definedAfter;
  if (!bucket.startDate && phase.windowStart) bucket.startDate = phase.windowStart;
}

function slideSchedule(
  bucket: PhaseBucket,
): Pick<CompetitionPhaseSlide, "windowStart" | "windowEnd" | "definedOn" | "definedAfter"> {
  return {
    ...(bucket.windowStart ? { windowStart: bucket.windowStart } : {}),
    ...(bucket.windowEnd ? { windowEnd: bucket.windowEnd } : {}),
    ...(bucket.definedOn ? { definedOn: bucket.definedOn } : {}),
    ...(bucket.definedAfter ? { definedAfter: bucket.definedAfter } : {}),
  };
}

export function phaseIsUnscheduled(slide: CompetitionPhaseSlide, season: SeasonView): boolean {
  if (slide.fixtures.length > 0) return false;
  if (slide.kind === "groups") {
    return !(slide.groups ?? []).some(
      (entry) => (season.standingsByCompetitionId[entry.id] ?? []).length > 0,
    );
  }
  if (slide.kind === "table") {
    return (season.standingsByCompetitionId[slide.tableId ?? ""] ?? []).length === 0;
  }
  return true;
}

export function phaseDefinitionMessage(
  slide: CompetitionPhaseSlide,
  t: (key: string, params?: Record<string, string | number>) => string,
  formatDate: (iso: string) => string,
): string {
  const lines = [t("desktop.league.phaseNotCalendared")];
  const start = slide.windowStart ? formatDate(slide.windowStart) : "";
  const end = slide.windowEnd ? formatDate(slide.windowEnd) : "";
  const period = start && end && start !== end ? { start, end } : null;
  if (slide.definedOn) {
    lines.push(t("desktop.league.phaseDefinedOn", { date: formatDate(slide.definedOn) }));
  } else if (slide.definedAfter && period) {
    lines.push(
      t("desktop.league.phaseDefinedAfterPeriod", {
        date: formatDate(slide.definedAfter),
        start: period.start,
        end: period.end,
      }),
    );
  } else if (slide.definedAfter) {
    lines.push(t("desktop.league.phaseDefinedAfter", { date: formatDate(slide.definedAfter) }));
  } else if (period) {
    lines.push(t("desktop.league.phaseDefinedPeriod", period));
  } else if (start) {
    lines.push(t("desktop.league.phaseDefinedOn", { date: start }));
  }
  return lines.join(" ");
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function latestDate(fixtures: readonly FixtureView[]): string {
  return (
    fixtures
      .map((fixture) => fixture.scheduledOn ?? "")
      .filter(Boolean)
      .sort()
      .at(-1) ?? ""
  );
}

function knockoutRoundCount(
  competition: CompetitionView,
  bucket: PhaseBucket,
  planned: NonNullable<CompetitionView["calendar"]>["phases"],
): number {
  if (bucket.prelim) {
    return bucket.fixtures.reduce((max, fixture) => Math.max(max, fixture.round), 0);
  }
  const fromFixtures = bucket.fixtures.reduce((max, fixture) => Math.max(max, fixture.round), 0);
  const phase =
    planned.find((item) => item.name === bucket.name) ??
    (bucket.key === competition.id
      ? planned.find((item) => KNOCKOUT_FORMATS.has(item.format))
      : undefined);
  const fromPhase = phase?.knockoutRounds ?? 0;
  const fromMonths =
    bucket.key === competition.id || planned.length <= 1
      ? (competition.rules?.roundMonths?.length ?? 0)
      : 0;
  const field = competition.participantIds.length;
  let fromField = 0;
  if (field >= 2 && (bucket.key === competition.id || planned.length <= 1)) {
    let size = 1;
    while (size < field) size *= 2;
    fromField = Math.log2(size);
  }
  return Math.max(
    fromFixtures,
    fromPhase,
    fromMonths,
    fromField,
    bucket.fixtures.length > 0 ? 1 : 0,
  );
}

function roundMonthWindow(
  season: SeasonView,
  competition: CompetitionView,
  round: number,
): { start: string; end: string } | null {
  const month = competition.rules?.roundMonths?.[round - 1];
  if (!month || month < 1 || month > 12) return null;
  const startMonth = competition.rules?.startMonth ?? competition.calendar?.startMonth ?? 1;
  const endMonth = competition.rules?.endMonth ?? competition.calendar?.endMonth ?? 12;
  const year =
    endMonth < startMonth && month < startMonth ? season.seasonYear + 1 : season.seasonYear;
  return {
    start: `${year}-${pad2(month)}-01`,
    end: `${year}-${pad2(month)}-${pad2(daysInMonth(year, month))}`,
  };
}

function pendingDrawDate(
  season: SeasonView,
  competitionId: string,
  bucketKey: string,
  round: number,
): string | undefined {
  return (season.drawDays ?? []).find(
    (draw) =>
      !draw.done &&
      draw.round === round &&
      (draw.competitionId === competitionId ||
        draw.competitionId === bucketKey ||
        draw.competitionId.startsWith(`${bucketKey}__`)),
  )?.date;
}

function scheduleForKnockoutRound(
  season: SeasonView,
  competition: CompetitionView,
  bucket: PhaseBucket,
  round: number,
  previousFixtures: readonly FixtureView[],
): Pick<CompetitionPhaseSlide, "windowStart" | "windowEnd" | "definedOn" | "definedAfter"> {
  const month = roundMonthWindow(season, competition, round);
  const definedOn = pendingDrawDate(season, competition.id, bucket.key, round) ?? bucket.definedOn;
  const definedAfter = latestDate(previousFixtures) || bucket.definedAfter;
  return {
    ...(month ? { windowStart: month.start, windowEnd: month.end } : slideSchedule(bucket)),
    ...(definedOn ? { definedOn } : {}),
    ...(definedAfter ? { definedAfter } : {}),
  };
}

function missingKnockoutSlides(
  season: SeasonView,
  competition: CompetitionView,
  bucket: PhaseBucket,
  existing: CompetitionPhaseSlide[],
  planned: NonNullable<CompetitionView["calendar"]>["phases"],
  t: (key: string, params?: Record<string, string | number>) => string,
): CompetitionPhaseSlide[] {
  if (bucket.prelim) return existing;
  const total = knockoutRoundCount(competition, bucket, planned);
  // A single-round phase such as Repescagem already has its own name.
  // Expanding it as a 2-club cup would label it "Final" before the real knockout.
  if (total <= 1) return existing;

  const byRound = new Map<number, CompetitionPhaseSlide>();
  for (const slide of existing) {
    const round = slide.fixtures[0]?.round;
    if (round) byRound.set(round, slide);
  }

  const slides: CompetitionPhaseSlide[] = [];
  for (let round = 1; round <= total; round += 1) {
    const current = byRound.get(round);
    if (current) {
      slides.push(current);
      continue;
    }
    const previous = bucket.fixtures.filter((fixture) => fixture.round === round - 1);
    const teams = 2 ** (total - round + 1);
    const phase = cupPhaseId(teams);
    const cupLabel =
      phase === "roundOf" ? t(cupPhaseMessageKey(phase), { teams }) : t(cupPhaseMessageKey(phase));
    slides.push({
      key: `${bucket.key}:R${round}`,
      label: cupLabel,
      kind: "knockout",
      startDate: "",
      fixtures: [],
      ...scheduleForKnockoutRound(season, competition, bucket, round, previous),
    });
  }
  return slides.length > 0 ? slides : existing;
}

function knockoutSlides(
  bucket: PhaseBucket,
  labelForPhase: string,
  t: (key: string, params?: Record<string, string | number>) => string,
  phaseName = bucket.name,
): CompetitionPhaseSlide[] {
  if (bucket.fixtures.length === 0) {
    return [
      {
        key: bucket.key,
        label: labelForPhase,
        kind: "knockout",
        startDate: bucket.startDate,
        fixtures: [],
        ...slideSchedule(bucket),
      },
    ];
  }

  const byRound = new Map<number, FixtureView[]>();
  for (const fixture of bucket.fixtures) {
    const list = byRound.get(fixture.round) ?? [];
    list.push(fixture);
    byRound.set(fixture.round, list);
  }
  const rounds = [...byRound.entries()].sort((left, right) => {
    const dateDiff = earliestDate(left[1]).localeCompare(earliestDate(right[1]));
    return dateDiff || left[0] - right[0];
  });

  return rounds.map(([round, fixtures]) => {
    const cupLabel = knockoutRoundLabel("", fixtures, rounds.length, t);
    const label = bucket.prelim
      ? rounds.length <= 1
        ? labelForPhase
        : `${labelForPhase} · ${cupLabel}`
      : knockoutRoundLabel(phaseName, fixtures, rounds.length, t);
    return {
      key: `${bucket.key}:R${round}`,
      label,
      kind: "knockout" as const,
      startDate: earliestDate(fixtures),
      ...slideSchedule(bucket),
      fixtures: [...fixtures].sort(
        (left, right) =>
          (left.scheduledOn ?? "").localeCompare(right.scheduledOn ?? "") ||
          left.id.localeCompare(right.id),
      ),
    };
  });
}

export function competitionPhaseSlides(
  season: SeasonView,
  competition: CompetitionView,
  t: (key: string, params?: Record<string, string | number>) => string,
): CompetitionPhaseSlide[] {
  const buckets = new Map<string, PhaseBucket>();
  const ids = collectIds(season, competition.id);

  for (const id of ids) {
    const phaseName = id === competition.id ? null : phaseNameFromId(id);
    if (phaseName && isPrelimHold(phaseName)) continue;
    const key = bucketKey(competition.id, id);
    const prelim = Boolean(phaseName && isPrelimPhase(phaseName));
    const name =
      id === competition.id
        ? competition.name
        : prelim
          ? prelimRoundId(phaseName ?? "")
          : (phaseName ?? competition.name);
    const bucket = ensureBucket(buckets, key, name, prelim);
    const groupNumber = groupNumberFromId(id);
    if (groupNumber) {
      bucket.groups.set(groupNumber, id);
    } else if (!bucket.tableIds.includes(id)) {
      bucket.tableIds.push(id);
    }
  }

  for (const fixture of season.fixtures) {
    if (!belongsToCompetition(fixture.competitionId, competition.id)) continue;
    const phaseName = phaseNameFromId(fixture.competitionId);
    if (phaseName && isPrelimHold(phaseName)) continue;
    const key = bucketKey(competition.id, fixture.competitionId);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.fixtures.push(fixture);
  }

  for (const bucket of buckets.values()) {
    bucket.startDate = earliestDate(bucket.fixtures);
  }

  const planned = [...(competition.calendar?.phases ?? [])].sort(
    (left, right) => left.order - right.order,
  );
  const opening = openingCompetitionPhase(planned);
  // League-phase fixtures stay on the parent, while the table can also exist as
  // `__PHASE__Fase de Liga`. Keep one opening slide instead of a leftover parent.
  if (opening && plannedPhaseKind(opening.format) === "table") {
    const parent = buckets.get(competition.id);
    const child = buckets.get(`${competition.id}__PHASE__${opening.name}`);
    if (parent && child && parent.fixtures.length > 0) {
      child.fixtures.push(...parent.fixtures);
      parent.fixtures = [];
      for (const tableId of parent.tableIds) {
        if (!child.tableIds.includes(tableId)) child.tableIds.push(tableId);
      }
      if (!child.startDate) child.startDate = parent.startDate;
    }
  }
  for (const phase of planned) {
    const prelim = isPlannedPrelimPhase(phase);
    const childKey = prelim
      ? `${competition.id}__PHASE__Prelim__${phase.name}`
      : `${competition.id}__PHASE__${phase.name}`;
    const named = [...buckets.values()].find(
      (bucket) => bucket.key === childKey || bucket.name === phase.name,
    );
    if (named) {
      applyPhasePlan(named, phase);
      continue;
    }
    if (opening && phase === opening) {
      const parent = buckets.get(competition.id);
      const parentHasChildren = [...buckets.keys()].some((key) => key !== competition.id);
      // Group cups keep the opening phase on child tables. Attaching it to the
      // parent hides "Fase de Grupos" once a later knockout phase is planned.
      if (
        parent &&
        plannedPhaseKind(phase.format) !== "groups" &&
        (!parentHasChildren || parent.fixtures.length > 0)
      ) {
        applyPhasePlan(parent, phase);
        continue;
      }
    }
    const bucket = ensureBucket(buckets, childKey, phase.name, prelim);
    applyPhasePlan(bucket, phase);
    if (plannedPhaseKind(phase.format) === "table" && !bucket.tableIds.includes(childKey)) {
      bucket.tableIds.push(childKey);
    }
  }

  const hasChildPhases = [...buckets.keys()].some((key) => key !== competition.id);
  const hasPlannedPhases = planned.length > 0;
  const hasGroupPhases = [...buckets.values()].some((bucket) => bucket.groups.size > 0);
  const ordered = [...buckets.values()]
    .filter((bucket) => {
      if ((!hasChildPhases && !hasPlannedPhases) || bucket.key !== competition.id) return true;
      // Parent rows on a group cup are the full field, not a phase of their own.
      if (bucket.fixtures.length > 0) return true;
      return (
        !hasPlannedPhases &&
        !hasGroupPhases &&
        hasTableRows(season.standingsByCompetitionId[competition.id])
      );
    })
    .sort((left, right) => {
      if (left.prelim !== right.prelim) return left.prelim ? -1 : 1;
      if (left.order !== right.order) return left.order - right.order;
      if (left.startDate && right.startDate && left.startDate !== right.startDate) {
        return left.startDate.localeCompare(right.startDate);
      }
      if (left.startDate !== right.startDate) return left.startDate ? -1 : 1;
      return left.key.localeCompare(right.key);
    });

  const slides: CompetitionPhaseSlide[] = [];
  for (const bucket of ordered) {
    const groups = [...bucket.groups.entries()]
      .sort(([left], [right]) => Number(left) - Number(right))
      .map(([number, id]) => {
        const label = groupLabel(competition, bucket.name, number);
        return label ? { id, number, label } : { id, number };
      });
    const tableId =
      bucket.tableIds.find((id) => hasTableRows(season.standingsByCompetitionId[id])) ??
      bucket.tableIds[0];
    const tableRows = tableId ? season.standingsByCompetitionId[tableId] : undefined;
    const label = bucket.prelim
      ? prelimPhaseLabel(bucket.name, t)
      : bucket.key === competition.id
        ? (openingCompetitionPhase(planned)?.name ?? competition.name)
        : bucket.name;

    if (groups.length > 0) {
      slides.push({
        key: bucket.key,
        label,
        kind: "groups",
        startDate: bucket.startDate,
        groups,
        fixtures: bucket.fixtures,
        ...slideSchedule(bucket),
      });
      continue;
    }

    const plannedKind =
      planned.find((phase) => phase.name === bucket.name) ??
      (bucket.key === competition.id ? openingCompetitionPhase(planned) : undefined);
    const plannedKindType = plannedKind ? plannedPhaseKind(plannedKind.format) : undefined;
    // Parent cups such as league_phase_knockout are kind "knockout", but the
    // opening league phase is still a table. Splitting it by round labels every
    // matchday "Fase de 36".
    const knockoutCup =
      plannedKindType === "knockout" ||
      (plannedKindType === undefined && competition.kind === "knockout");
    if (
      !knockoutCup &&
      (hasTableRows(tableRows) || (plannedKind && plannedPhaseKind(plannedKind.format) === "table"))
    ) {
      slides.push({
        key: bucket.key,
        label,
        kind: "table",
        startDate: bucket.startDate,
        tableId,
        fixtures: bucket.fixtures,
        ...slideSchedule(bucket),
      });
      continue;
    }

    if (plannedKind && plannedPhaseKind(plannedKind.format) === "groups") {
      slides.push({
        key: bucket.key,
        label,
        kind: "groups",
        startDate: bucket.startDate,
        groups: [],
        fixtures: bucket.fixtures,
        ...slideSchedule(bucket),
      });
      continue;
    }

    slides.push(
      ...missingKnockoutSlides(
        season,
        competition,
        bucket,
        knockoutSlides(bucket, label, t, bucket.key === competition.id ? "" : bucket.name),
        planned,
        t,
      ),
    );
  }

  if (slides.length === 0) {
    slides.push({
      key: competition.id,
      label: competition.name,
      kind: competition.kind === "knockout" ? "knockout" : "table",
      startDate: "",
      tableId: competition.id,
      fixtures: [],
    });
  }

  return slides;
}

export function currentPhaseIndex(
  slides: readonly CompetitionPhaseSlide[],
  currentDate: string,
): number {
  if (slides.length === 0) return 0;
  let chosen = 0;
  slides.forEach((slide, index) => {
    const started =
      (slide.startDate !== "" && slide.startDate <= currentDate) ||
      slide.fixtures.some((fixture) => fixture.homeScore !== null);
    if (started) chosen = index;
  });
  return chosen;
}
