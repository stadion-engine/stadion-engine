//! Transfer market helpers and AI window (subset of `market-ai.ts`).

use crate::progression::athlete_age_years;
use crate::world::{Athlete, MarketEventRecord, WorldState};
use serde::{Deserialize, Serialize};
use stadion_core::{AthleteId, ClubId, Rng};
use thiserror::Error;

pub const MARKET_VALUE_PER_ABILITY: u32 = 4_000;
pub const MARKET_VALUE_PER_UPSIDE: u32 = 1_500;
/// Match TS `MIN_SQUAD_FOR_SALE`.
pub const MIN_SQUAD_FOR_SALE: usize = 14;
/// Largest squad a club may reach through the automatic transfer window.
pub const MAX_SQUAD_FOR_PURCHASE: usize = 25;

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
    #[error("seller squad too small")]
    SquadTooSmall,
    #[error("no buyer can afford fee")]
    NoBuyer,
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

fn club_slug(world: &WorldState, id: ClubId) -> String {
    world
        .club_slugs
        .get(id.index())
        .cloned()
        .unwrap_or_else(|| id.to_string())
}

fn club_name(world: &WorldState, id: ClubId) -> String {
    world
        .clubs
        .get(id.index())
        .map(|c| c.name.clone())
        .unwrap_or_else(|| club_slug(world, id))
}

fn athlete_slug(world: &WorldState, id: AthleteId) -> String {
    world
        .athlete_slugs
        .get(id.index())
        .cloned()
        .unwrap_or_else(|| id.to_string())
}

fn push_transfer_event(
    world: &mut WorldState,
    athlete_id: AthleteId,
    seller: ClubId,
    buyer: ClubId,
    fee: u32,
) {
    let athlete_name = world
        .athletes
        .get(athlete_id.index())
        .map(|a| a.name.clone())
        .unwrap_or_else(|| athlete_slug(world, athlete_id));
    let athlete_id_slug = athlete_slug(world, athlete_id);
    let from_id = club_slug(world, seller);
    let to_id = club_slug(world, buyer);
    let from_name = club_name(world, seller);
    let to_name = club_name(world, buyer);
    let wage = world
        .athletes
        .get(athlete_id.index())
        .map(|a| a.wage)
        .unwrap_or(0);
    let detail = format!("{to_name} signed {athlete_name} from {from_name} for {fee}");
    world.market_events.push(MarketEventRecord {
        kind: "transfer".into(),
        athlete_id: athlete_id_slug,
        athlete_name,
        from_id: Some(from_id),
        to_id: Some(to_id),
        from_name: Some(from_name),
        to_name: Some(to_name),
        fee,
        wage: Some(wage),
        detail,
    });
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

fn squad_size(world: &WorldState, club: ClubId) -> usize {
    world.athletes.iter().filter(|a| a.club_id == club).count()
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
    push_transfer_event(world, athlete_id, seller, buyer, fee);
    Ok(MarketEvent {
        kind: "transfer".into(),
        athlete_id: athlete_id.raw(),
        from_club: Some(seller.raw()),
        to_club: Some(buyer.raw()),
        fee,
    })
}

/// Human-initiated sell: richest other club that can afford the fee.
pub fn sell_athlete(
    world: &mut WorldState,
    seller: ClubId,
    athlete_id: AthleteId,
) -> Result<MarketEvent, MarketError> {
    let seller_club = world
        .clubs
        .get(seller.index())
        .ok_or(MarketError::UnknownClub)?;
    if !world.is_nation_playable(seller_club.nation_id) {
        return Err(MarketError::PlayableRestriction);
    }
    let athlete = world
        .athletes
        .get(athlete_id.index())
        .ok_or(MarketError::UnknownAthlete)?;
    if athlete.club_id != seller {
        return Err(MarketError::NotAtSeller);
    }
    if squad_size(world, seller) <= MIN_SQUAD_FOR_SALE {
        return Err(MarketError::SquadTooSmall);
    }
    let fee = estimate_market_value(athlete);
    let mut buyers: Vec<_> = world
        .clubs
        .iter()
        .filter(|c| c.id != seller)
        .filter(|c| c.balance >= i64::from(fee))
        .map(|c| (c.id, c.balance))
        .collect();
    buyers.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.raw().cmp(&b.0.raw())));
    let buyer = buyers
        .first()
        .map(|(id, _)| *id)
        .ok_or(MarketError::NoBuyer)?;
    execute_transfer(world, athlete_id, buyer, seller, fee)?;
    push_transfer_event(world, athlete_id, seller, buyer, fee);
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
    let mut club_ids: Vec<_> = world.clubs.iter().map(|c| c.id).collect();
    // Vary the buyer order so clubs later in the catalog also get to buy.
    for index in (1..club_ids.len()).rev() {
        let other = (rng.next_f64() * (index + 1) as f64).floor() as usize;
        club_ids.swap(index, other.min(index));
    }

    let mut athletes_by_nation: std::collections::HashMap<u32, Vec<usize>> =
        std::collections::HashMap::new();
    for (index, athlete) in world.athletes.iter().enumerate() {
        if let Some(club) = world.clubs.get(athlete.club_id.index()) {
            athletes_by_nation
                .entry(club.nation_id.raw())
                .or_default()
                .push(index);
        }
    }

    let mut sizes = vec![0_usize; world.clubs.len()];
    for athlete in &world.athletes {
        if let Some(size) = sizes.get_mut(athlete.club_id.index()) {
            *size += 1;
        }
    }

    for buyer in club_ids {
        if events.len() >= max_deals {
            break;
        }
        if sizes.get(buyer.index()).copied().unwrap_or(0) >= MAX_SQUAD_FOR_PURCHASE {
            continue;
        }
        let buyer_nation = world.clubs[buyer.index()].nation_id;
        let budget = world.clubs[buyer.index()].balance;
        let candidates: Vec<_> = athletes_by_nation
            .get(&buyer_nation.raw())
            .into_iter()
            .flatten()
            .map(|&index| &world.athletes[index])
            .filter(|a| a.club_id != buyer)
            .filter(|a| {
                world
                    .clubs
                    .get(a.club_id.index())
                    .is_some_and(|c| c.nation_id == buyer_nation)
            })
            .filter(|a| {
                sizes
                    .get(a.club_id.index())
                    .is_some_and(|size| size.saturating_sub(1) > MIN_SQUAD_FOR_SALE)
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
            if let Some(size) = sizes.get_mut(seller.index()) {
                *size = size.saturating_sub(1);
            }
            if let Some(size) = sizes.get_mut(buyer.index()) {
                *size += 1;
            }
            push_transfer_event(world, athlete_id, seller, buyer, fee);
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

    fn two_club_pack() -> serde_json::Value {
        json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "A", "reputation": 6000, "balance": 2_000_000 },
                { "id": "b", "name": "B", "reputation": 5000, "balance": 50_000 }
            ],
            "athletes": [
                { "id": "b1", "teamId": "b", "name": "Buyer Target", "currentAbility": 12, "potentialAbility": 14,
                  "attributes": { "finishing": 12, "shooting": 11, "passing": 10, "tackling": 9, "positioning": 10, "pace": 11, "stamina": 12 } }
            ],
            "competitions": [{
                "id": "league", "format": "league_round_robin", "legs": 1, "tier": 1,
                "teamIds": ["a", "b"]
            }]
        })
    }

    #[test]
    fn transfer_moves_athlete_and_money() {
        let mut world = world_from_pack_value(two_club_pack(), 1, 2026).unwrap();
        world.set_managed_club(ClubId::from_raw(0));
        let fee_before = world.clubs[0].balance;
        let ev = buy_athlete(&mut world, ClubId::from_raw(0), AthleteId::from_raw(0)).unwrap();
        assert_eq!(world.athletes[0].club_id.raw(), 0);
        assert!(world.clubs[0].balance < fee_before);
        assert!(ev.fee >= 5_000);
        assert_eq!(world.market_events.len(), 1);
        assert_eq!(world.market_events[0].kind, "transfer");
    }

    fn many_clubs() -> WorldState {
        let mut teams = Vec::new();
        let mut athletes = Vec::new();
        let mut ids = Vec::new();
        for club in 0..40 {
            let id = format!("c{club}");
            teams.push(json!({
                "id": id,
                "name": format!("Club {club}"),
                "reputation": 5000,
                "balance": 50_000_000
            }));
            ids.push(id.clone());
            for player in 0..18 {
                athletes.push(json!({
                    "id": format!("c{club}_p{player}"),
                    "teamId": id,
                    "name": format!("Player {club}-{player}"),
                    "currentAbility": 10,
                    "potentialAbility": 12,
                    "attributes": { "finishing": 10, "shooting": 10, "passing": 10, "tackling": 10, "positioning": 10, "pace": 10, "stamina": 10 }
                }));
            }
        }
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": teams,
            "athletes": athletes,
            "competitions": [{
                "id": "league", "format": "league_round_robin", "legs": 1, "tier": 1,
                "teamIds": ids
            }]
        });
        world_from_pack_value(pack, 1, 2026).unwrap()
    }

    fn sizes(world: &WorldState) -> Vec<usize> {
        let mut counts = vec![0; world.clubs.len()];
        for athlete in &world.athletes {
            counts[athlete.club_id.index()] += 1;
        }
        counts
    }

    #[test]
    fn automatic_window_keeps_sellers_above_the_minimum() {
        let mut world = many_clubs();
        for season in 0..80 {
            run_transfer_window(&mut world, &mut Rng::new(season), 24);
            for size in sizes(&world) {
                assert!(size > MIN_SQUAD_FOR_SALE, "seller squad fell to {size}");
                assert!(size <= MAX_SQUAD_FOR_PURCHASE, "buyer squad grew to {size}");
            }
        }
    }

    #[test]
    fn automatic_window_lets_clubs_late_in_the_catalog_buy() {
        let mut buyers = std::collections::HashSet::new();
        for season in 0..20 {
            let mut world = many_clubs();
            for event in run_transfer_window(&mut world, &mut Rng::new(100 + season), 24) {
                buyers.insert(event.to_club.unwrap());
            }
        }
        assert!(buyers.iter().any(|club| *club >= 24), "buyers: {buyers:?}");
        assert!(buyers.len() > 24, "buyers: {}", buyers.len());
    }

    #[test]
    fn sell_finds_richest_buyer() {
        let mut pack = two_club_pack();
        // Pad seller squad past MIN_SQUAD_FOR_SALE and give seller the athlete.
        let athletes = pack["athletes"].as_array_mut().unwrap();
        athletes.clear();
        for i in 0..16 {
            athletes.push(json!({
                "id": format!("a{i}"),
                "teamId": "a",
                "name": format!("Player {i}"),
                "currentAbility": 10,
                "potentialAbility": 12,
                "attributes": { "finishing": 10, "shooting": 10, "passing": 10, "tackling": 10, "positioning": 10, "pace": 10, "stamina": 10 }
            }));
        }
        // Rich rival.
        pack["teams"][1]["balance"] = json!(5_000_000);
        let mut world = world_from_pack_value(pack, 1, 2026).unwrap();
        world.set_managed_club(ClubId::from_raw(0));
        let before = world.clubs[0].balance;
        let ev = sell_athlete(&mut world, ClubId::from_raw(0), AthleteId::from_raw(0)).unwrap();
        assert_eq!(world.athletes[0].club_id.raw(), 1);
        assert!(world.clubs[0].balance > before);
        assert_eq!(ev.to_club, Some(1));
    }
}
