//! Transfer market helpers and AI window (subset of `market-ai.ts`).

use crate::progression::athlete_age_years;
use crate::world::{Athlete, WorldState};
use serde::{Deserialize, Serialize};
use stadion_core::{AthleteId, ClubId, Rng};
use thiserror::Error;

pub const MARKET_VALUE_PER_ABILITY: u32 = 4_000;
pub const MARKET_VALUE_PER_UPSIDE: u32 = 1_500;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum MarketError {
    #[error("unknown athlete")]
    UnknownAthlete,
    #[error("unknown club")]
    UnknownClub,
    #[error("insufficient funds")]
    InsufficientFunds,
    #[error("athlete not at seller")]
    NotAtSeller,
    #[error("cannot transfer managed human restriction")]
    PlayableRestriction,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MarketEvent {
    pub kind: String,
    pub athlete_id: u32,
    pub from_club: Option<u32>,
    pub to_club: Option<u32>,
    pub fee: u32,
}

pub fn estimate_market_value(athlete: &Athlete) -> u32 {
    let age = athlete_age_years(athlete);
    let age_factor = if age <= 24 {
        1.25
    } else if age <= 29 {
        1.0
    } else if age <= 32 {
        0.7
    } else {
        0.4
    };
    let upside = athlete.potential.saturating_sub(athlete.ability);
    let raw = u32::from(athlete.ability) * MARKET_VALUE_PER_ABILITY
        + u32::from(upside) * MARKET_VALUE_PER_UPSIDE;
    ((raw as f64) * age_factor).round().max(5_000.0) as u32
}

pub fn execute_transfer(
    world: &mut WorldState,
    athlete_id: AthleteId,
    buyer: ClubId,
    seller: ClubId,
    fee: u32,
) -> Result<(), MarketError> {
    let athlete = world
        .athletes
        .get_mut(athlete_id.index())
        .ok_or(MarketError::UnknownAthlete)?;
    if athlete.club_id != seller {
        return Err(MarketError::NotAtSeller);
    }
    {
        let buyer_club = world
            .clubs
            .get(buyer.index())
            .ok_or(MarketError::UnknownClub)?;
        if buyer_club.balance < i64::from(fee) {
            return Err(MarketError::InsufficientFunds);
        }
    }
    world.clubs[buyer.index()].balance -= i64::from(fee);
    world.clubs[seller.index()].balance += i64::from(fee);
    world.athletes[athlete_id.index()].club_id = buyer;
    Ok(())
}

/// Human-initiated buy into a playable-nation club.
pub fn buy_athlete(
    world: &mut WorldState,
    buyer: ClubId,
    athlete_id: AthleteId,
) -> Result<MarketEvent, MarketError> {
    let buyer_club = world
        .clubs
        .get(buyer.index())
        .ok_or(MarketError::UnknownClub)?;
    if !world.is_nation_playable(buyer_club.nation_id) {
        return Err(MarketError::PlayableRestriction);
    }
    let athlete = world
        .athletes
        .get(athlete_id.index())
        .ok_or(MarketError::UnknownAthlete)?;
    let seller = athlete.club_id;
    if seller == buyer {
        return Err(MarketError::NotAtSeller);
    }
    let fee = estimate_market_value(athlete);
    execute_transfer(world, athlete_id, buyer, seller, fee)?;
    Ok(MarketEvent {
        kind: "transfer".into(),
        athlete_id: athlete_id.raw(),
        from_club: Some(seller.raw()),
        to_club: Some(buyer.raw()),
        fee,
    })
}

/// Simple AI window: each club tries one buy of a cheaper athlete in-nation.
pub fn run_transfer_window(
    world: &mut WorldState,
    rng: &mut Rng,
    max_deals: usize,
) -> Vec<MarketEvent> {
    let mut events = Vec::new();
    let club_ids: Vec<_> = world.clubs.iter().map(|c| c.id).collect();
    for buyer in club_ids {
        if events.len() >= max_deals {
            break;
        }
        let buyer_nation = world.clubs[buyer.index()].nation_id;
        let budget = world.clubs[buyer.index()].balance;
        // Pick a random athlete not at this club, same nation, affordable.
        let candidates: Vec<_> = world
            .athletes
            .iter()
            .filter(|a| a.club_id != buyer)
            .filter(|a| {
                world
                    .clubs
                    .get(a.club_id.index())
                    .is_some_and(|c| c.nation_id == buyer_nation)
            })
            .filter(|a| i64::from(estimate_market_value(a)) <= budget)
            .map(|a| a.id)
            .collect();
        if candidates.is_empty() {
            continue;
        }
        let pick = (rng.next_f64() * candidates.len() as f64).floor() as usize;
        let athlete_id = candidates[pick.min(candidates.len() - 1)];
        let seller = world.athletes[athlete_id.index()].club_id;
        let fee = estimate_market_value(&world.athletes[athlete_id.index()]);
        if execute_transfer(world, athlete_id, buyer, seller, fee).is_ok() {
            events.push(MarketEvent {
                kind: "transfer".into(),
                athlete_id: athlete_id.raw(),
                from_club: Some(seller.raw()),
                to_club: Some(buyer.raw()),
                fee,
            });
        }
    }
    events
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pack::world_from_pack_value;
    use serde_json::json;
    use stadion_core::AthleteId;

    #[test]
    fn transfer_moves_athlete_and_money() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "A", "reputation": 6000, "balance": 200000 },
                { "id": "b", "name": "B", "reputation": 5000, "balance": 50000 }
            ],
            "athletes": [
                { "id": "b1", "teamId": "b", "currentAbility": 12, "potentialAbility": 14,
                  "attributes": { "finishing": 12, "shooting": 11, "passing": 10, "tackling": 9, "positioning": 10, "pace": 11, "stamina": 12 } }
            ],
            "competitions": [{
                "id": "league", "format": "league_round_robin", "legs": 1, "tier": 1,
                "teamIds": ["a", "b"]
            }]
        });
        let mut world = world_from_pack_value(pack, 1, 2026).unwrap();
        world.set_managed_club(ClubId::from_raw(0));
        let fee_before = world.clubs[0].balance;
        let ev = buy_athlete(&mut world, ClubId::from_raw(0), AthleteId::from_raw(0)).unwrap();
        assert_eq!(world.athletes[0].club_id.raw(), 0);
        assert!(world.clubs[0].balance < fee_before);
        assert!(ev.fee >= 5_000);
    }
}
