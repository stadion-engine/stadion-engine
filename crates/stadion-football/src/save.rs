//! Binary campaign persistence: `[magic][schema_version][zstd(postcard(WorldState))]`.

use crate::world::{
    HonourRecord, WorldState, SAVE_MAGIC, SAVE_SCHEMA_VERSION, SAVE_SCHEMA_VERSION_WITHOUT_ARCHIVE,
    SAVE_SCHEMA_VERSION_WITH_ARCHIVE, SAVE_SCHEMA_VERSION_WITH_CARRIED,
    SAVE_SCHEMA_VERSION_WITH_COEFFICIENTS, SAVE_SCHEMA_VERSION_WITH_POSTPONED,
};
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum SaveError {
    #[error("postcard encode: {0}")]
    Encode(postcard::Error),
    #[error("postcard decode: {0}")]
    Decode(postcard::Error),
    #[error("zstd: {0}")]
    Zstd(#[from] std::io::Error),
    #[error("invalid save magic")]
    BadMagic,
    #[error("unsupported schema version {0}")]
    BadSchema(u16),
    #[error("truncated save file")]
    Truncated,
}

/// Layout of schema 14, before finished seasons were archived.
#[derive(Serialize, Deserialize)]
struct WorldStateWithoutArchive {
    season_year: u16,
    day_index: u32,
    seed: u32,
    managed_club_id: Option<stadion_core::ClubId>,
    playable_nation_ids: Vec<stadion_core::NationId>,
    athletes: Vec<crate::world::Athlete>,
    clubs: Vec<crate::world::Club>,
    competitions: Vec<crate::world::Competition>,
    fixtures: Vec<crate::world::Fixture>,
    standings: Vec<(stadion_core::CompetitionId, Vec<crate::world::StandingRow>)>,
    market_events: Vec<crate::world::MarketEventRecord>,
    club_slugs: Vec<String>,
    athlete_slugs: Vec<String>,
    competition_slugs: Vec<String>,
    nation_slugs: Vec<String>,
    live_cup_draws: bool,
    cup_draws: Vec<crate::world::CupDrawSlot>,
    honours: Vec<HonourRecord>,
    coefficient_history: Vec<crate::coefficients::CoefficientRecord>,
}

impl From<WorldStateWithoutArchive> for WorldState {
    fn from(old: WorldStateWithoutArchive) -> Self {
        Self {
            season_year: old.season_year,
            day_index: old.day_index,
            seed: old.seed,
            managed_club_id: old.managed_club_id,
            playable_nation_ids: old.playable_nation_ids,
            athletes: old.athletes,
            clubs: old.clubs,
            competitions: old.competitions,
            fixtures: old.fixtures,
            standings: old.standings,
            market_events: old.market_events,
            club_slugs: old.club_slugs,
            athlete_slugs: old.athlete_slugs,
            competition_slugs: old.competition_slugs,
            nation_slugs: old.nation_slugs,
            live_cup_draws: old.live_cup_draws,
            cup_draws: old.cup_draws,
            honours: old.honours,
            coefficient_history: old.coefficient_history,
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
}

/// Layout of schema 15, before competitions could continue into the following season.
#[derive(Serialize, Deserialize)]
struct WorldStateWithArchive {
    season_year: u16,
    day_index: u32,
    seed: u32,
    managed_club_id: Option<stadion_core::ClubId>,
    playable_nation_ids: Vec<stadion_core::NationId>,
    athletes: Vec<crate::world::Athlete>,
    clubs: Vec<crate::world::Club>,
    competitions: Vec<crate::world::Competition>,
    fixtures: Vec<crate::world::Fixture>,
    standings: Vec<(stadion_core::CompetitionId, Vec<crate::world::StandingRow>)>,
    market_events: Vec<crate::world::MarketEventRecord>,
    club_slugs: Vec<String>,
    athlete_slugs: Vec<String>,
    competition_slugs: Vec<String>,
    nation_slugs: Vec<String>,
    live_cup_draws: bool,
    cup_draws: Vec<crate::world::CupDrawSlot>,
    honours: Vec<HonourRecord>,
    coefficient_history: Vec<crate::coefficients::CoefficientRecord>,
    season_archives: Vec<crate::season_archive::SeasonArchiveBlob>,
    podiums: Vec<crate::season_archive::PodiumRecord>,
}

impl From<WorldStateWithArchive> for WorldState {
    fn from(old: WorldStateWithArchive) -> Self {
        Self {
            season_year: old.season_year,
            day_index: old.day_index,
            seed: old.seed,
            managed_club_id: old.managed_club_id,
            playable_nation_ids: old.playable_nation_ids,
            athletes: old.athletes,
            clubs: old.clubs,
            competitions: old.competitions,
            fixtures: old.fixtures,
            standings: old.standings,
            market_events: old.market_events,
            club_slugs: old.club_slugs,
            athlete_slugs: old.athlete_slugs,
            competition_slugs: old.competition_slugs,
            nation_slugs: old.nation_slugs,
            live_cup_draws: old.live_cup_draws,
            cup_draws: old.cup_draws,
            honours: old.honours,
            coefficient_history: old.coefficient_history,
            coefficient_recorded: Vec::new(),
            season_archives: old.season_archives,
            podiums: old.podiums,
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
}

/// Layout of schema 16, before next editions could wait for their country's season start.
#[derive(Serialize, Deserialize)]
struct WorldStateWithCarried {
    season_year: u16,
    day_index: u32,
    seed: u32,
    managed_club_id: Option<stadion_core::ClubId>,
    playable_nation_ids: Vec<stadion_core::NationId>,
    athletes: Vec<crate::world::Athlete>,
    clubs: Vec<crate::world::Club>,
    competitions: Vec<crate::world::Competition>,
    fixtures: Vec<crate::world::Fixture>,
    standings: Vec<(stadion_core::CompetitionId, Vec<crate::world::StandingRow>)>,
    market_events: Vec<crate::world::MarketEventRecord>,
    club_slugs: Vec<String>,
    athlete_slugs: Vec<String>,
    competition_slugs: Vec<String>,
    nation_slugs: Vec<String>,
    live_cup_draws: bool,
    cup_draws: Vec<crate::world::CupDrawSlot>,
    honours: Vec<HonourRecord>,
    coefficient_history: Vec<crate::coefficients::CoefficientRecord>,
    season_archives: Vec<crate::season_archive::SeasonArchiveBlob>,
    podiums: Vec<crate::season_archive::PodiumRecord>,
    carried_competitions: Vec<crate::world::CarriedCompetition>,
}

impl From<WorldStateWithCarried> for WorldState {
    fn from(old: WorldStateWithCarried) -> Self {
        Self {
            season_year: old.season_year,
            day_index: old.day_index,
            seed: old.seed,
            managed_club_id: old.managed_club_id,
            playable_nation_ids: old.playable_nation_ids,
            athletes: old.athletes,
            clubs: old.clubs,
            competitions: old.competitions,
            fixtures: old.fixtures,
            standings: old.standings,
            market_events: old.market_events,
            club_slugs: old.club_slugs,
            athlete_slugs: old.athlete_slugs,
            competition_slugs: old.competition_slugs,
            nation_slugs: old.nation_slugs,
            live_cup_draws: old.live_cup_draws,
            cup_draws: old.cup_draws,
            honours: old.honours,
            coefficient_history: old.coefficient_history,
            coefficient_recorded: Vec::new(),
            season_archives: old.season_archives,
            podiums: old.podiums,
            carried_competitions: old.carried_competitions,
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
}

/// Layout of schema 17, before definition dates and editions defined ahead of the season change.
#[derive(Serialize, Deserialize)]
struct WorldStateWithPostponed {
    season_year: u16,
    day_index: u32,
    seed: u32,
    managed_club_id: Option<stadion_core::ClubId>,
    playable_nation_ids: Vec<stadion_core::NationId>,
    athletes: Vec<crate::world::Athlete>,
    clubs: Vec<crate::world::Club>,
    competitions: Vec<crate::world::Competition>,
    fixtures: Vec<crate::world::Fixture>,
    standings: Vec<(stadion_core::CompetitionId, Vec<crate::world::StandingRow>)>,
    market_events: Vec<crate::world::MarketEventRecord>,
    club_slugs: Vec<String>,
    athlete_slugs: Vec<String>,
    competition_slugs: Vec<String>,
    nation_slugs: Vec<String>,
    live_cup_draws: bool,
    cup_draws: Vec<crate::world::CupDrawSlot>,
    honours: Vec<HonourRecord>,
    coefficient_history: Vec<crate::coefficients::CoefficientRecord>,
    season_archives: Vec<crate::season_archive::SeasonArchiveBlob>,
    podiums: Vec<crate::season_archive::PodiumRecord>,
    carried_competitions: Vec<crate::world::CarriedCompetition>,
    postponed_editions: Vec<(String, u16)>,
}

impl From<WorldStateWithPostponed> for WorldState {
    fn from(old: WorldStateWithPostponed) -> Self {
        Self {
            season_year: old.season_year,
            day_index: old.day_index,
            seed: old.seed,
            managed_club_id: old.managed_club_id,
            playable_nation_ids: old.playable_nation_ids,
            athletes: old.athletes,
            clubs: old.clubs,
            competitions: old.competitions,
            fixtures: old.fixtures,
            standings: old.standings,
            market_events: old.market_events,
            club_slugs: old.club_slugs,
            athlete_slugs: old.athlete_slugs,
            competition_slugs: old.competition_slugs,
            nation_slugs: old.nation_slugs,
            live_cup_draws: old.live_cup_draws,
            cup_draws: old.cup_draws,
            honours: old.honours,
            coefficient_history: old.coefficient_history,
            coefficient_recorded: Vec::new(),
            season_archives: old.season_archives,
            podiums: old.podiums,
            carried_competitions: old.carried_competitions,
            postponed_editions: old.postponed_editions,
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
}

/// Layout of schema 18, before world club competitions.
#[derive(Serialize, Deserialize)]
struct WorldStateWithCoefficients {
    season_year: u16,
    day_index: u32,
    seed: u32,
    managed_club_id: Option<stadion_core::ClubId>,
    playable_nation_ids: Vec<stadion_core::NationId>,
    athletes: Vec<crate::world::Athlete>,
    clubs: Vec<crate::world::Club>,
    competitions: Vec<crate::world::Competition>,
    fixtures: Vec<crate::world::Fixture>,
    standings: Vec<(stadion_core::CompetitionId, Vec<crate::world::StandingRow>)>,
    market_events: Vec<crate::world::MarketEventRecord>,
    club_slugs: Vec<String>,
    athlete_slugs: Vec<String>,
    competition_slugs: Vec<String>,
    nation_slugs: Vec<String>,
    live_cup_draws: bool,
    cup_draws: Vec<crate::world::CupDrawSlot>,
    honours: Vec<HonourRecord>,
    coefficient_history: Vec<crate::coefficients::CoefficientRecord>,
    coefficient_recorded: Vec<(u16, String)>,
    season_archives: Vec<crate::season_archive::SeasonArchiveBlob>,
    podiums: Vec<crate::season_archive::PodiumRecord>,
    carried_competitions: Vec<crate::world::CarriedCompetition>,
    postponed_editions: Vec<(String, u16)>,
    definition_dates: Vec<(String, String)>,
    defined_editions: Vec<(String, u16)>,
    coefficient_access: Vec<crate::coefficients::AccessSnapshot>,
    coefficient_rollovers: Vec<(String, u16)>,
}

impl From<WorldStateWithCoefficients> for WorldState {
    fn from(old: WorldStateWithCoefficients) -> Self {
        Self {
            season_year: old.season_year,
            day_index: old.day_index,
            seed: old.seed,
            managed_club_id: old.managed_club_id,
            playable_nation_ids: old.playable_nation_ids,
            athletes: old.athletes,
            clubs: old.clubs,
            competitions: old.competitions,
            fixtures: old.fixtures,
            standings: old.standings,
            market_events: old.market_events,
            club_slugs: old.club_slugs,
            athlete_slugs: old.athlete_slugs,
            competition_slugs: old.competition_slugs,
            nation_slugs: old.nation_slugs,
            live_cup_draws: old.live_cup_draws,
            cup_draws: old.cup_draws,
            honours: old.honours,
            coefficient_history: old.coefficient_history,
            coefficient_recorded: old.coefficient_recorded,
            season_archives: old.season_archives,
            podiums: old.podiums,
            carried_competitions: old.carried_competitions,
            postponed_editions: old.postponed_editions,
            definition_dates: old.definition_dates,
            defined_editions: old.defined_editions,
            coefficient_access: old.coefficient_access,
            coefficient_rollovers: old.coefficient_rollovers,
            world_club_ranking: Vec::new(),
            world_club_ranking_recorded: Vec::new(),
            world_club_world_cup_host: String::new(),
            world_club_world_cup_field: Vec::new(),
            world_fixed_groups: Vec::new(),
            deferred_world_rollover: true,
        }
    }
}

/// Serialize `world` to the on-disk binary format.
pub fn encode_save(world: &WorldState) -> Result<Vec<u8>, SaveError> {
    let payload = postcard::to_allocvec(world).map_err(SaveError::Encode)?;
    let compressed = zstd::encode_all(payload.as_slice(), 3)?;
    let mut out = Vec::with_capacity(6 + compressed.len());
    out.extend_from_slice(&SAVE_MAGIC);
    out.extend_from_slice(&SAVE_SCHEMA_VERSION.to_le_bytes());
    out.extend_from_slice(&compressed);
    Ok(out)
}

fn repaired(mut world: WorldState) -> WorldState {
    crate::history::repair_honours_and_podiums(&mut world);
    world
}

/// Decode a binary save into `WorldState`.
pub fn decode_save(bytes: &[u8]) -> Result<WorldState, SaveError> {
    if bytes.len() < 6 {
        return Err(SaveError::Truncated);
    }
    if bytes[0..4] != SAVE_MAGIC {
        return Err(SaveError::BadMagic);
    }
    let schema = u16::from_le_bytes([bytes[4], bytes[5]]);
    let raw = zstd::decode_all(&bytes[6..])?;
    if schema == SAVE_SCHEMA_VERSION_WITHOUT_ARCHIVE {
        let old: WorldStateWithoutArchive =
            postcard::from_bytes(&raw).map_err(SaveError::Decode)?;
        return Ok(repaired(old.into()));
    }
    if schema == SAVE_SCHEMA_VERSION_WITH_ARCHIVE {
        let old: WorldStateWithArchive = postcard::from_bytes(&raw).map_err(SaveError::Decode)?;
        return Ok(repaired(old.into()));
    }
    if schema == SAVE_SCHEMA_VERSION_WITH_CARRIED {
        let old: WorldStateWithCarried = postcard::from_bytes(&raw).map_err(SaveError::Decode)?;
        return Ok(repaired(old.into()));
    }
    if schema == SAVE_SCHEMA_VERSION_WITH_POSTPONED {
        let old: WorldStateWithPostponed = postcard::from_bytes(&raw).map_err(SaveError::Decode)?;
        return Ok(repaired(old.into()));
    }
    if schema == SAVE_SCHEMA_VERSION_WITH_COEFFICIENTS {
        let old: WorldStateWithCoefficients =
            postcard::from_bytes(&raw).map_err(SaveError::Decode)?;
        return Ok(repaired(old.into()));
    }
    if schema != SAVE_SCHEMA_VERSION {
        return Err(SaveError::BadSchema(schema));
    }
    let world = postcard::from_bytes(&raw).map_err(SaveError::Decode)?;
    Ok(repaired(world))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_empty_world() {
        let world = WorldState::empty(42, 2026);
        let bytes = encode_save(&world).unwrap();
        let loaded = decode_save(&bytes).unwrap();
        assert_eq!(loaded.seed, 42);
        assert_eq!(loaded.season_year, 2026);
        assert_eq!(&bytes[0..4], b"STAD");
    }

    #[test]
    fn schema_with_archive_loads_without_carried_competitions() {
        let world = WorldState::empty(9, 2027);
        let old = WorldStateWithArchive {
            season_year: world.season_year,
            day_index: world.day_index,
            seed: world.seed,
            managed_club_id: world.managed_club_id,
            playable_nation_ids: world.playable_nation_ids.clone(),
            athletes: world.athletes.clone(),
            clubs: world.clubs.clone(),
            competitions: world.competitions.clone(),
            fixtures: world.fixtures.clone(),
            standings: world.standings.clone(),
            market_events: world.market_events.clone(),
            club_slugs: world.club_slugs.clone(),
            athlete_slugs: world.athlete_slugs.clone(),
            competition_slugs: world.competition_slugs.clone(),
            nation_slugs: world.nation_slugs.clone(),
            live_cup_draws: world.live_cup_draws,
            cup_draws: world.cup_draws.clone(),
            honours: world.honours.clone(),
            coefficient_history: world.coefficient_history.clone(),
            season_archives: world.season_archives.clone(),
            podiums: world.podiums.clone(),
        };
        let payload = postcard::to_allocvec(&old).unwrap();
        let compressed = zstd::encode_all(payload.as_slice(), 3).unwrap();
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&SAVE_MAGIC);
        bytes.extend_from_slice(&SAVE_SCHEMA_VERSION_WITH_ARCHIVE.to_le_bytes());
        bytes.extend_from_slice(&compressed);
        let loaded = decode_save(&bytes).unwrap();
        assert_eq!(loaded.seed, 9);
        assert!(loaded.carried_competitions.is_empty());
    }

    #[test]
    fn previous_schema_loads_without_archive() {
        let world = WorldState::empty(7, 2027);
        let old = WorldStateWithoutArchive {
            season_year: world.season_year,
            day_index: world.day_index,
            seed: world.seed,
            managed_club_id: world.managed_club_id,
            playable_nation_ids: world.playable_nation_ids.clone(),
            athletes: world.athletes.clone(),
            clubs: world.clubs.clone(),
            competitions: world.competitions.clone(),
            fixtures: world.fixtures.clone(),
            standings: world.standings.clone(),
            market_events: world.market_events.clone(),
            club_slugs: world.club_slugs.clone(),
            athlete_slugs: world.athlete_slugs.clone(),
            competition_slugs: world.competition_slugs.clone(),
            nation_slugs: world.nation_slugs.clone(),
            live_cup_draws: world.live_cup_draws,
            cup_draws: world.cup_draws.clone(),
            honours: world.honours.clone(),
            coefficient_history: world.coefficient_history.clone(),
        };
        let payload = postcard::to_allocvec(&old).unwrap();
        let compressed = zstd::encode_all(payload.as_slice(), 3).unwrap();
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&SAVE_MAGIC);
        bytes.extend_from_slice(&SAVE_SCHEMA_VERSION_WITHOUT_ARCHIVE.to_le_bytes());
        bytes.extend_from_slice(&compressed);
        let loaded = decode_save(&bytes).unwrap();
        assert_eq!(loaded.seed, 7);
        assert!(loaded.season_archives.is_empty());
        assert!(loaded.podiums.is_empty());
    }
}
