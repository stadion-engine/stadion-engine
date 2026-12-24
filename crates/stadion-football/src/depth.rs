//! Loading depth for playable and view-only nations.

use crate::world::{Competition, WorldState};
use stadion_core::{ClubId, NationId};

pub fn nation_slug(world: &WorldState, nation: NationId) -> Option<&str> {
    world.nation_slugs.get(nation.index()).map(String::as_str)
}

pub fn nation_is_playable(world: &WorldState, nation: NationId) -> bool {
    world.playable_nation_ids.is_empty() || world.is_nation_playable(nation)
}

pub fn club_is_playable(world: &WorldState, club: ClubId) -> bool {
    world
        .clubs
        .get(club.index())
        .is_some_and(|club| nation_is_playable(world, club.nation_id))
}

pub fn is_regional_pyramid(pyramid_id: &str) -> bool {
    let pyramid = pyramid_id.trim().to_ascii_lowercase();
    pyramid.starts_with("region:") || pyramid.starts_with("local:")
}

pub fn is_continental_pyramid(pyramid_id: &str) -> bool {
    pyramid_id
        .trim()
        .to_ascii_lowercase()
        .starts_with("continental:")
}

pub fn is_world_pyramid(pyramid_id: &str) -> bool {
    crate::world_competitions::is_world_pyramid(pyramid_id)
}

/// View-only nations keep the top division and domestic cups.
pub fn view_only_catalog_competition(format: &str, tier: u8, pyramid_id: &str) -> bool {
    if is_regional_pyramid(pyramid_id) {
        return false;
    }
    if crate::world::format_is_league(format) {
        return tier <= 1;
    }
    true
}

/// The first season has no previous champions, so its super cups are not played.
pub fn is_first_season(world: &WorldState) -> bool {
    !world
        .honours
        .iter()
        .any(|row| row.season_year < world.season_year)
        && !world
            .season_archives
            .iter()
            .any(|archive| archive.season_year < world.season_year)
}

pub fn super_cup_skipped(world: &WorldState, comp: &Competition) -> bool {
    comp.format == "super_cup" && is_first_season(world)
}

pub fn competition_visible(world: &WorldState, comp: &Competition) -> bool {
    if super_cup_skipped(world, comp) {
        return false;
    }
    if is_continental_pyramid(&comp.pyramid_id) || is_world_pyramid(&comp.pyramid_id) {
        return true;
    }
    if let Some(nation) = comp.nation_id {
        if nation_is_playable(world, nation) {
            return true;
        }
        return view_only_catalog_competition(&comp.format, comp.tier, &comp.pyramid_id);
    }
    if comp.club_ids.is_empty() {
        return true;
    }
    comp.club_ids
        .iter()
        .any(|club| club_is_playable(world, *club))
        || comp.pyramid_id.starts_with("continental:")
        || is_world_pyramid(&comp.pyramid_id)
}

/// Clubs that appear in at least one visible competition, computed once for list views.
pub fn visible_club_ids(world: &WorldState) -> std::collections::HashSet<ClubId> {
    let mut visible = std::collections::HashSet::new();
    for club in &world.clubs {
        if club_is_playable(world, club.id) {
            visible.insert(club.id);
        }
    }
    for comp in &world.competitions {
        if competition_visible(world, comp) {
            visible.extend(comp.club_ids.iter().copied());
        }
    }
    visible
}

/// Add missing lower divisions and squads when a view-only nation becomes playable.
pub fn expand_playable_nations(world: &mut WorldState) {
    let playable: Vec<String> = world
        .playable_nation_ids
        .iter()
        .filter_map(|id| nation_slug(world, *id).map(str::to_string))
        .collect();
    if playable.is_empty() {
        return;
    }
    crate::universe::append_full_depth(world, &playable);
}
