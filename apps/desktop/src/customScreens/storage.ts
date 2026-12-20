// SPDX-License-Identifier: AGPL-3.0-or-later
import { resolveLayoutsDir } from "../userData/paths";
import {
  ALL_COMPETITIONS_ID,
  ALL_CUPS_TARGET_ID,
  AUTO_TARGET_ID,
  CLUB_LEAGUE_TARGET_ID,
  MANAGED_CLUB_TARGET_ID,
  WIDGET_HEIGHT_MAX,
  WIDGET_HEIGHT_MIN,
  WIDGET_SPANS,
  type AnyWidgetInstance,
  type CustomScreenDef,
  type CustomScreensDocument,
  type ScreenTemplateId,
  type WidgetConfigMap,
  type WidgetSpan,
  type WidgetTypeId,
} from "./types";

export const CUSTOM_SCREENS_STORAGE_KEY = "stadion.customScreens.v1";
const LAYOUTS_FILE_NAME = "custom-screens.json";

const VALID_WIDGET_TYPES = new Set<string>([
  "league-standings",
  "fixtures-results",
  "calendar-strip",
  "club-summary",
  "club-finances",
  "squad-overview",
  "inbox-feed",
  "market-activity",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidSpan(value: unknown): value is WidgetSpan {
  return typeof value === "number" && (WIDGET_SPANS as readonly number[]).includes(value);
}

export function clampWidgetHeight(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.max(WIDGET_HEIGHT_MIN, Math.min(WIDGET_HEIGHT_MAX, Math.round(value)));
}

export function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function defaultWidgetSpan(type: WidgetTypeId): WidgetSpan {
  switch (type) {
    case "calendar-strip":
      return 12;
    case "club-summary":
    case "inbox-feed":
      return 4;
    case "league-standings":
    case "fixtures-results":
    case "club-finances":
    case "squad-overview":
    case "market-activity":
      return 6;
  }
}

export function defaultWidgetConfig<T extends WidgetTypeId>(type: T): WidgetConfigMap[T] {
  const defaults: WidgetConfigMap = {
    "league-standings": {
      competitionId: AUTO_TARGET_ID,
      compact: false,
      twoColumnGroups: true,
      groupFilter: AUTO_TARGET_ID,
    },
    "fixtures-results": {
      competitionId: ALL_COMPETITIONS_ID,
      mode: "upcoming",
      limit: 10,
      groupFilter: AUTO_TARGET_ID,
    },
    "calendar-strip": { competitionId: ALL_COMPETITIONS_ID, maxDays: 14, showCompetitions: true },
    "club-summary": { clubId: AUTO_TARGET_ID },
    "club-finances": { clubId: AUTO_TARGET_ID },
    "squad-overview": { clubId: AUTO_TARGET_ID, sortBy: "overall", limit: 12 },
    "inbox-feed": { limit: 6 },
    "market-activity": { limit: 8 },
  };
  return { ...defaults[type] };
}

export function createWidgetInstance<T extends WidgetTypeId>(
  type: T,
  overrides?: {
    title?: string;
    span?: WidgetSpan;
    height?: number;
    config?: Partial<WidgetConfigMap[T]>;
  },
): AnyWidgetInstance {
  const baseConfig = defaultWidgetConfig(type);
  const mergedConfig = { ...baseConfig, ...(overrides?.config ?? {}) } as WidgetConfigMap[T];
  const trimmedTitle = overrides?.title?.trim();
  const height = clampWidgetHeight(overrides?.height);
  return {
    id: generateId("w"),
    type,
    ...(trimmedTitle ? { title: trimmedTitle } : {}),
    span: overrides?.span ?? defaultWidgetSpan(type),
    ...(height !== undefined ? { height } : {}),
    config: mergedConfig,
  } as AnyWidgetInstance;
}

export function buildTemplateWidgets(template: ScreenTemplateId): AnyWidgetInstance[] {
  switch (template) {
    case "league-hub":
      return [
        createWidgetInstance("league-standings", { span: 8 }),
        createWidgetInstance("fixtures-results", {
          span: 4,
          config: { competitionId: AUTO_TARGET_ID, mode: "upcoming", limit: 10 },
        }),
      ];
    case "club-dashboard":
      return [
        createWidgetInstance("club-summary", {
          span: 6,
          config: { clubId: MANAGED_CLUB_TARGET_ID },
        }),
        createWidgetInstance("club-finances", {
          span: 6,
          config: { clubId: MANAGED_CLUB_TARGET_ID },
        }),
        createWidgetInstance("fixtures-results", {
          span: 6,
          config: { competitionId: ALL_COMPETITIONS_ID, mode: "club", limit: 10 },
        }),
        createWidgetInstance("squad-overview", {
          span: 6,
          config: { clubId: MANAGED_CLUB_TARGET_ID },
        }),
        createWidgetInstance("market-activity", { span: 6 }),
        createWidgetInstance("inbox-feed", { span: 6 }),
      ];
    case "blank":
    default:
      return [];
  }
}

export interface DefaultScreenNames {
  myClub: string;
  myLeague: string;
  cups: string;
}

export const DEFAULT_MY_CLUB_SCREEN_ID = "default-my-club";
export const DEFAULT_MY_LEAGUE_SCREEN_ID = "default-my-league";

/** Observer campaigns have no managed club, so the club and league dashboards stay hidden. */
export function customScreensForCampaign(
  screens: readonly CustomScreenDef[],
  managedClubId: string | null | undefined,
): CustomScreenDef[] {
  if (managedClubId) return [...screens];
  return screens.filter(
    (screen) =>
      screen.id !== DEFAULT_MY_CLUB_SCREEN_ID && screen.id !== DEFAULT_MY_LEAGUE_SCREEN_ID,
  );
}

/** Seeds initial custom screens shown on first launch when no layouts are stored yet. */
export function buildDefaultCustomScreens(names: DefaultScreenNames): CustomScreenDef[] {
  const now = new Date().toISOString();
  return [
    {
      id: DEFAULT_MY_CLUB_SCREEN_ID,
      name: names.myClub.trim() || "Meu Clube",
      widgets: buildTemplateWidgets("club-dashboard"),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEFAULT_MY_LEAGUE_SCREEN_ID,
      name: names.myLeague.trim() || "Minha Liga",
      widgets: [
        createWidgetInstance("league-standings", {
          span: 8,
          config: {
            competitionId: CLUB_LEAGUE_TARGET_ID,
            compact: false,
            twoColumnGroups: true,
          },
        }),
        createWidgetInstance("fixtures-results", {
          span: 4,
          config: {
            competitionId: CLUB_LEAGUE_TARGET_ID,
            mode: "upcoming",
            limit: 10,
          },
        }),
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "default-cups",
      name: names.cups.trim() || "Copas",
      widgets: [
        createWidgetInstance("fixtures-results", {
          span: 6,
          config: {
            competitionId: ALL_CUPS_TARGET_ID,
            mode: "upcoming",
            limit: 12,
          },
        }),
        createWidgetInstance("fixtures-results", {
          span: 6,
          config: {
            competitionId: ALL_CUPS_TARGET_ID,
            mode: "results",
            limit: 12,
          },
        }),
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createCustomScreen(
  name: string,
  template: ScreenTemplateId = "blank",
): CustomScreenDef {
  const now = new Date().toISOString();
  return {
    id: generateId("screen"),
    name: name.trim() || "Custom Screen",
    widgets: buildTemplateWidgets(template),
    createdAt: now,
    updatedAt: now,
  };
}

function sanitizeWidget(raw: unknown): AnyWidgetInstance | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;
  if (typeof raw.type !== "string" || !VALID_WIDGET_TYPES.has(raw.type)) return null;

  const type = raw.type as WidgetTypeId;
  const span: WidgetSpan = isValidSpan(raw.span) ? raw.span : defaultWidgetSpan(type);
  const height = clampWidgetHeight(raw.height);
  const title = typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : undefined;
  const rawConfig = isRecord(raw.config) ? raw.config : {};
  const defaults = defaultWidgetConfig(type);
  const config = { ...defaults, ...rawConfig };

  return {
    id: raw.id,
    type,
    ...(title ? { title } : {}),
    span,
    ...(height !== undefined ? { height } : {}),
    config,
  } as AnyWidgetInstance;
}

function sanitizeScreen(raw: unknown): CustomScreenDef | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;
  if (typeof raw.name !== "string" || !raw.name.trim()) return null;

  const now = new Date().toISOString();
  const widgets = Array.isArray(raw.widgets)
    ? raw.widgets.map(sanitizeWidget).filter((w): w is AnyWidgetInstance => w !== null)
    : [];

  return {
    id: raw.id,
    name: raw.name.trim(),
    widgets,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : now,
  };
}

export function parseCustomScreensDocument(raw: unknown): CustomScreenDef[] {
  if (!isRecord(raw)) return [];
  if (!Array.isArray(raw.screens)) return [];
  const seen = new Set<string>();
  const result: CustomScreenDef[] = [];
  for (const item of raw.screens) {
    const screen = sanitizeScreen(item);
    if (!screen || seen.has(screen.id)) continue;
    seen.add(screen.id);
    result.push(screen);
  }
  return result;
}

export function serializeCustomScreensDocument(screens: readonly CustomScreenDef[]): string {
  const doc: CustomScreensDocument = {
    version: 1,
    screens: [...screens],
  };
  return JSON.stringify(doc, null, 2);
}

/** Returns true if custom screens were already persisted (even if empty). */
export function hasStoredCustomScreensInLocalStorage(): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    return window.localStorage.getItem(CUSTOM_SCREENS_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/** Synchronous load from localStorage (safe in SSR/tests). */
export function loadCustomScreensFromLocalStorage(): CustomScreenDef[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CUSTOM_SCREENS_STORAGE_KEY);
    if (!raw) return [];
    return parseCustomScreensDocument(JSON.parse(raw));
  } catch {
    return [];
  }
}

/** Synchronous save to localStorage. */
export function saveCustomScreensToLocalStorage(screens: readonly CustomScreenDef[]): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(
      CUSTOM_SCREENS_STORAGE_KEY,
      serializeCustomScreensDocument(screens),
    );
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Best-effort load from `Stadion Engine/Layouts/custom-screens.json` in Tauri. */
export async function loadCustomScreensFromDisk(): Promise<CustomScreenDef[] | null> {
  if (!isTauriRuntime()) return null;
  try {
    const [{ join }, { exists, readTextFile }] = await Promise.all([
      import("@tauri-apps/api/path"),
      import("@tauri-apps/plugin-fs"),
    ]);
    const dir = await resolveLayoutsDir();
    const file = await join(dir, LAYOUTS_FILE_NAME);
    if (!(await exists(file))) return null;
    const text = await readTextFile(file);
    return parseCustomScreensDocument(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Best-effort mirror to `Stadion Engine/Layouts/custom-screens.json` in Tauri. */
export async function saveCustomScreensToDisk(screens: readonly CustomScreenDef[]): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const [{ join }, { mkdir, writeTextFile }] = await Promise.all([
      import("@tauri-apps/api/path"),
      import("@tauri-apps/plugin-fs"),
    ]);
    const dir = await resolveLayoutsDir();
    await mkdir(dir, { recursive: true });
    const file = await join(dir, LAYOUTS_FILE_NAME);
    await writeTextFile(file, serializeCustomScreensDocument(screens));
  } catch {
    // Disk sync is best-effort; localStorage already holds the latest state.
  }
}

/** Reorder helper: moves item at `fromIndex` to `toIndex`. */
export function reorderItems<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved !== undefined) {
    next.splice(toIndex, 0, moved);
  }
  return next;
}
