//! Manager club orders: tactics, preferred XI, and bench.

use crate::tactics::{normalize_tactics, FootballTactics};
use crate::world::{PreferredLineupSlot, WorldState};
use serde::{Deserialize, Serialize};
use stadion_core::{AthleteId, ClubId};
use thiserror::Error;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum ClubOrderError {
    #[error("unknown club")]
    UnknownClub,
    #[error("unknown athlete")]
    UnknownAthlete,
    #[error("athlete not at club")]
    AthleteNotAtClub,
    #[error("not a playable-nation club")]
    PlayableRestriction,
    #[error("lineup must have 11 slots")]
    BadLineupSize,
    #[error("duplicate athlete in matchday squad")]
    DuplicateAthlete,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineupSlotInput {
    pub athlete_id: String,
    pub position: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetClubTacticsRequest {
    pub club_slug: String,
    pub strategy_id: String,
    pub tactics: FootballTactics,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetClubMatchdaySquadRequest {
    pub club_slug: String,
    pub slots: Vec<LineupSlotInput>,
    pub bench_athlete_ids: Vec<String>,
}

fn resolve_club(world: &WorldState, slug: &str) -> Result<ClubId, ClubOrderError> {
    world
        .club_slugs
        .iter()
        .position(|s| s == slug)
        .map(|i| ClubId::from_raw(i as u32))
        .ok_or(ClubOrderError::UnknownClub)
}

fn resolve_athlete(world: &WorldState, slug: &str) -> Result<AthleteId, ClubOrderError> {
    world
        .athlete_slugs
        .iter()
        .position(|s| s == slug)
        .map(|i| AthleteId::from_raw(i as u32))
        .ok_or(ClubOrderError::UnknownAthlete)
}

fn assert_playable(world: &WorldState, club: ClubId) -> Result<(), ClubOrderError> {
    let nation = world
        .clubs
        .get(club.index())
        .ok_or(ClubOrderError::UnknownClub)?
        .nation_id;
    if !world.is_nation_playable(nation) {
        return Err(ClubOrderError::PlayableRestriction);
    }
    Ok(())
}

pub fn set_club_tactics(
    world: &mut WorldState,
    club: ClubId,
    strategy_id: String,
    tactics: FootballTactics,
) -> Result<(), ClubOrderError> {
    assert_playable(world, club)?;
    let club_row = world
        .clubs
        .get_mut(club.index())
        .ok_or(ClubOrderError::UnknownClub)?;
    club_row.strategy_id = if strategy_id.is_empty() {
        "balanced".into()
    } else {
        strategy_id
    };
    club_row.tactics = normalize_tactics(tactics);
    Ok(())
}

pub fn set_club_tactics_by_slug(
    world: &mut WorldState,
    request: SetClubTacticsRequest,
) -> Result<(), ClubOrderError> {
    let club = resolve_club(world, &request.club_slug)?;
    set_club_tactics(world, club, request.strategy_id, request.tactics)
}

pub fn set_club_matchday_squad(
    world: &mut WorldState,
    club: ClubId,
    slots: Vec<(AthleteId, String)>,
    bench: Vec<AthleteId>,
) -> Result<(), ClubOrderError> {
    assert_playable(world, club)?;
    if slots.len() != 11 {
        return Err(ClubOrderError::BadLineupSize);
    }
    let mut seen = std::collections::BTreeSet::new();
    for (athlete_id, _) in &slots {
        if !seen.insert(*athlete_id) {
            return Err(ClubOrderError::DuplicateAthlete);
        }
        let athlete = world
            .athletes
            .get(athlete_id.index())
            .ok_or(ClubOrderError::UnknownAthlete)?;
        if athlete.club_id != club {
            return Err(ClubOrderError::AthleteNotAtClub);
        }
    }
    for athlete_id in &bench {
        if !seen.insert(*athlete_id) {
            return Err(ClubOrderError::DuplicateAthlete);
        }
        let athlete = world
            .athletes
            .get(athlete_id.index())
            .ok_or(ClubOrderError::UnknownAthlete)?;
        if athlete.club_id != club {
            return Err(ClubOrderError::AthleteNotAtClub);
        }
    }
    let club_row = world
        .clubs
        .get_mut(club.index())
        .ok_or(ClubOrderError::UnknownClub)?;
    club_row.preferred_lineup = slots
        .into_iter()
        .map(|(athlete_id, position)| PreferredLineupSlot {
            athlete_id,
            position,
        })
        .collect();
    club_row.preferred_bench = bench;
    club_row.has_custom_lineup = true;
    club_row.has_custom_bench = true;
    Ok(())
}

pub fn set_club_matchday_squad_by_slug(
    world: &mut WorldState,
    request: SetClubMatchdaySquadRequest,
) -> Result<(), ClubOrderError> {
    let club = resolve_club(world, &request.club_slug)?;
    let mut slots = Vec::with_capacity(request.slots.len());
    for slot in request.slots {
        let athlete = resolve_athlete(world, &slot.athlete_id)?;
        slots.push((athlete, slot.position));
    }
    let mut bench = Vec::with_capacity(request.bench_athlete_ids.len());
    for slug in request.bench_athlete_ids {
        bench.push(resolve_athlete(world, &slug)?);
    }
    set_club_matchday_squad(world, club, slots, bench)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pack::world_from_pack_value;
    use serde_json::json;

    #[test]
    fn sets_tactics_and_lineup() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "A", "reputation": 6000, "balance": 500000 },
                { "id": "b", "name": "B", "reputation": 5000, "balance": 500000 }
            ],
            "athletes": (0..15).map(|i| json!({
                "id": format!("a{i}"),
                "teamId": "a",
                "name": format!("P{i}"),
                "currentAbility": 10,
                "potentialAbility": 12,
                "attributes": { "finishing": 10, "shooting": 10, "passing": 10, "tackling": 10, "positioning": 10, "pace": 10, "stamina": 10 }
            })).collect::<Vec<_>>(),
            "competitions": [{
                "id": "league", "format": "league_round_robin", "legs": 1, "tier": 1,
                "teamIds": ["a", "b"]
            }]
        });
        let mut world = world_from_pack_value(pack, 1, 2026).unwrap();
        world.set_managed_club(ClubId::from_raw(0));
        set_club_tactics(
            &mut world,
            ClubId::from_raw(0),
            "attacking".into(),
            FootballTactics {
                mentality: 70.0,
                pressing: 60.0,
                defensive_line: 55.0,
                width: 50.0,
                vertical_spread: 65.0,
            },
        )
        .unwrap();
        assert_eq!(world.clubs[0].strategy_id, "attacking");
        assert!((world.clubs[0].tactics.mentality - 70.0).abs() < f64::EPSILON);

        let slots: Vec<_> = (0..11)
            .map(|i| {
                (
                    AthleteId::from_raw(i),
                    [
                        "gk", "df", "df", "df", "df", "mf", "mf", "mf", "fw", "fw", "fw",
                    ][i as usize]
                        .into(),
                )
            })
            .collect();
        let bench = vec![AthleteId::from_raw(11), AthleteId::from_raw(12)];
        set_club_matchday_squad(&mut world, ClubId::from_raw(0), slots, bench).unwrap();
        assert!(world.clubs[0].has_custom_lineup);
        assert_eq!(world.clubs[0].preferred_lineup.len(), 11);
        assert_eq!(world.clubs[0].preferred_bench.len(), 2);
    }
}
