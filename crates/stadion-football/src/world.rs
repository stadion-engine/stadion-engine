//! In-memory football world: dense vecs, playable nation set, fixtures, tables.

use crate::tactics::FootballTactics;
use serde::{Deserialize, Serialize};
use stadion_core::{AthleteId, ClubId, CompetitionId, FixtureId, NationId};

/// File magic for postcard+zstd saves (`STAD` little-endian intent).
pub const SAVE_MAGIC: [u8; 4] = *b"STAD";
/// Bump when `WorldState` layout changes incompatibly.
pub const SAVE_SCHEMA_VERSION: u16 = 6;

/// Pack crest / palette kept on the club so the season view does not invent one.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ClubBranding {
    pub primary: String,
    pub secondary: String,
    pub accent: String,
    /// Inline SVG. Empty when [`Self::crest_src`] is set.
    #[serde(default)]
    pub crest_markup: String,
    /// Image URL or data URL. Empty when the crest is SVG.
    #[serde(default)]
    pub crest_src: String,
    #[serde(default)]
    pub home_kit_markup: String,
    #[serde(default)]
    pub away_kit_markup: String,
}

/// One calendar phase of a multi-stage competition (groups, league, knockout).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CompetitionPhase {
    pub name: String,
    pub order: u16,
    pub format: String,
    #[serde(default)]
    pub group_count: u8,
    #[serde(default)]
    pub teams_per_group: u8,
    #[serde(default)]
    pub advance_per_group: u8,
    #[serde(default)]
    pub best_runners_up: u8,
    #[serde(default)]
    pub knockout_rounds: u8,
    #[serde(default)]
    pub two_legged: bool,
    #[serde(default)]
    pub teams_qualify: u16,
}

/// Compact athlete record (attrs as u8 → ~32B + ids).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Athlete {
    pub id: AthleteId,
    pub club_id: ClubId,
    pub name: String,
    pub age_days: u16,
    pub fatigue: u8,
    pub ability: u8,
    pub potential: u8,
    pub finishing: u8,
    pub shooting: u8,
    pub passing: u8,
    pub tackling: u8,
    pub positioning: u8,
    pub pace: u8,
    pub stamina: u8,
    pub wage: u32,
}

/// Preferred XI slot (manager override).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PreferredLineupSlot {
    pub athlete_id: AthleteId,
    pub position: String,
}

/// Club shell; roster lives as athlete → club links for cache locality.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Club {
    pub id: ClubId,
    pub nation_id: NationId,
    pub reputation: u16,
    pub balance: i64,
    pub name: String,
    pub strategy_id: String,
    pub tactics: FootballTactics,
    pub preferred_lineup: Vec<PreferredLineupSlot>,
    pub preferred_bench: Vec<AthleteId>,
    pub has_custom_lineup: bool,
    pub has_custom_bench: bool,
    /// Crest and colours from the datapack, when the pack supplied them.
    #[serde(default)]
    pub branding: Option<ClubBranding>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Competition {
    pub id: CompetitionId,
    pub nation_id: Option<NationId>,
    pub tier: u8,
    pub legs: u8,
    pub club_ids: Vec<ClubId>,
    pub name: String,
    #[serde(default = "default_comp_format")]
    pub format: String,
    /// Empty for a single-stage league or cup. Two or more stages advance at runtime.
    #[serde(default)]
    pub phases: Vec<CompetitionPhase>,
    /// Set on a group or later-phase row spawned from a parent competition.
    #[serde(default)]
    pub parent_slug: String,
    /// Clubs promoted into this league from the tier below. `0` disables promotion.
    #[serde(default)]
    pub promotion_slots: u8,
    /// Clubs relegated from this league into the tier below. `0` disables relegation.
    #[serde(default)]
    pub relegation_slots: u8,
    /// Leagues that share a pyramid exchange clubs. Empty pyramids stay inside one nation.
    #[serde(default)]
    pub pyramid_id: String,
    /// First month matches may be played (1–12). `1` opens the season in January.
    #[serde(default = "default_start_month")]
    pub start_month: u8,
    /// Last month matches should fall in (1–12). A month before [`Self::start_month`] crosses into the next year.
    #[serde(default = "default_end_month")]
    pub end_month: u8,
}

fn default_comp_format() -> String {
    "league_round_robin".into()
}

fn default_start_month() -> u8 {
    1
}

fn default_end_month() -> u8 {
    12
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Fixture {
    pub id: FixtureId,
    pub competition_id: CompetitionId,
    pub round: u16,
    /// Calendar day when this fixture is played (0 = 1 Jan of season year).
    pub day_index: u32,
    pub home: ClubId,
    pub away: ClubId,
    pub played: bool,
    pub home_goals: u32,
    pub away_goals: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StandingRow {
    pub club_id: ClubId,
    pub played: u16,
    pub won: u16,
    pub drawn: u16,
    pub lost: u16,
    pub goals_for: u16,
    pub goals_against: u16,
    pub points: u16,
}

/// Persisted transfer / market log entry (slug-facing for UI).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MarketEventRecord {
    pub kind: String,
    pub athlete_id: String,
    pub athlete_name: String,
    pub from_id: Option<String>,
    pub to_id: Option<String>,
    pub from_name: Option<String>,
    pub to_name: Option<String>,
    pub fee: u32,
    pub wage: Option<u32>,
    pub detail: String,
}

/// Canonical campaign / universe state held in the Tauri process.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WorldState {
    pub season_year: u16,
    pub day_index: u32,
    pub seed: u32,
    pub managed_club_id: Option<ClubId>,
    /// Nations the human may manage. MVP: `[nation of managed club]`.
    pub playable_nation_ids: Vec<NationId>,
    pub athletes: Vec<Athlete>,
    pub clubs: Vec<Club>,
    pub competitions: Vec<Competition>,
    pub fixtures: Vec<Fixture>,
    /// Standings keyed by competition id (parallel vec of rows).
    pub standings: Vec<(CompetitionId, Vec<StandingRow>)>,
    /// Recent market events for the season view / news feed.
    pub market_events: Vec<MarketEventRecord>,
    /// Slug tables for UI / pack boundary (not used in sim hot path).
    pub club_slugs: Vec<String>,
    pub athlete_slugs: Vec<String>,
    pub competition_slugs: Vec<String>,
    pub nation_slugs: Vec<String>,
}

impl WorldState {
    pub fn empty(seed: u32, season_year: u16) -> Self {
        Self {
            season_year,
            day_index: 0,
            seed,
            managed_club_id: None,
            playable_nation_ids: Vec::new(),
            athletes: Vec::new(),
            clubs: Vec::new(),
            competitions: Vec::new(),
            fixtures: Vec::new(),
            standings: Vec::new(),
            market_events: Vec::new(),
            club_slugs: Vec::new(),
            athlete_slugs: Vec::new(),
            competition_slugs: Vec::new(),
            nation_slugs: Vec::new(),
        }
    }

    pub fn is_nation_playable(&self, nation: NationId) -> bool {
        self.playable_nation_ids.contains(&nation)
    }

    pub fn set_managed_club(&mut self, club: ClubId) {
        self.managed_club_id = Some(club);
        if let Some(c) = self.clubs.get(club.index()) {
            if !self.playable_nation_ids.contains(&c.nation_id) {
                self.playable_nation_ids.push(c.nation_id);
            }
        }
    }

    /// Replace the playable nation set. Always keeps the managed club's nation.
    pub fn set_playable_nations(&mut self, nations: Vec<NationId>) {
        let mut next = Vec::new();
        for nation in nations {
            if nation.index() < self.nation_slugs.len() && !next.contains(&nation) {
                next.push(nation);
            }
        }
        if let Some(club_id) = self.managed_club_id {
            if let Some(club) = self.clubs.get(club_id.index()) {
                if !next.contains(&club.nation_id) {
                    next.push(club.nation_id);
                }
            }
        }
        self.playable_nation_ids = next;
    }

    pub fn standings_mut(&mut self, comp: CompetitionId) -> Option<&mut Vec<StandingRow>> {
        self.standings
            .iter_mut()
            .find(|(id, _)| *id == comp)
            .map(|(_, rows)| rows)
    }

    pub fn standings(&self, comp: CompetitionId) -> Option<&[StandingRow]> {
        self.standings
            .iter()
            .find(|(id, _)| *id == comp)
            .map(|(_, rows)| rows.as_slice())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use stadion_core::{ClubId, NationId};

    #[test]
    fn managed_club_seeds_playable_nation() {
        let mut world = WorldState::empty(1, 2026);
        world.nation_slugs.push("BRA".into());
        world.clubs.push(Club {
            id: ClubId::from_raw(0),
            nation_id: NationId::from_raw(0),
            reputation: 5000,
            balance: 1_000_000,
            name: "Test FC".into(),
            strategy_id: "balanced".into(),
            tactics: FootballTactics::default(),
            preferred_lineup: Vec::new(),
            preferred_bench: Vec::new(),
            has_custom_lineup: false,
            has_custom_bench: false,
            branding: None,
        });
        world.set_managed_club(ClubId::from_raw(0));
        assert_eq!(world.playable_nation_ids, vec![NationId::from_raw(0)]);
        assert!(world.is_nation_playable(NationId::from_raw(0)));
    }
}
