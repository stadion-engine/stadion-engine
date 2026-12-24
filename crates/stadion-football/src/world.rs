//! In-memory football world: dense vecs, playable nation set, fixtures, tables.

use crate::tactics::FootballTactics;
use serde::{Deserialize, Serialize};
use stadion_core::{AthleteId, ClubId, CompetitionId, FixtureId, NationId};

/// File magic for postcard+zstd saves (`STAD` little-endian intent).
pub const SAVE_MAGIC: [u8; 4] = *b"STAD";
/// Bump when `WorldState` layout changes incompatibly.
pub const SAVE_SCHEMA_VERSION: u16 = 19;
/// Schema 18 stores coefficient access lists, before world club competitions.
pub const SAVE_SCHEMA_VERSION_WITH_COEFFICIENTS: u16 = 18;
/// Schema 17 stores postponed editions, before definition dates and editions defined ahead of the season change.
pub const SAVE_SCHEMA_VERSION_WITH_POSTPONED: u16 = 17;
/// Schema 16 stores competitions carried across the season change, before next editions
/// could wait for the season start of their own country.
pub const SAVE_SCHEMA_VERSION_WITH_CARRIED: u16 = 16;
/// Schema 15 stores finished seasons, before competitions could continue across the new year.
pub const SAVE_SCHEMA_VERSION_WITH_ARCHIVE: u16 = 15;
/// Previous schema, still readable. It has no archive of earlier seasons.
pub const SAVE_SCHEMA_VERSION_WITHOUT_ARCHIVE: u16 = 14;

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
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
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
    /// Legs for each knockout round of this phase. Empty falls back to [`Self::two_legged`].
    #[serde(default)]
    pub round_legs: Vec<u8>,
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
    /// State or region code from the datapack (`BRA-RS`). Empty when unknown.
    #[serde(default)]
    pub region_id: String,
}

/// Knockout draw and tie rules. Datapacks override the defaults per cup.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct CupDrawRules {
    /// Shuffle entrants with OS entropy before pairing.
    #[serde(default = "default_true")]
    pub shuffle: bool,
    /// Keep same-region ties apart while at least this many clubs remain. `0` disables.
    #[serde(default = "default_avoid_until")]
    pub avoid_same_region_until_teams: u16,
    /// Keep same-division ties apart while at least this many clubs remain. `0` disables.
    #[serde(default = "default_avoid_until")]
    pub avoid_same_division_until_teams: u16,
    /// Prefer D1×Dn, D2×D(n-1), while those divisions are still in the draw.
    #[serde(default = "default_true")]
    pub opposite_divisions: bool,
    /// Level knockout ties go to a penalty shoot-out.
    #[serde(default = "default_true")]
    pub penalties_on_draw: bool,
    /// Days after a phase closes before the next draw. `0` draws immediately.
    #[serde(default)]
    pub draw_delay_days: u8,
}

impl Default for CupDrawRules {
    fn default() -> Self {
        Self {
            shuffle: true,
            avoid_same_region_until_teams: 32,
            avoid_same_division_until_teams: 32,
            opposite_divisions: true,
            penalties_on_draw: true,
            draw_delay_days: 0,
        }
    }
}

/// A cup draw placed on the calendar. Pairings are created on `day_index`.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct CupDrawSlot {
    pub competition_id: CompetitionId,
    pub round: u16,
    pub day_index: u32,
    pub done: bool,
}

/// Champion of one competition in one season. Kept after the next season starts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct HonourRecord {
    pub season_year: u16,
    pub competition_id: CompetitionId,
    pub champion: ClubId,
}

fn default_true() -> bool {
    true
}

fn default_avoid_until() -> u16 {
    32
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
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
    /// Preferred match weekday, `0` = Sunday … `6` = Saturday.
    #[serde(default = "default_preferred_weekday")]
    pub preferred_weekday: u8,
    /// How many days matches may drift from [`Self::preferred_weekday`].
    #[serde(default = "default_weekday_spread")]
    pub weekday_spread: u8,
    /// Max fixtures of this competition in the preferred-day week window.
    #[serde(default = "default_max_matches_per_week")]
    pub max_matches_per_week: u16,
    /// Cup draw constraints. Defaults apply to knockout competitions.
    #[serde(default)]
    pub cup_draw: CupDrawRules,
    /// Legs for knockout rounds `1..n` from the datapack. Empty uses [`Self::legs`].
    #[serde(default)]
    pub round_legs: Vec<u8>,
    /// Day of [`Self::start_month`] when the competition opens. `0` uses the month start.
    #[serde(default)]
    pub start_day: u8,
    /// Weekday the opening date snaps to. `255` keeps the raw date.
    #[serde(default = "default_weekday_unset")]
    pub start_weekday: u8,
    /// Competition slug that must finish its opening match before this one starts.
    #[serde(default)]
    pub start_after: String,
    /// Days after the `start_after` opening match.
    #[serde(default)]
    pub start_offset_days: u8,
    /// Last month uses its final `end_weekday` instead of a fixed day.
    #[serde(default)]
    pub end_week_last: bool,
    /// Weekday of the decisive last match. `255` leaves the month end unchanged.
    #[serde(default = "default_weekday_unset")]
    pub end_weekday: u8,
    /// Days added to the resolved end date. Negative finishes earlier.
    #[serde(default)]
    pub end_offset_days: i16,
    /// Month of each knockout round, opening round first. Empty keeps the interpolated span.
    #[serde(default)]
    pub round_months: Vec<u8>,
    /// League games pinned to Monday in a regular round. `0` keeps weekday drift.
    #[serde(default)]
    pub monday_matches: u8,
    /// Sunday may have this many more games than Saturday.
    #[serde(default)]
    pub sunday_lead_min: u8,
    /// Upper bound for the Sunday lead over Saturday.
    #[serde(default)]
    pub sunday_lead_max: u8,
    /// Friday games allowed when the weekend cannot hold the round.
    #[serde(default)]
    pub friday_overflow_max: u8,
    /// Last league round is played entirely on one day.
    #[serde(default)]
    pub last_round_same_day: bool,
}

impl Competition {
    /// Datapack asked for a fixed weekday shape instead of free drift.
    pub fn uses_round_shape(&self) -> bool {
        self.monday_matches > 0 || self.friday_overflow_max > 0 || self.last_round_same_day
    }
}

fn default_weekday_unset() -> u8 {
    255
}

impl Competition {
    /// Legs for one knockout round. The final is a single match unless the pack says otherwise.
    pub fn knockout_legs_for(&self, round: u16, field_size: usize) -> u8 {
        // Byes can make the final arrive before the last entry of `round_legs`.
        // A final with two clubs follows the legs configured for the final.
        if field_size <= 3 {
            if let Some(&legs) = self.round_legs.last() {
                return legs.max(1);
            }
            return 1;
        }
        if let Some(&legs) = self.round_legs.get(round.saturating_sub(1) as usize) {
            return legs.max(1);
        }
        if self.legs == 0 {
            2
        } else {
            self.legs
        }
    }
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

fn default_preferred_weekday() -> u8 {
    6
}

fn default_weekday_spread() -> u8 {
    2
}

fn default_max_matches_per_week() -> u16 {
    12
}

/// Resolved kickoff rules for one competition.
pub fn default_calendar_rules(format: &str) -> (u8, u8, u16) {
    if format_is_cup(format) {
        (3, 2, 24)
    } else {
        (6, 2, 12)
    }
}

pub fn format_is_cup(format: &str) -> bool {
    // `group_knockout` is a league that ends with knockout phases. Those phases
    // live on child competitions, so the parent itself is not a cup.
    format != "group_knockout" && (format.contains("knockout") || format == "super_cup")
}

/// Domestic league formats, including split tables, short tournaments, playoffs and groups.
pub fn format_is_league(format: &str) -> bool {
    format.contains("round_robin")
        || matches!(
            format,
            "league"
                | "league_split"
                | "apertura_clausura"
                | "league_with_playoffs"
                | "group_knockout"
        )
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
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
    /// Penalty shoot-out goals when a knockout tie is decided on penalties.
    #[serde(default)]
    pub home_pens: Option<u32>,
    #[serde(default)]
    pub away_pens: Option<u32>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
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
    /// Campaign draws use OS entropy. Reports and tests keep this off so a seed repeats.
    #[serde(default = "default_true")]
    pub live_cup_draws: bool,
    /// Cup draws scheduled on the calendar.
    #[serde(default)]
    pub cup_draws: Vec<CupDrawSlot>,
    /// Champions recorded when each competition is decided.
    #[serde(default)]
    pub honours: Vec<HonourRecord>,
    /// Weighted match points used by the continental club and nation coefficients.
    #[serde(default)]
    pub coefficient_history: Vec<crate::coefficients::CoefficientRecord>,
    /// Continental editions already added to the coefficient history.
    #[serde(default)]
    pub coefficient_recorded: Vec<(u16, String)>,
    /// Finished seasons, each compressed separately so only a requested season is expanded.
    #[serde(default)]
    pub season_archives: Vec<crate::season_archive::SeasonArchiveBlob>,
    /// Top four places of each competition, used by the history list.
    #[serde(default)]
    pub podiums: Vec<crate::season_archive::PodiumRecord>,
    /// Competitions from the previous season that were still running when the
    /// playable season of the reference nation began. They continue on their
    /// original dates and open their next edition after they finish.
    #[serde(default)]
    pub carried_competitions: Vec<CarriedCompetition>,
    /// Next editions that wait for the season start of their country, or for
    /// competitions that decide their champions and qualified clubs.
    /// Each entry stores the competition slug and the season year of that edition.
    #[serde(default)]
    pub postponed_editions: Vec<(String, u16)>,
    /// Definition dates configured by the datapack, as competition slug and `MM-DD`.
    /// Competitions without an entry use the definition date of their nation or continent.
    #[serde(default)]
    pub definition_dates: Vec<(String, String)>,
    /// Next editions already defined on their definition date, before the season change.
    /// Each entry stores the competition slug and the season year of that edition.
    #[serde(default)]
    pub defined_editions: Vec<(String, u16)>,
    /// Access lists frozen for each continent and target season.
    #[serde(default)]
    pub coefficient_access: Vec<crate::coefficients::AccessSnapshot>,
    /// Continental rollovers already applied, as continent code and calendar year.
    #[serde(default)]
    pub coefficient_rollovers: Vec<(String, u16)>,
    /// Four-year Club World Cup ranking rows, one per club and continental edition.
    #[serde(default)]
    pub world_club_ranking: Vec<crate::world_competitions::WorldClubSeasonRecord>,
    /// Continental editions already added to the world club ranking.
    #[serde(default)]
    pub world_club_ranking_recorded: Vec<(u16, String)>,
    /// Host nation of the current Club World Cup edition.
    #[serde(default)]
    pub world_club_world_cup_host: String,
    /// Frozen Club World Cup field, as club ids.
    #[serde(default)]
    pub world_club_world_cup_field: Vec<u32>,
    /// Datapack groups that must be preserved when `strictFixedGroups` is set.
    #[serde(default)]
    pub world_fixed_groups: Vec<crate::world_competitions::FixedGroupSpec>,
    /// When true, clubs still in the Club World Cup keep their current registration across 07-01.
    #[serde(default)]
    pub deferred_world_rollover: bool,
}

/// A competition kept from the previous season across the season change.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CarriedCompetition {
    /// Slug of the parent competition.
    pub slug: String,
    /// Season in which this edition began.
    pub season_year: u16,
    /// Days subtracted from the original day indexes when the season year changed.
    pub day_shift: u32,
    /// Fixtures that were still unplayed when the competition was carried over.
    pub pending_fixture_ids: Vec<u32>,
    /// Original day of each unplayed fixture, kept so later calendar fitting leaves it in place.
    #[serde(default)]
    pub fixture_days: Vec<(u32, u32)>,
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
            live_cup_draws: true,
            cup_draws: Vec::new(),
            honours: Vec::new(),
            coefficient_history: Vec::new(),
            coefficient_recorded: Vec::new(),
            season_archives: Vec::new(),
            podiums: Vec::new(),
            carried_competitions: Vec::new(),
            postponed_editions: Vec::new(),
            definition_dates: Vec::new(),
            defined_editions: Vec::new(),
            coefficient_access: Vec::new(),
            coefficient_rollovers: Vec::new(),
            world_club_ranking: Vec::new(),
            world_club_ranking_recorded: Vec::new(),
            world_club_world_cup_host: String::new(),
            world_club_world_cup_field: Vec::new(),
            world_fixed_groups: Vec::new(),
            deferred_world_rollover: true,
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

    /// Best (lowest) league tier that contains the club. `None` when the club has no league.
    pub fn club_division(&self, club: ClubId) -> Option<u8> {
        let mut best: Option<u8> = None;
        for comp in &self.competitions {
            if !format_is_league(&comp.format) {
                continue;
            }
            if comp.tier == 0 || !comp.club_ids.contains(&club) {
                continue;
            }
            best = Some(best.map_or(comp.tier, |tier| tier.min(comp.tier)));
        }
        best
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
            region_id: String::new(),
        });
        world.set_managed_club(ClubId::from_raw(0));
        assert_eq!(world.playable_nation_ids, vec![NationId::from_raw(0)]);
        assert!(world.is_nation_playable(NationId::from_raw(0)));
    }
}
