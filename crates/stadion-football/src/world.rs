//! In-memory football world: dense vecs, playable nation set, binary save header.

use serde::{Deserialize, Serialize};
use stadion_core::{AthleteId, ClubId, CompetitionId, NationId};

/// File magic for postcard+zstd saves (`STAD` little-endian intent).
pub const SAVE_MAGIC: [u8; 4] = *b"STAD";
/// Bump when `WorldState` layout changes incompatibly.
pub const SAVE_SCHEMA_VERSION: u16 = 1;

/// Compact athlete record (~64–96 bytes target once attributes land).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Athlete {
    pub id: AthleteId,
    pub club_id: ClubId,
    pub age_days: u16,
    pub fatigue: u8,
    pub ability: u8,
    pub potential: u8,
}

/// Club shell; roster lives as athlete → club links for cache locality.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Club {
    pub id: ClubId,
    pub nation_id: NationId,
    pub reputation: u16,
    pub balance: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Competition {
    pub id: CompetitionId,
    pub nation_id: Option<NationId>,
    pub tier: u8,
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
        });
        world.set_managed_club(ClubId::from_raw(0));
        assert_eq!(world.playable_nation_ids, vec![NationId::from_raw(0)]);
        assert!(world.is_nation_playable(NationId::from_raw(0)));
    }
}
