// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackCompetition, ValidationIssue } from "@stadion-engine/data";

/**
 * Pass 3: verifies that merged competitions (especially upper competitions
 * populated via `links`) satisfy structural team counts after resolution.
 */
export function validateMergedCompetitions(
  competitions: readonly DataPackCompetition[],
): ValidationIssue[] {
  const errors: ValidationIssue[] = [];

  for (const comp of competitions) {
    if (comp.teamIds.length < 2) {
      errors.push({
        path: `competitions.${comp.id}.teamIds`,
        code: "insufficient_teams",
        message: `Competition "${comp.id}" has ${comp.teamIds.length} team(s) after resolution (minimum 2 required)`,
      });
      continue;
    }

    for (const phase of comp.calendar?.phases ?? []) {
      if (phase.minTeams && comp.teamIds.length < phase.minTeams) {
        errors.push({
          path: `competitions.${comp.id}.calendar.phases.${phase.name}`,
          code: "insufficient_teams",
          message: `Phase "${phase.name}" of "${comp.id}" requires at least ${phase.minTeams} teams, resolved ${comp.teamIds.length}`,
        });
      }
      if (phase.groupStage) {
        const required = phase.groupStage.groupCount * phase.groupStage.teamsPerGroup;
        const laterSubset = phase.order > 1 && required <= comp.teamIds.length;
        if (comp.teamIds.length !== required && !laterSubset) {
          errors.push({
            path: `competitions.${comp.id}.calendar.phases.${phase.name}.groupStage`,
            code: "group_teams_mismatch",
            message: `Group stage of "${comp.id}" requires ${required} teams (${phase.groupStage.groupCount} groups × ${phase.groupStage.teamsPerGroup}), resolved ${comp.teamIds.length}`,
          });
        }
      }
      if (phase.knockoutRounds) {
        for (const round of phase.knockoutRounds) {
          if (round.teams > comp.teamIds.length) {
            errors.push({
              path: `competitions.${comp.id}.calendar.phases.${phase.name}.knockoutRounds.${round.round}`,
              code: "knockout_teams_exceed",
              message: `Knockout round "${round.round}" of "${comp.id}" requires ${round.teams} teams, resolved ${comp.teamIds.length}`,
            });
          }
        }
      }
    }
  }

  return errors;
}
