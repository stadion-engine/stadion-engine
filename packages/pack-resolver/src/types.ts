// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackCountry,
  DataPackRegion,
  DataPackSlotLink,
  DataPackTerritory,
  DataPackType,
  ValidationIssue,
} from "@stadion-engine/data";

/** Resolved qualification or bridge binding between an upper competition and a lower scope. */
export interface LinkBinding {
  parentPackId: string;
  competitionId: string;
  phaseName?: string;
  targetType?: Exclude<DataPackType, "atlas">;
  targetScope: string;
  slots: number;
  mode: "qualification" | "promotion_bridge";
  source: DataPackSlotLink["source"];
  resolution: "child_exports" | "child_seed" | "auto_generated" | "fallback";
  resolvedTeamIds: string[];
}

/** Deterministic record of a procedurally generated missing scope (always fictional). */
export interface GeneratedScopeRecord {
  scopeType: Exclude<DataPackType, "atlas">;
  scopeCode: string;
  parentScopeCode?: string;
  seed: number;
  requestedSlots: number;
  detailLevel: "basic";
}

/** Options passed to an injectable scope pack generator during Pass 1.5. */
export interface ScopePackGeneratorOptions {
  scopeType: Exclude<DataPackType, "atlas">;
  scopeCode: string;
  parentScopeCode?: string;
  territoryName?: string;
  seed: number;
  requestedSlots: number;
  seasonYear?: number;
  detailLevel: "basic";
}

/** Injectable sport-specific scope pack generator for Pass 1.5 auto-generation. */
export type ScopePackGenerator = (opts: ScopePackGeneratorOptions) => DataPack;

/** Progress notification emitted while Pass 1.5 synthesizes missing scopes. */
export interface ResolveProgressEvent {
  phase: "generating_scope";
  scopeType: Exclude<DataPackType, "atlas">;
  scopeCode: string;
  current: number;
  total: number;
}

/** Options controlling modular pack resolution. */
export interface ResolvePacksOptions {
  autoGenerateMissing?: boolean;
  saveSeed?: number | string;
  seasonYear?: number;
  scopeGenerator?: ScopePackGenerator;
  onProgress?: (event: ResolveProgressEvent) => void;
}

/** Unified world output produced by `@stadion-engine/pack-resolver`. */
export interface ResolvedPacksResult {
  ok: boolean;
  mergedPack?: DataPack;
  territories: DataPackTerritory[];
  countries: DataPackCountry[];
  regions: DataPackRegion[];
  linkBindings: LinkBinding[];
  generatedScopes: GeneratedScopeRecord[];
  usedFallbacks: string[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  infos: ValidationIssue[];
}
