//! Continental club competitions built from the clubs of the national leagues.

use crate::world::{Competition, CompetitionPhase, Fixture, StandingRow, WorldState};
use stadion_core::{ClubId, CompetitionId, FixtureId};

struct ContinentalDef {
    code: &'static str,
    id: &'static str,
    name: &'static str,
    countries: &'static [&'static str],
    total_teams: usize,
    group_count: u8,
    teams_per_group: u8,
    advance_per_group: u8,
    legs: u8,
    start_month: u8,
    end_month: u8,
    /// 1 is the main competition; 2 and 3 are the lower continental levels.
    level: u8,
}

const DEFS: &[ContinentalDef] = &[
    ContinentalDef {
        code: "SA",
        id: "sa_continental_cup",
        name: "Copa Continental da América do Sul",
        countries: &[
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ],
        // Main South American competition: 32 clubs in 8 groups of 4.
        total_teams: 32,
        group_count: 8,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 2,
        start_month: 3,
        end_month: 11,
        level: 1,
    },
    ContinentalDef {
        code: "SA",
        id: "sa_club_cup",
        name: "Copa de Clubes da América do Sul",
        countries: &[
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ],
        // Second South American level: 32 clubs in 8 groups of 4.
        total_teams: 32,
        group_count: 8,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 2,
        start_month: 3,
        end_month: 11,
        level: 2,
    },
    ContinentalDef {
        code: "EU",
        id: "eu_continental_cup",
        name: "Copa Continental da Europa",
        countries: &[
            "ALB", "GER", "AND", "ARM", "AUT", "AZE", "BEL", "BIH", "BLR", "BUL", "CYP", "CRO",
            "CZE", "DEN", "SCO", "SVK", "SVN", "ESP", "EST", "FIN", "FRA", "WAL", "GEO", "GRE",
            "HUN", "ENG", "IRL", "NIR", "ISL", "ITA", "KOS", "LVA", "LIE", "LTU", "LUX", "MKD",
            "MLT", "MDA", "MCO", "MNE", "NED", "NOR", "POL", "POR", "ROU", "RUS", "SMR", "SRB",
            "SWE", "SUI", "TUR", "UKR",
        ],
        // League phase like the current European champions competition:
        // 36 clubs in one table, eight matches each.
        total_teams: 36,
        group_count: 0,
        teams_per_group: 0,
        advance_per_group: 0,
        legs: 1,
        start_month: 9,
        end_month: 5,
        level: 1,
    },
    ContinentalDef {
        code: "EU",
        id: "eu_club_cup",
        name: "Copa de Clubes da Europa",
        countries: &[
            "ALB", "GER", "AND", "ARM", "AUT", "AZE", "BEL", "BIH", "BLR", "BUL", "CYP", "CRO",
            "CZE", "DEN", "SCO", "SVK", "SVN", "ESP", "EST", "FIN", "FRA", "WAL", "GEO", "GRE",
            "HUN", "ENG", "IRL", "NIR", "ISL", "ITA", "KOS", "LVA", "LIE", "LTU", "LUX", "MKD",
            "MLT", "MDA", "MCO", "MNE", "NED", "NOR", "POL", "POR", "ROU", "RUS", "SMR", "SRB",
            "SWE", "SUI", "TUR", "UKR",
        ],
        // Second European level: 36 clubs in one league phase, eight matches each.
        total_teams: 36,
        group_count: 0,
        teams_per_group: 0,
        advance_per_group: 0,
        legs: 1,
        start_month: 9,
        end_month: 5,
        level: 2,
    },
    ContinentalDef {
        code: "EU",
        id: "eu_continental_trophy",
        name: "Troféu Continental da Europa",
        countries: &[
            "ALB", "GER", "AND", "ARM", "AUT", "AZE", "BEL", "BIH", "BLR", "BUL", "CYP", "CRO",
            "CZE", "DEN", "SCO", "SVK", "SVN", "ESP", "EST", "FIN", "FRA", "WAL", "GEO", "GRE",
            "HUN", "ENG", "IRL", "NIR", "ISL", "ITA", "KOS", "LVA", "LIE", "LTU", "LUX", "MKD",
            "MLT", "MDA", "MCO", "MNE", "NED", "NOR", "POL", "POR", "ROU", "RUS", "SMR", "SRB",
            "SWE", "SUI", "TUR", "UKR",
        ],
        // Third European level: 36 clubs in one league phase, six matches each.
        total_teams: 36,
        group_count: 0,
        teams_per_group: 0,
        advance_per_group: 0,
        legs: 1,
        start_month: 9,
        end_month: 5,
        level: 3,
    },
    ContinentalDef {
        code: "NA",
        id: "na_continental_cup",
        name: "Copa Continental da América do Norte",
        countries: &[
            "ATG", "BAH", "BRB", "BLZ", "CAN", "CRC", "CUB", "DMA", "DOM", "SLV", "GRN", "GUA",
            "HAI", "HON", "JAM", "MEX", "NCA", "PAN", "SKN", "LCA", "TRI", "USA", "VIN", "CUW",
            "PUR", "BER", "CAY", "ARU", "AIA", "MSR", "TCA",
        ],
        // Direct knockout with 27 clubs: 22 play the first round and 5 have a bye.
        total_teams: 27,
        group_count: 0,
        teams_per_group: 0,
        advance_per_group: 0,
        legs: 2,
        start_month: 2,
        end_month: 5,
        level: 1,
    },
    ContinentalDef {
        code: "NA",
        id: "na_subreg_north_cup",
        name: "Copa Sub-regional do Norte",
        countries: &[
            "ATG", "BAH", "BRB", "BLZ", "CAN", "CRC", "CUB", "DMA", "DOM", "SLV", "GRN", "GUA",
            "HAI", "HON", "JAM", "MEX", "NCA", "PAN", "SKN", "LCA", "TRI", "USA", "VIN", "CUW",
            "PUR", "BER", "CAY", "ARU", "AIA", "MSR", "TCA",
        ],
        total_teams: 16,
        group_count: 4,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 1,
        start_month: 7,
        end_month: 12,
        level: 2,
    },
    ContinentalDef {
        code: "NA",
        id: "na_subreg_central_cup",
        name: "Copa Sub-regional Central",
        countries: &[
            "ATG", "BAH", "BRB", "BLZ", "CAN", "CRC", "CUB", "DMA", "DOM", "SLV", "GRN", "GUA",
            "HAI", "HON", "JAM", "MEX", "NCA", "PAN", "SKN", "LCA", "TRI", "USA", "VIN", "CUW",
            "PUR", "BER", "CAY", "ARU", "AIA", "MSR", "TCA",
        ],
        total_teams: 20,
        group_count: 4,
        teams_per_group: 5,
        advance_per_group: 2,
        legs: 1,
        start_month: 7,
        end_month: 12,
        level: 2,
    },
    ContinentalDef {
        code: "NA",
        id: "na_subreg_caribbean_cup",
        name: "Copa Sub-regional do Caribe",
        countries: &[
            "ATG", "BAH", "BRB", "BLZ", "CAN", "CRC", "CUB", "DMA", "DOM", "SLV", "GRN", "GUA",
            "HAI", "HON", "JAM", "MEX", "NCA", "PAN", "SKN", "LCA", "TRI", "USA", "VIN", "CUW",
            "PUR", "BER", "CAY", "ARU", "AIA", "MSR", "TCA",
        ],
        total_teams: 10,
        group_count: 2,
        teams_per_group: 5,
        advance_per_group: 2,
        legs: 1,
        start_month: 7,
        end_month: 12,
        level: 2,
    },
    ContinentalDef {
        code: "NA",
        id: "na_subreg_caribbean_shield",
        name: "Escudo Sub-regional do Caribe",
        countries: &[
            "ATG", "BAH", "BRB", "BLZ", "CAN", "CRC", "CUB", "DMA", "DOM", "SLV", "GRN", "GUA",
            "HAI", "HON", "JAM", "MEX", "NCA", "PAN", "SKN", "LCA", "TRI", "USA", "VIN", "CUW",
            "PUR", "BER", "CAY", "ARU", "AIA", "MSR", "TCA",
        ],
        total_teams: 16,
        group_count: 4,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 1,
        start_month: 7,
        end_month: 12,
        level: 3,
    },
    ContinentalDef {
        code: "AS",
        id: "as_continental_cup",
        name: "Copa Continental da Ásia",
        countries: &[
            "AFG", "KSA", "BHR", "BAN", "BRU", "BTN", "CAM", "QAT", "KAZ", "CHN", "SGP", "KOR",
            "PRK", "PHI", "YEM", "IND", "IDN", "IRN", "IRQ", "ISR", "JPN", "JOR", "KUW", "LAO",
            "LBN", "MAS", "MDV", "MYA", "MNG", "NEP", "OMA", "PAK", "PLE", "KGZ", "SYR", "SRI",
            "THA", "TPE", "TJK", "TLS", "TKM", "UAE", "UZB", "VIE",
        ],
        // Two regional league stages of 12 clubs, eight matches each.
        total_teams: 24,
        group_count: 2,
        teams_per_group: 12,
        advance_per_group: 8,
        legs: 1,
        start_month: 9,
        end_month: 5,
        level: 1,
    },
    ContinentalDef {
        code: "AS",
        id: "as_club_cup",
        name: "Copa de Clubes da Ásia",
        countries: &[
            "AFG", "KSA", "BHR", "BAN", "BRU", "BTN", "CAM", "QAT", "KAZ", "CHN", "SGP", "KOR",
            "PRK", "PHI", "YEM", "IND", "IDN", "IRN", "IRQ", "ISR", "JPN", "JOR", "KUW", "LAO",
            "LBN", "MAS", "MDV", "MYA", "MNG", "NEP", "OMA", "PAK", "PLE", "KGZ", "SYR", "SRI",
            "THA", "TPE", "TJK", "TLS", "TKM", "UAE", "UZB", "VIE",
        ],
        // Second Asian level: 32 clubs in 8 groups of 4, home and away.
        total_teams: 32,
        group_count: 8,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 2,
        start_month: 9,
        end_month: 5,
        level: 2,
    },
    ContinentalDef {
        code: "AS",
        id: "as_continental_trophy",
        name: "Troféu Continental da Ásia",
        countries: &[
            "AFG", "KSA", "BHR", "BAN", "BRU", "BTN", "CAM", "QAT", "KAZ", "CHN", "SGP", "KOR",
            "PRK", "PHI", "YEM", "IND", "IDN", "IRN", "IRQ", "ISR", "JPN", "JOR", "KUW", "LAO",
            "LBN", "MAS", "MDV", "MYA", "MNG", "NEP", "OMA", "PAK", "PLE", "KGZ", "SYR", "SRI",
            "THA", "TPE", "TJK", "TLS", "TKM", "UAE", "UZB", "VIE",
        ],
        // Third Asian level: 20 clubs, 1 group of 4 and 2 groups of 3 in each zone.
        total_teams: 20,
        group_count: 6,
        teams_per_group: 4,
        advance_per_group: 1,
        legs: 1,
        start_month: 9,
        end_month: 5,
        level: 3,
    },
    ContinentalDef {
        code: "AF",
        id: "af_continental_cup",
        name: "Copa Continental da África",
        countries: &[
            "RSA", "ANG", "ALG", "BEN", "BOT", "BFA", "BDI", "CPV", "CMR", "CHA", "COM", "CGO",
            "CIV", "DJI", "EGY", "EQG", "ERI", "SWZ", "ETH", "GAB", "GAM", "GHA", "GUI", "GNB",
            "LES", "LBR", "LBY", "MAD", "MWI", "MLI", "MAR", "MTN", "MRI", "MOZ", "NAM", "NIG",
            "NGA", "KEN", "CAF", "COD", "RWA", "STP", "SEN", "SLE", "SEY", "SOM", "SUD", "SSD",
            "TAN", "TOG", "TUN", "UGA", "ZAM", "ZIM",
        ],
        total_teams: 16,
        group_count: 4,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 2,
        start_month: 9,
        end_month: 5,
        level: 1,
    },
    ContinentalDef {
        code: "AF",
        id: "af_club_cup",
        name: "Copa de Clubes da África",
        countries: &[
            "RSA", "ANG", "ALG", "BEN", "BOT", "BFA", "BDI", "CPV", "CMR", "CHA", "COM", "CGO",
            "CIV", "DJI", "EGY", "EQG", "ERI", "SWZ", "ETH", "GAB", "GAM", "GHA", "GUI", "GNB",
            "LES", "LBR", "LBY", "MAD", "MWI", "MLI", "MAR", "MTN", "MRI", "MOZ", "NAM", "NIG",
            "NGA", "KEN", "CAF", "COD", "RWA", "STP", "SEN", "SLE", "SEY", "SOM", "SUD", "SSD",
            "TAN", "TOG", "TUN", "UGA", "ZAM", "ZIM",
        ],
        // Second African level: 16 clubs in 4 groups of 4, home and away.
        total_teams: 16,
        group_count: 4,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 2,
        start_month: 9,
        end_month: 5,
        level: 2,
    },
    ContinentalDef {
        code: "OC",
        id: "oc_continental_cup",
        name: "Copa Continental da Oceania",
        countries: &[
            "AUS", "NZL", "NCL", "FIJ", "TAH", "PNG", "SOL", "VAN", "SAM", "TGA", "KIR",
        ],
        // Eight clubs in two groups of four, then semi-finals and the final, all played
        // in the block of the tournament, from April to May.
        total_teams: 8,
        group_count: 2,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 1,
        start_month: 4,
        end_month: 5,
        level: 1,
    },
];

/// Level of a continental competition inside its continent: 1 is the main competition.
pub(crate) fn continental_level(slug: &str) -> u8 {
    DEFS.iter()
        .find(|def| def.id == slug)
        .map(|def| def.level)
        .unwrap_or(1)
}

fn definitions(code: &str) -> impl Iterator<Item = &'static ContinentalDef> {
    let code = code.trim().to_string();
    DEFS.iter()
        .filter(move |def| def.code.eq_ignore_ascii_case(&code))
}

fn nation_index(world: &WorldState, code: &str) -> Option<usize> {
    world
        .nation_slugs
        .iter()
        .position(|slug| slug.eq_ignore_ascii_case(code))
}

fn top_division(world: &WorldState, nation: usize) -> Option<&Competition> {
    world
        .competitions
        .iter()
        .filter(|comp| {
            comp.parent_slug.is_empty()
                && comp.nation_id.is_some_and(|id| id.index() == nation)
                && crate::world::format_is_league(&comp.format)
                && comp.tier <= 1
                && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
        })
        .min_by_key(|comp| comp.tier)
}

fn ranked_clubs(world: &WorldState, league: &Competition, use_table: bool) -> Vec<ClubId> {
    if use_table {
        if let Some(rows) = world.standings(league.id) {
            if rows.iter().any(|row| row.played > 0) {
                let mut rows: Vec<&StandingRow> = rows.iter().collect();
                rows.sort_by(|left, right| {
                    right
                        .points
                        .cmp(&left.points)
                        .then_with(|| {
                            (i32::from(right.goals_for) - i32::from(right.goals_against))
                                .cmp(&(i32::from(left.goals_for) - i32::from(left.goals_against)))
                        })
                        .then(right.goals_for.cmp(&left.goals_for))
                });
                return rows.into_iter().map(|row| row.club_id).collect();
            }
        }
    }
    let mut clubs = league.club_ids.clone();
    clubs.sort_by(|left, right| {
        let left_rep = world
            .clubs
            .get(left.index())
            .map(|club| club.reputation)
            .unwrap_or(0);
        let right_rep = world
            .clubs
            .get(right.index())
            .map(|club| club.reputation)
            .unwrap_or(0);
        right_rep.cmp(&left_rep).then(left.raw().cmp(&right.raw()))
    });
    clubs
}

fn league_weight(world: &WorldState, league: &Competition) -> u32 {
    let mut reps: Vec<u32> = league
        .club_ids
        .iter()
        .filter_map(|club| {
            world
                .clubs
                .get(club.index())
                .map(|club| u32::from(club.reputation))
        })
        .collect();
    reps.sort_unstable_by(|left, right| right.cmp(left));
    reps.into_iter().take(4).sum()
}

#[allow(dead_code)]
fn allocate_slots(
    world: &WorldState,
    leagues: &[(usize, &Competition)],
    total: usize,
) -> Vec<usize> {
    let count = leagues.len();
    if count == 0 {
        return Vec::new();
    }
    let mut slots = vec![0usize; count];
    if count >= total {
        let mut order: Vec<usize> = (0..count).collect();
        order.sort_by(|&left, &right| {
            league_weight(world, leagues[right].1)
                .cmp(&league_weight(world, leagues[left].1))
                .then(left.cmp(&right))
        });
        for index in order.into_iter().take(total) {
            slots[index] = 1;
        }
        return slots;
    }

    slots.fill(1);
    let mut remaining = total - count;
    let weights: Vec<u32> = leagues
        .iter()
        .map(|(_, league)| league_weight(world, league).max(1))
        .collect();
    while remaining > 0 {
        let mut best = None;
        let mut best_score = f64::MIN;
        for index in 0..count {
            let capacity = leagues[index].1.club_ids.len();
            if slots[index] >= capacity || slots[index] >= 4 {
                continue;
            }
            let score = f64::from(weights[index]) / (slots[index] as f64 + 1.0);
            if score > best_score {
                best_score = score;
                best = Some(index);
            }
        }
        let Some(index) = best else {
            break;
        };
        slots[index] += 1;
        remaining -= 1;
    }
    slots
}

fn competition_clubs(world: &WorldState, slug: &str) -> Vec<ClubId> {
    world
        .competition_slugs
        .iter()
        .position(|item| item == slug)
        .and_then(|index| {
            world
                .competitions
                .iter()
                .find(|comp| comp.id.raw() as usize == index)
        })
        .map(|comp| comp.club_ids.clone())
        .unwrap_or_default()
}

/// Clubs already entered in higher continental competitions of the same continent.
fn higher_level_clubs(world: &WorldState, def: &ContinentalDef) -> Vec<ClubId> {
    if matches!(
        def.id,
        "na_subreg_north_cup" | "na_subreg_central_cup" | "na_subreg_caribbean_cup"
    ) {
        return Vec::new();
    }
    let mut excluded = Vec::new();
    for higher in DEFS
        .iter()
        .filter(|other| other.code == def.code && other.level < def.level)
    {
        if def.id == "na_subreg_caribbean_shield" && higher.id != "na_subreg_caribbean_cup" {
            continue;
        }
        for club in competition_clubs(world, higher.id) {
            if !excluded.contains(&club) {
                excluded.push(club);
            }
        }
    }
    excluded
}

fn fill_qualifiers(
    world: &WorldState,
    def: &ContinentalDef,
    use_table: bool,
    excluded: &[ClubId],
    picked: &mut Vec<ClubId>,
) {
    if picked.len() >= def.total_teams {
        return;
    }
    let leagues: Vec<&Competition> = def
        .countries
        .iter()
        .filter_map(|code| nation_index(world, code))
        .filter_map(|nation| top_division(world, nation))
        .collect();
    let mut candidates = Vec::new();
    for league in leagues {
        for (position, club) in ranked_clubs(world, league, use_table)
            .into_iter()
            .enumerate()
        {
            if excluded.contains(&club) || picked.contains(&club) {
                continue;
            }
            let reputation = world
                .clubs
                .get(club.index())
                .map(|club| club.reputation)
                .unwrap_or(0);
            candidates.push((position, std::cmp::Reverse(reputation), club));
        }
    }
    candidates.sort();
    for (_, _, club) in candidates {
        if picked.len() >= def.total_teams {
            break;
        }
        if !picked.contains(&club) {
            picked.push(club);
        }
    }
}

fn qualifiers(
    world: &WorldState,
    def: &ContinentalDef,
    use_table: bool,
    excluded: &[ClubId],
    edition_year: u16,
) -> Vec<ClubId> {
    if let Some(clubs) = crate::na_feeders::starting_clubs(world, def.id, use_table, edition_year) {
        return clubs;
    }
    if let Some(clubs) = crate::preliminary::starting_clubs(
        world,
        def.id,
        def.code,
        def.level,
        edition_year,
        use_table,
        excluded,
    ) {
        return clubs;
    }
    let leagues: Vec<(usize, &Competition)> = def
        .countries
        .iter()
        .filter_map(|code| nation_index(world, code))
        .filter_map(|nation| top_division(world, nation).map(|league| (nation, league)))
        .collect();
    let slots = crate::coefficients::slots_for_leagues(
        world,
        def.code,
        def.level,
        &leagues,
        def.total_teams,
        excluded,
        edition_year,
    );
    let mut picked = Vec::new();
    for ((_, league), slots) in leagues.iter().zip(slots) {
        for club in ranked_clubs(world, league, use_table)
            .into_iter()
            .filter(|club| !excluded.contains(club))
            .take(slots)
        {
            if !picked.contains(&club) {
                picked.push(club);
            }
        }
    }
    if def.code == "EU" || def.level > 1 {
        picked.truncate(def.total_teams);
        fill_qualifiers(world, def, use_table, excluded, &mut picked);
    }
    picked
}

fn groups_phase(
    group_count: u8,
    teams_per_group: u8,
    advance_per_group: u8,
    two_legged: bool,
) -> CompetitionPhase {
    CompetitionPhase {
        name: "Fase de Grupos".into(),
        order: 1,
        format: "groups".into(),
        group_count,
        teams_per_group,
        advance_per_group,
        best_runners_up: 0,
        knockout_rounds: 0,
        two_legged,
        round_legs: Vec::new(),
        teams_qualify: u16::from(group_count) * u16::from(advance_per_group),
    }
}

fn phase_row(
    name: &str,
    order: u16,
    format: &str,
    teams_qualify: u16,
    knockout_rounds: u8,
    two_legged: bool,
    round_legs: Vec<u8>,
) -> CompetitionPhase {
    CompetitionPhase {
        name: name.into(),
        order,
        format: format.into(),
        group_count: 0,
        teams_per_group: 0,
        advance_per_group: 0,
        best_runners_up: 0,
        knockout_rounds,
        two_legged,
        round_legs,
        teams_qualify,
    }
}

fn phases(def: &ContinentalDef) -> Vec<CompetitionPhase> {
    if def.code == "EU" {
        // `knockout_rounds` stores how many matches each club plays in the league phase.
        // The third level plays six matches; the first two levels play eight.
        let matches = if def.level == 3 { 6 } else { 8 };
        return vec![
            phase_row(
                "Fase de Liga",
                1,
                "league_phase",
                24,
                matches,
                false,
                Vec::new(),
            ),
            phase_row("Repescagem", 2, "playoff_range", 8, 1, true, vec![2]),
            phase_row(
                "Mata-mata",
                3,
                "merge_knockout",
                1,
                4,
                true,
                vec![2, 2, 2, 1],
            ),
        ];
    }
    if def.id == "as_continental_trophy" {
        let mut groups = CompetitionPhase {
            name: "Fase de Grupos".into(),
            order: 1,
            format: "groups".into(),
            group_count: 6,
            teams_per_group: 4,
            advance_per_group: 1,
            // Each zone sends its three winners and the best runner-up to the quarter-finals.
            best_runners_up: 2,
            knockout_rounds: 0,
            two_legged: false,
            round_legs: Vec::new(),
            teams_qualify: 8,
        };
        groups.group_count = def.group_count;
        return vec![
            groups,
            phase_row("Mata-mata", 2, "knockout", 1, 3, true, vec![2, 2, 1]),
        ];
    }
    if def.id == "as_continental_cup" {
        let mut league = phase_row(
            "Fase de Liga",
            1,
            "regional_leagues",
            16,
            8,
            false,
            Vec::new(),
        );
        league.group_count = 2;
        league.teams_per_group = 12;
        league.advance_per_group = 8;
        return vec![
            league,
            phase_row("Mata-mata", 2, "knockout", 1, 4, true, vec![2, 1, 1, 1]),
        ];
    }
    if def.id == "na_continental_cup" {
        return vec![
            phase_row(
                "Primeira Rodada",
                1,
                "preliminary_knockout",
                11,
                1,
                true,
                vec![2],
            ),
            phase_row(
                "Mata-mata",
                2,
                "seeded_knockout",
                1,
                4,
                true,
                vec![2, 2, 2, 1],
            ),
        ];
    }
    if def.id == "na_subreg_north_cup" {
        return vec![
            groups_phase(4, 4, 2, false),
            phase_row("Quartas", 2, "knockout", 4, 1, true, vec![2]),
            phase_row("Semi", 3, "knockout", 2, 1, true, vec![2]),
            phase_row("Final", 4, "knockout", 1, 1, false, vec![1]),
            phase_row("Disputa de 3º", 5, "knockout", 1, 1, false, vec![1]),
        ];
    }
    if def.id == "na_subreg_central_cup" {
        return vec![
            groups_phase(4, 5, 2, false),
            phase_row("Quartas", 2, "knockout", 4, 1, true, vec![2]),
            phase_row("Semi", 3, "knockout", 2, 1, true, vec![2]),
            phase_row("Final", 4, "knockout", 1, 1, false, vec![1]),
            phase_row("Repescagem", 5, "knockout", 2, 1, true, vec![2]),
        ];
    }
    if def.id == "na_subreg_caribbean_cup" {
        return vec![
            groups_phase(2, 5, 2, false),
            phase_row("Semi", 2, "knockout", 2, 1, true, vec![2]),
            phase_row("Final", 3, "knockout", 1, 1, false, vec![1]),
            phase_row("Disputa de 3º", 4, "knockout", 1, 1, false, vec![1]),
        ];
    }
    if def.id == "na_subreg_caribbean_shield" {
        return vec![
            groups_phase(4, 4, 2, false),
            phase_row("Quartas", 2, "knockout", 4, 1, true, vec![2]),
            phase_row("Semi", 3, "knockout", 2, 1, true, vec![2]),
            phase_row("Final", 4, "knockout", 1, 1, false, vec![1]),
        ];
    }
    if def.code == "AF" {
        let advance = u16::from(def.group_count) * u16::from(def.advance_per_group);
        return vec![
            CompetitionPhase {
                name: "Fase de Grupos".into(),
                order: 1,
                format: "groups".into(),
                group_count: def.group_count,
                teams_per_group: def.teams_per_group,
                advance_per_group: def.advance_per_group,
                best_runners_up: 0,
                knockout_rounds: 0,
                two_legged: true,
                round_legs: Vec::new(),
                teams_qualify: advance,
            },
            phase_row("Mata-mata", 2, "knockout", 1, 3, true, vec![2, 2, 2]),
        ];
    }
    if def.group_count == 0 {
        return vec![CompetitionPhase {
            name: "Mata-mata".into(),
            order: 1,
            format: "knockout".into(),
            group_count: 0,
            teams_per_group: 0,
            advance_per_group: 0,
            best_runners_up: 0,
            knockout_rounds: 3,
            two_legged: def.legs > 1,
            round_legs: Vec::new(),
            teams_qualify: 1,
        }];
    }
    let advance = u16::from(def.group_count) * u16::from(def.advance_per_group);
    let mut knockout_rounds = 0_u8;
    let mut field = advance.max(2);
    while field >= 2 {
        knockout_rounds += 1;
        field /= 2;
    }
    let round_legs: Vec<u8> = (1..=knockout_rounds)
        .map(|round| {
            if round == knockout_rounds || def.legs <= 1 {
                1
            } else {
                2
            }
        })
        .collect();
    vec![
        CompetitionPhase {
            name: "Fase de Grupos".into(),
            order: 1,
            format: "groups".into(),
            group_count: def.group_count,
            teams_per_group: def.teams_per_group,
            advance_per_group: def.advance_per_group,
            best_runners_up: 0,
            knockout_rounds: 0,
            two_legged: def.legs > 1,
            round_legs: Vec::new(),
            teams_qualify: advance,
        },
        CompetitionPhase {
            name: "Mata-mata".into(),
            order: 2,
            format: "knockout".into(),
            group_count: 0,
            teams_per_group: 0,
            advance_per_group: 0,
            best_runners_up: 0,
            knockout_rounds,
            two_legged: def.legs > 1,
            round_legs,
            teams_qualify: 1,
        },
    ]
}

struct ContinentalSuperCup {
    code: &'static str,
    id: &'static str,
    name: &'static str,
    main: &'static str,
    secondary: &'static str,
    legs: u8,
    month: u8,
    day: u8,
}

const SUPER_CUPS: &[ContinentalSuperCup] = &[
    ContinentalSuperCup {
        code: "SA",
        id: "sa_continental_supercup",
        name: "Supercopa Continental da América do Sul",
        main: "sa_continental_cup",
        secondary: "sa_club_cup",
        legs: 1,
        month: 2,
        day: 18,
    },
    ContinentalSuperCup {
        code: "EU",
        id: "eu_continental_supercup",
        name: "Supercopa Continental da Europa",
        main: "eu_continental_cup",
        secondary: "eu_club_cup",
        legs: 1,
        month: 8,
        day: 12,
    },
    ContinentalSuperCup {
        code: "AS",
        id: "as_continental_supercup",
        name: "Supercopa Continental da Ásia",
        main: "as_continental_cup",
        secondary: "as_club_cup",
        legs: 1,
        month: 8,
        day: 15,
    },
    ContinentalSuperCup {
        code: "AF",
        id: "af_continental_supercup",
        name: "Supercopa Continental da África",
        main: "af_continental_cup",
        secondary: "af_club_cup",
        legs: 1,
        month: 9,
        day: 5,
    },
];

fn previous_champion(world: &WorldState, slug: &str, season_year: u16) -> Option<ClubId> {
    world
        .honours
        .iter()
        .filter(|honour| honour.season_year == season_year)
        .find(|honour| {
            world
                .competition_slugs
                .get(honour.competition_id.index())
                .is_some_and(|item| {
                    let base = item.split("__PHASE__").next().unwrap_or(item);
                    base == slug
                })
        })
        .map(|honour| honour.champion)
}

/// Season year of the super cup edition that the competition row currently holds.
fn super_cup_edition_year(world: &WorldState, def: &ContinentalSuperCup) -> u16 {
    world
        .carried_competitions
        .iter()
        .find(|item| item.slug == def.id)
        .map(|item| item.season_year)
        .or_else(|| {
            world
                .defined_editions
                .iter()
                .chain(world.postponed_editions.iter())
                .find(|(slug, _)| slug == def.id)
                .map(|(_, year)| *year)
        })
        .unwrap_or(world.season_year)
}

/// The two clubs of the super cup edition of `edition_year`: the champions that the
/// two main continental competitions recorded in the season before it.
///
/// The list is empty until both champions are recorded. No other club takes the
/// place of a champion.
fn continental_super_cup_clubs(
    world: &WorldState,
    def: &ContinentalSuperCup,
    edition_year: u16,
) -> Vec<ClubId> {
    let Some(previous) = edition_year.checked_sub(1) else {
        return Vec::new();
    };
    let (Some(main), Some(secondary)) = (
        previous_champion(world, def.main, previous),
        previous_champion(world, def.secondary, previous),
    ) else {
        return Vec::new();
    };
    if main == secondary {
        return Vec::new();
    }
    vec![main, secondary]
}

fn super_cup_def(slug: &str) -> Option<&'static ContinentalSuperCup> {
    SUPER_CUPS.iter().find(|def| def.id == slug)
}

/// Whether the clubs that play the edition of `edition_year` are already known.
/// Competitions that are not continental super cups always return true.
pub(crate) fn super_cup_entrants_known(world: &WorldState, slug: &str, edition_year: u16) -> bool {
    match super_cup_def(slug) {
        Some(def) => continental_super_cup_clubs(world, def, edition_year).len() == 2,
        None => true,
    }
}

/// Whether the edition of `edition_year` still waits for a champion: one of its two
/// source competitions of the season before is still being played.
pub(crate) fn super_cup_waits_for_champions(
    world: &WorldState,
    slug: &str,
    edition_year: u16,
) -> bool {
    let Some(def) = super_cup_def(slug) else {
        return false;
    };
    if continental_super_cup_clubs(world, def, edition_year).len() == 2 {
        return false;
    }
    let Some(previous) = edition_year.checked_sub(1) else {
        return false;
    };
    world.carried_competitions.iter().any(|item| {
        item.season_year == previous && (item.slug == def.main || item.slug == def.secondary)
    })
}

fn set_super_cup_clubs(world: &mut WorldState, def: &ContinentalSuperCup, edition_year: u16) {
    let Some(index) = world
        .competition_slugs
        .iter()
        .position(|slug| slug == def.id)
    else {
        return;
    };
    let clubs = continental_super_cup_clubs(world, def, edition_year);
    if let Some(comp) = world
        .competitions
        .iter_mut()
        .find(|comp| comp.id.raw() as usize == index)
    {
        comp.club_ids = clubs;
    }
}

/// Put the champions that play the edition of `edition_year` into the super cup `slug`.
/// Other competitions are left unchanged.
pub(crate) fn set_super_cup_entrants(world: &mut WorldState, slug: &str, edition_year: u16) {
    if let Some(def) = super_cup_def(slug) {
        set_super_cup_clubs(world, def, edition_year);
    }
}

fn add_continental_super_cups(world: &mut WorldState, codes: &[String]) {
    for def in SUPER_CUPS {
        if !codes
            .iter()
            .any(|code| code.trim().eq_ignore_ascii_case(def.code))
            || !world.competition_slugs.iter().any(|slug| slug == def.main)
            || !world
                .competition_slugs
                .iter()
                .any(|slug| slug == def.secondary)
        {
            continue;
        }
        if world.competition_slugs.iter().any(|slug| slug == def.id) {
            continue;
        }
        let Some(template) = world
            .competitions
            .iter()
            .find(|comp| {
                world
                    .competition_slugs
                    .get(comp.id.index())
                    .is_some_and(|slug| slug == def.main)
            })
            .cloned()
        else {
            continue;
        };
        let mut comp = template;
        comp.id = CompetitionId::from_raw(world.competitions.len() as u32);
        comp.nation_id = None;
        comp.tier = 1;
        comp.legs = def.legs;
        comp.club_ids = continental_super_cup_clubs(world, def, world.season_year);
        comp.name = def.name.into();
        comp.format = "super_cup".into();
        comp.phases = vec![phase_row(
            "Final",
            1,
            "knockout",
            1,
            1,
            def.legs > 1,
            vec![def.legs],
        )];
        comp.round_legs = vec![def.legs];
        comp.parent_slug.clear();
        comp.promotion_slots = 0;
        comp.relegation_slots = 0;
        comp.pyramid_id = format!("continental:{}", def.code);
        comp.start_month = def.month;
        comp.end_month = def.month;
        comp.start_day = def.day;
        comp.start_after.clear();
        comp.preferred_weekday = 3;
        comp.cup_draw = Default::default();
        world.competitions.push(comp);
        world.competition_slugs.push(def.id.into());
    }
}

/// Put the previous champions of the two main continental competitions into each continental super cup.
/// A super cup whose champions are not recorded yet is left without clubs.
pub fn refresh_continental_super_cups(world: &mut WorldState) {
    for def in SUPER_CUPS {
        let edition_year = super_cup_edition_year(world, def);
        set_super_cup_clubs(world, def, edition_year);
    }
    align_continental_super_cup_format(world);
}

/// Keep each continental super cup on the legs defined for its continent.
/// An unplayed edition is rebuilt when the save still has the previous fixture count.
pub fn align_continental_super_cup_format(world: &mut WorldState) {
    for def in SUPER_CUPS {
        align_one_super_cup(world, def);
    }
}

fn align_one_super_cup(world: &mut WorldState, def: &ContinentalSuperCup) {
    let Some(index) = world
        .competition_slugs
        .iter()
        .position(|slug| slug == def.id)
    else {
        return;
    };
    let Some(comp) = world
        .competitions
        .iter_mut()
        .find(|comp| comp.id.raw() as usize == index)
    else {
        return;
    };
    let competition_id = comp.id;
    let clubs = comp.club_ids.clone();
    comp.legs = def.legs;
    comp.round_legs = vec![def.legs];
    comp.phases = vec![phase_row(
        "Final",
        1,
        "knockout",
        1,
        1,
        def.legs > 1,
        vec![def.legs],
    )];

    let played = world
        .fixtures
        .iter()
        .any(|fixture| fixture.competition_id == competition_id && fixture.played);
    if played {
        return;
    }
    let current = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == competition_id)
        .count();
    let expected = if clubs.len() == 2 {
        usize::from(def.legs)
    } else {
        0
    };
    if current == expected {
        return;
    }
    // A single-match super cup keeps the opening fixture and its date.
    if expected == 1 && current > 1 {
        let keep = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id == competition_id)
            .min_by_key(|fixture| (fixture.day_index, fixture.id.raw()))
            .map(|fixture| fixture.id);
        if let Some(keep) = keep {
            world
                .fixtures
                .retain(|fixture| fixture.competition_id != competition_id || fixture.id == keep);
        }
        return;
    }
    world
        .fixtures
        .retain(|fixture| fixture.competition_id != competition_id);
    if clubs.len() != 2 {
        return;
    }
    let Some(comp) = world
        .competitions
        .iter()
        .find(|comp| comp.id == competition_id)
        .cloned()
    else {
        return;
    };
    let scheduled = crate::cup_draw::draw_cup_round(world, &comp, &clubs, 1);
    let created = scheduled.len();
    let mut serial = world
        .fixtures
        .iter()
        .map(|fixture| fixture.id.raw())
        .max()
        .unwrap_or(0)
        .saturating_add(1);
    for fixture in scheduled {
        world.fixtures.push(Fixture {
            id: FixtureId::from_raw(serial),
            competition_id,
            round: fixture.round,
            day_index: 0,
            home: fixture.home,
            away: fixture.away,
            played: false,
            home_goals: 0,
            away_goals: 0,
            home_pens: None,
            away_pens: None,
        });
        serial = serial.saturating_add(1);
    }
    if created > 0 && world.fixtures.len() >= created {
        let split = world.fixtures.len() - created;
        let (existing, new_fixtures) = world.fixtures.split_at_mut(split);
        crate::calendar::schedule_new_cup_fixtures_with_slugs(
            new_fixtures,
            existing,
            &world.competitions,
            &world.competition_slugs,
            world.season_year,
            world.seed,
            world.day_index,
            &crate::calendar::ScheduleConstraints::default(),
            &std::collections::HashMap::new(),
        );
    }
}

/// Continent code of the competition `slug`: its own continent when it is continental,
/// otherwise the continent of its nation.
fn continent_of_root(world: &WorldState, slug: &str) -> Option<String> {
    let index = world
        .competition_slugs
        .iter()
        .position(|item| item == slug)?;
    let comp = world
        .competitions
        .iter()
        .find(|comp| comp.id.raw() as usize == index)?;
    let pyramid = comp.pyramid_id.trim();
    if crate::depth::is_continental_pyramid(pyramid) {
        return pyramid
            .split_once(':')
            .map(|(_, code)| code.to_ascii_uppercase());
    }
    let nation = world.nation_slugs.get(comp.nation_id?.index())?;
    ["SA", "EU", "NA", "AS", "AF", "OC"]
        .into_iter()
        .find(|continent| {
            crate::continental_calendar::continent_countries(continent)
                .iter()
                .any(|code| code.eq_ignore_ascii_case(nation))
        })
        .map(str::to_string)
}

/// Recalculate the entrants of the continental competitions of the continents that
/// the competitions `roots` belong to. Other continents keep their entrants, so a
/// competition that finishes in one continent never changes another continent.
pub(crate) fn refresh_continental_entrants_for_roots(world: &mut WorldState, roots: &[String]) {
    let mut continents: Vec<String> = Vec::new();
    for root in roots {
        if let Some(continent) = continent_of_root(world, root) {
            if !continents.contains(&continent) {
                continents.push(continent);
            }
        }
    }
    if continents.is_empty() {
        return;
    }
    let edition_year = world
        .defined_editions
        .iter()
        .map(|(_, year)| *year)
        .max()
        .unwrap_or(world.season_year);
    refresh_qualifiers_where(
        world,
        |def| continents.iter().any(|code| code == def.code),
        edition_year,
    );
    for def in SUPER_CUPS {
        if continents.iter().any(|code| code == def.code) {
            let edition_year = super_cup_edition_year(world, def);
            set_super_cup_clubs(world, def, edition_year);
        }
    }
}

/// Higher levels of the same continent whose clubs a lower level must leave out.
pub(crate) fn higher_levels_ready(
    world: &WorldState,
    slug: &str,
    edition_year: u16,
    due: &[(String, u16, bool)],
) -> bool {
    let Some(def) = DEFS.iter().find(|def| def.id == slug) else {
        return true;
    };
    DEFS.iter()
        .filter(|other| other.code == def.code && other.level < def.level)
        .all(|higher| {
            if !world.competition_slugs.iter().any(|item| item == higher.id) {
                return true;
            }
            due.iter()
                .any(|(due_slug, due_year, _)| due_slug == higher.id && *due_year == edition_year)
                || world
                    .defined_editions
                    .iter()
                    .any(|(defined, year)| defined == higher.id && *year == edition_year)
        })
}

/// Recalculate the entrants of the continental competitions named in `slugs` only.
pub(crate) fn refresh_continental_qualifiers_of(
    world: &mut WorldState,
    slugs: &[String],
    edition_year: u16,
) {
    refresh_qualifiers_where(
        world,
        |def| slugs.iter().any(|slug| slug == def.id),
        edition_year,
    );
}

/// Add the requested continental competitions, using clubs from national top divisions.
pub fn add_continental_competitions(world: &mut WorldState, codes: &[String]) {
    let requested: Vec<&'static ContinentalDef> =
        codes.iter().flat_map(|code| definitions(code)).collect();
    for def in requested {
        let excluded = if def.level > 1 {
            higher_level_clubs(world, def)
        } else {
            Vec::new()
        };
        let clubs = qualifiers(world, def, false, &excluded, world.season_year);
        if clubs.len() < 4 {
            continue;
        }
        if let Some(index) = world
            .competition_slugs
            .iter()
            .position(|slug| slug == def.id)
        {
            if let Some(comp) = world
                .competitions
                .iter_mut()
                .find(|comp| comp.id.raw() as usize == index)
            {
                comp.club_ids = clubs;
                comp.nation_id = None;
                comp.pyramid_id = format!("continental:{}", def.code);
                comp.legs = def.legs;
                comp.format = "league_cup_hybrid".into();
                comp.phases = phases(def);
                comp.round_legs = comp
                    .phases
                    .iter()
                    .find(|phase| phase.format == "knockout")
                    .map(|phase| phase.round_legs.clone())
                    .unwrap_or_default();
                comp.start_month = def.start_month;
                comp.end_month = def.end_month;
            }
            continue;
        }
        let Some(template) = world
            .competitions
            .iter()
            .find(|comp| comp.parent_slug.is_empty())
            .cloned()
        else {
            continue;
        };
        let id = CompetitionId::from_raw(world.competitions.len() as u32);
        let mut comp = template;
        comp.id = id;
        comp.nation_id = None;
        comp.tier = 1;
        comp.legs = def.legs;
        comp.club_ids = clubs;
        comp.name = def.name.into();
        comp.format = "league_cup_hybrid".into();
        comp.phases = phases(def);
        comp.round_legs = comp
            .phases
            .iter()
            .find(|phase| phase.format == "knockout")
            .map(|phase| phase.round_legs.clone())
            .unwrap_or_default();
        comp.parent_slug.clear();
        comp.promotion_slots = 0;
        comp.relegation_slots = 0;
        comp.pyramid_id = format!("continental:{}", def.code);
        comp.start_month = def.start_month;
        comp.end_month = def.end_month;
        comp.start_after.clear();
        comp.preferred_weekday = 2;
        world.competitions.push(comp);
        world.competition_slugs.push(def.id.into());
    }
    add_continental_super_cups(world, codes);
}

/// Refresh continental entrants from the final tables of the season that just ended.
pub fn refresh_continental_qualifiers(world: &mut WorldState) {
    refresh_qualifiers_where(world, |_| true, world.season_year);
}

fn refresh_qualifiers_where(
    world: &mut WorldState,
    selected: impl Fn(&ContinentalDef) -> bool,
    edition_year: u16,
) {
    let present: Vec<&'static ContinentalDef> = DEFS
        .iter()
        .filter(|def| selected(def))
        .filter(|def| world.competition_slugs.iter().any(|slug| slug == def.id))
        .collect();
    for def in present {
        if !crate::coefficients::access_list_ready(world, def.code, edition_year) {
            continue;
        }
        let excluded = if def.level > 1 {
            higher_level_clubs(world, def)
        } else {
            Vec::new()
        };
        let clubs = qualifiers(world, def, true, &excluded, edition_year);
        if clubs.len() < 4 {
            continue;
        }
        let Some(index) = world
            .competition_slugs
            .iter()
            .position(|slug| slug == def.id)
        else {
            continue;
        };
        if let Some(comp) = world
            .competitions
            .iter_mut()
            .find(|comp| comp.id.raw() as usize == index)
        {
            comp.club_ids = clubs;
            comp.name = def.name.into();
            comp.phases = phases(def);
            comp.round_legs = comp
                .phases
                .iter()
                .find(|phase| phase.format == "knockout")
                .map(|phase| phase.round_legs.clone())
                .unwrap_or_default();
        }
    }
}

/// Competition names follow the continental coefficient labels.
pub fn apply_continental_competition_names(world: &mut WorldState) {
    for def in DEFS {
        let Some(index) = world
            .competition_slugs
            .iter()
            .position(|slug| slug == def.id)
        else {
            continue;
        };
        if let Some(comp) = world
            .competitions
            .iter_mut()
            .find(|comp| comp.id.raw() as usize == index)
        {
            comp.name = def.name.into();
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::campaign::{start_campaign, StartCampaignRequest};
    use crate::view::{build_season_shell, query_competition_standings};

    fn south_america(playable: &[&str]) -> crate::world::WorldState {
        let nations = [
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ];
        start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: nations.iter().map(|code| (*code).to_string()).collect(),
            playable_nation_slugs: playable.iter().map(|code| (*code).to_string()).collect(),
            continental_codes: vec!["SA".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap()
    }

    #[test]
    fn brazil_only_playable_loads_south_american_continental_cup() {
        let mut world = south_america(&["BRA"]);
        assert!(world
            .competition_slugs
            .iter()
            .any(|slug| slug == "sa_continental_cup__PHASE__Prelim__sa_t1_qr1"));
        assert!(world
            .competition_slugs
            .iter()
            .any(|slug| slug == "sa_club_cup__PHASE__Prelim__sa_t2_qr1"));
        assert!(!world
            .competition_slugs
            .iter()
            .any(|slug| slug.contains("sa_t1_pre_po")));
        for _ in 0..120 {
            let opened = world
                .competition_slugs
                .iter()
                .any(|slug| slug.starts_with("sa_continental_cup__PHASE__Fase de Grupos__GROUP__"));
            if opened {
                break;
            }
            crate::day::advance_days(&mut world, 1);
        }
        let view = build_season_shell(&world);
        let parent = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "sa_continental_cup")
            .and_then(|index| {
                world
                    .competitions
                    .iter()
                    .find(|comp| comp.id.raw() as usize == index)
            })
            .expect("continental cup");
        assert_eq!(parent.club_ids.len(), 32);
        assert_eq!(parent.pyramid_id, "continental:SA");

        assert!(view
            .competitions
            .iter()
            .any(|comp| comp.id == "sa_continental_cup"));
        assert!(!view
            .competitions
            .iter()
            .any(|comp| comp.id.starts_with("sa_continental_cup__PHASE__")));
        let tables = query_competition_standings(&world, "sa_continental_cup")
            .expect("continental standings");
        let group_clubs: std::collections::BTreeSet<_> = tables
            .iter()
            .filter(|(id, _)| id.contains("__GROUP__"))
            .flat_map(|(_, rows)| rows.iter().map(|row| row.participant_id.clone()))
            .collect();
        assert_eq!(
            tables.keys().filter(|id| id.contains("__GROUP__")).count(),
            8
        );
        assert_eq!(group_clubs.len(), 32);

        let nations: std::collections::BTreeSet<_> = group_clubs
            .iter()
            .filter_map(|slug| {
                world
                    .club_slugs
                    .iter()
                    .position(|item| item == slug)
                    .and_then(|index| world.clubs.get(index))
                    .and_then(|club| world.nation_slugs.get(club.nation_id.index()).cloned())
            })
            .collect();
        assert!(nations.contains("BRA"));
        assert!(nations.contains("ARG"));
        assert!(nations.len() >= 8, "nations: {nations:?}");

        let countries: Vec<_> = view
            .countries
            .iter()
            .map(|country| country.code.clone())
            .collect();
        assert!(countries.contains(&"ARG".to_string()));
        assert!(view.competitions.iter().any(|comp| comp.id == "arg_div_1"));
        assert!(!view.competitions.iter().any(|comp| comp.id == "arg_div_2"));
        assert!(view
            .competitions
            .iter()
            .any(|comp| comp.id == "bra_serie_b"));

        let groups = world
            .competition_slugs
            .iter()
            .filter(|slug| slug.starts_with("sa_continental_cup__PHASE__Fase de Grupos__GROUP__"))
            .count();
        assert_eq!(groups, 8);

        let mut by_country: std::collections::BTreeMap<String, usize> =
            std::collections::BTreeMap::new();
        for club in &parent.club_ids {
            if let Some(nation) = world
                .clubs
                .get(club.index())
                .and_then(|club| world.nation_slugs.get(club.nation_id.index()))
            {
                *by_country.entry(nation.clone()).or_default() += 1;
            }
        }
        let ranking = crate::coefficients::query_coefficient_ranking(&world);
        assert_eq!(ranking.nations.len(), 12);
        assert!(!ranking.clubs.is_empty());
        assert_eq!(parent.club_ids.len(), 32);
        for nation in &ranking.nations {
            let entered = by_country.get(&nation.nation).copied().unwrap_or(0);
            assert!(
                entered <= nation.main_slots,
                "{} entered {entered} above the access list {}: {by_country:?}",
                nation.nation,
                nation.main_slots
            );
        }
        assert_eq!(ranking.nations[0].nation, "BRA");
        assert_eq!(ranking.nations[0].main_slots, 7);

        let secondary_index = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "sa_club_cup")
            .expect("Copa de Clubes da América do Sul");
        let secondary = world
            .competitions
            .iter()
            .find(|comp| comp.id.raw() as usize == secondary_index)
            .unwrap();
        assert_eq!(secondary.name, "Copa de Clubes da América do Sul");
        assert_eq!(secondary.club_ids.len(), 32);
        assert_eq!(secondary.pyramid_id, "continental:SA");
        assert!(secondary
            .club_ids
            .iter()
            .all(|club| !parent.club_ids.contains(club)));
        let secondary_groups = world
            .competition_slugs
            .iter()
            .filter(|slug| slug.starts_with("sa_club_cup__PHASE__Fase de Grupos__GROUP__"))
            .count();
        assert_eq!(secondary_groups, 8);

        for group in 1..=8 {
            let slug = format!("sa_continental_cup__PHASE__Fase de Grupos__GROUP__{group}");
            let index = world
                .competition_slugs
                .iter()
                .position(|item| item == &slug)
                .expect("group");
            let group_comp = world
                .competitions
                .iter()
                .find(|comp| comp.id.raw() as usize == index)
                .unwrap();
            assert_eq!(group_comp.club_ids.len(), 4);
            let mut nations = std::collections::BTreeSet::new();
            for club in &group_comp.club_ids {
                let nation = world
                    .clubs
                    .get(club.index())
                    .map(|club| club.nation_id.index())
                    .unwrap();
                assert!(nations.insert(nation), "group {group} repeats a country");
            }
        }
    }

    #[test]
    fn view_only_league_plays_and_has_a_table() {
        let mut world = south_america(&["BRA"]);
        crate::day::advance_days(&mut world, 400);
        let tables = query_competition_standings(&world, "arg_div_1").expect("argentina table");
        let rows = tables.get("arg_div_1").expect("rows");
        assert!(rows.iter().any(|row| row.played > 0));
    }

    #[test]
    fn next_season_requalifies_continental_cup_without_duplicate_groups() {
        let mut world = south_america(&["BRA"]);
        crate::day::advance_days(&mut world, 400);
        if !crate::next_season::season_ended(&world) {
            crate::day::advance_days(&mut world, 200);
        }
        assert!(
            crate::history::query_honours(&world)
                .iter()
                .any(|row| row.competition_id == "sa_continental_cup"),
            "continental champion should be recorded"
        );
        crate::next_season::start_next_season(&mut world).expect("next season");
        assert!(crate::history::query_honours(&world)
            .iter()
            .any(|row| row.competition_id == "sa_continental_cup" && row.season_year == 2026));
        assert!(
            world
                .competition_slugs
                .iter()
                .any(|slug| slug == "sa_continental_cup__PHASE__Prelim__sa_t1_qr1"),
            "the next South American edition still opens with the first preliminary round"
        );
        assert!(
            !world.competition_slugs.iter().any(|slug| {
                slug.starts_with("sa_continental_cup__PHASE__Fase de Grupos__GROUP__")
            }),
            "groups wait until the preliminary rounds are finished"
        );
        for _ in 0..120 {
            let opened = world
                .competition_slugs
                .iter()
                .any(|slug| slug.starts_with("sa_continental_cup__PHASE__Fase de Grupos__GROUP__"));
            if opened {
                break;
            }
            crate::day::advance_days(&mut world, 1);
        }
        let groups = world
            .competition_slugs
            .iter()
            .filter(|slug| slug.starts_with("sa_continental_cup__PHASE__Fase de Grupos__GROUP__"))
            .count();
        assert_eq!(groups, 8);
        let index = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "sa_continental_cup")
            .unwrap();
        let cup = world
            .competitions
            .iter()
            .find(|comp| comp.id.raw() as usize == index)
            .unwrap();
        assert_eq!(cup.club_ids.len(), 32);
    }

    #[test]
    fn making_a_view_only_nation_playable_restores_lower_divisions() {
        let mut world = south_america(&["BRA"]);
        assert!(!world
            .competition_slugs
            .iter()
            .any(|slug| slug == "arg_div_2"));
        crate::campaign::set_playable_nations_by_slug(&mut world, &["BRA".into(), "ARG".into()])
            .unwrap();
        assert!(world
            .competition_slugs
            .iter()
            .any(|slug| slug == "arg_div_2"));
    }

    #[test]
    fn background_draws_leave_the_followed_club_draw_for_the_ceremony() {
        let mut world = start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: [
                "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
            ]
            .iter()
            .map(|code| (*code).to_string())
            .collect(),
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: vec!["SA".into()],
            live_cup_draws: true,
            ..Default::default()
        })
        .unwrap();
        let first_draw = world
            .cup_draws
            .iter()
            .map(|slot| slot.day_index)
            .min()
            .unwrap();
        crate::day::advance_days(&mut world, first_draw);
        let club = world
            .cup_draws
            .iter()
            .filter(|slot| !slot.done && slot.day_index <= world.day_index)
            .find_map(|slot| {
                let slug = world.competition_slugs.get(slot.competition_id.index())?;
                if !slug.starts_with("bra_") {
                    return None;
                }
                crate::cup_schedule::entrants_for_round(&world, slot.competition_id, slot.round)
                    .first()
                    .and_then(|club| world.club_slugs.get(club.index()).cloned())
            })
            .expect("Brazilian cup entrant");
        crate::cup_schedule::complete_background_cup_draws(&mut world, Some(&club));
        let pending: Vec<_> = world
            .cup_draws
            .iter()
            .filter(|slot| !slot.done && slot.day_index <= world.day_index)
            .collect();
        assert!(
            !pending.is_empty(),
            "the followed club draw stays for the ceremony"
        );
        let club_id = world
            .club_slugs
            .iter()
            .position(|slug| slug == &club)
            .unwrap();
        for slot in pending {
            assert!(crate::cup_schedule::entrants_for_round(
                &world,
                slot.competition_id,
                slot.round
            )
            .iter()
            .any(|entrant| entrant.index() == club_id));
        }
        let done = world.cup_draws.iter().filter(|slot| slot.done).count();
        assert!(done > 1, "other cup draws finish in the background");
    }

    #[test]
    fn europe_has_three_continental_levels_with_distinct_clubs() {
        let nations = [
            "ALB", "GER", "AND", "ARM", "AUT", "AZE", "BEL", "BIH", "BLR", "BUL", "CYP", "CRO",
            "CZE", "DEN", "SCO", "SVK", "SVN", "ESP", "EST", "FIN", "FRA", "WAL", "GEO", "GRE",
            "HUN", "ENG", "IRL", "NIR", "ISL", "ITA", "KOS", "LVA", "LIE", "LTU", "LUX", "MKD",
            "MLT", "MDA", "MCO", "MNE", "NED", "NOR", "POL", "POR", "ROU", "RUS", "SMR", "SRB",
            "SWE", "SUI", "TUR", "UKR",
        ];
        let mut world = start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: nations.iter().map(|code| (*code).to_string()).collect(),
            playable_nation_slugs: vec!["ENG".into()],
            continental_codes: vec!["EU".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();

        let competition = |world: &crate::world::WorldState, slug: &str| {
            let index = world
                .competition_slugs
                .iter()
                .position(|item| item == slug)
                .unwrap_or_else(|| panic!("{slug} is missing"));
            world
                .competitions
                .iter()
                .find(|comp| comp.id.raw() as usize == index)
                .unwrap()
                .clone()
        };
        let expected = [
            ("eu_continental_cup", "Copa Continental da Europa", 8),
            ("eu_club_cup", "Copa de Clubes da Europa", 8),
            ("eu_continental_trophy", "Troféu Continental da Europa", 6),
        ];
        let mut seen = Vec::new();
        for _ in 0..280 {
            let opened = world.fixtures.iter().any(|fixture| {
                world
                    .competition_slugs
                    .get(fixture.competition_id.index())
                    .is_some_and(|slug| slug == "eu_continental_cup")
            });
            if opened {
                break;
            }
            crate::day::advance_days(&mut world, 1);
        }
        for (slug, name, matches) in expected {
            let comp = competition(&world, slug);
            assert_eq!(comp.name, name);
            assert_eq!(comp.club_ids.len(), 36, "{slug}");
            assert_eq!(comp.pyramid_id, "continental:EU");
            let league = comp
                .phases
                .iter()
                .find(|phase| phase.format == "league_phase")
                .expect("league phase");
            assert_eq!(league.knockout_rounds, matches, "{slug} matches per club");
            assert!(comp
                .phases
                .iter()
                .any(|phase| phase.format == "playoff_range"));
            assert!(comp
                .phases
                .iter()
                .any(|phase| phase.format == "merge_knockout"));
            for club in &comp.club_ids {
                assert!(
                    !seen.contains(club),
                    "{slug} repeats a club from a higher level"
                );
                seen.push(*club);
            }
        }

        crate::day::advance_days(&mut world, 700);
        assert!(
            crate::next_season::season_ended(&world),
            "the European season should finish, unplayed: {}",
            world
                .fixtures
                .iter()
                .filter(|fixture| !fixture.played)
                .count()
        );
        for (slug, _, _) in expected {
            let champion = world.honours.iter().any(|honour| {
                world
                    .competition_slugs
                    .get(honour.competition_id.index())
                    .is_some_and(|item| item == slug || item.starts_with(&format!("{slug}__")))
            });
            assert!(champion, "{slug} should have a champion");
        }
        crate::next_season::start_next_season(&mut world).expect("next season");
        for _ in 0..280 {
            let opened = world.fixtures.iter().any(|fixture| {
                world
                    .competition_slugs
                    .get(fixture.competition_id.index())
                    .is_some_and(|slug| slug == "eu_continental_cup")
            });
            if opened {
                break;
            }
            crate::day::advance_days(&mut world, 1);
        }
        let mut seen = Vec::new();
        for (slug, _, _) in expected {
            let comp = competition(&world, slug);
            assert_eq!(comp.club_ids.len(), 36, "{slug} next season");
            for club in &comp.club_ids {
                assert!(!seen.contains(club), "{slug} repeats a club next season");
                seen.push(*club);
            }
        }
    }

    #[test]
    fn asia_and_africa_have_lower_continental_levels_and_super_cups() {
        let asia = super::DEFS
            .iter()
            .find(|def| def.id == "as_continental_cup")
            .unwrap()
            .countries;
        let africa = super::DEFS
            .iter()
            .find(|def| def.id == "af_continental_cup")
            .unwrap()
            .countries;
        let mut codes: Vec<String> = asia
            .iter()
            .chain(africa.iter())
            .map(|code| (*code).to_string())
            .collect();
        codes.sort();
        codes.dedup();
        let mut world = start_campaign(StartCampaignRequest {
            seed: 11,
            season_year: 2026,
            generate_nation_codes: codes,
            playable_nation_slugs: vec!["JPN".into()],
            continental_codes: vec!["AS".into(), "AF".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();

        let find = |world: &crate::world::WorldState, slug: &str| {
            let index = world
                .competition_slugs
                .iter()
                .position(|item| item == slug)?;
            world
                .competitions
                .iter()
                .find(|comp| comp.id.raw() as usize == index)
                .cloned()
        };
        let expected = [
            ("as_continental_cup", "Copa Continental da Ásia", 24),
            ("as_club_cup", "Copa de Clubes da Ásia", 32),
            ("as_continental_trophy", "Troféu Continental da Ásia", 20),
            ("af_continental_cup", "Copa Continental da África", 16),
            ("af_club_cup", "Copa de Clubes da África", 16),
        ];
        let mut asian = Vec::new();
        let mut african = Vec::new();
        for _ in 0..320 {
            let asian = world.competition_slugs.iter().any(|slug| {
                slug.starts_with("as_continental_cup__PHASE__") && !slug.contains("Prelim")
            }) || world.fixtures.iter().any(|fixture| {
                world
                    .competition_slugs
                    .get(fixture.competition_id.index())
                    .is_some_and(|slug| slug == "as_continental_cup")
            });
            let african = world.competition_slugs.iter().any(|slug| {
                slug.starts_with("af_continental_cup__PHASE__") && !slug.contains("Prelim")
            });
            if asian && african {
                break;
            }
            crate::day::advance_days(&mut world, 1);
        }
        for (slug, name, teams) in expected {
            let comp = find(&world, slug).unwrap_or_else(|| panic!("{slug} is missing"));
            assert_eq!(comp.name, name);
            assert_eq!(comp.club_ids.len(), teams, "{slug}");
            let seen = if slug.starts_with("as_") {
                &mut asian
            } else {
                &mut african
            };
            for club in &comp.club_ids {
                assert!(
                    !seen.contains(club),
                    "{slug} repeats a club from another level"
                );
                seen.push(*club);
            }
        }
        let asian_second = find(&world, "as_club_cup").unwrap();
        let groups = asian_second
            .phases
            .iter()
            .find(|phase| phase.format == "groups")
            .unwrap();
        assert_eq!(
            (
                groups.group_count,
                groups.teams_per_group,
                groups.advance_per_group
            ),
            (8, 4, 2)
        );
        assert!(groups.two_legged);
        let asian_third = find(&world, "as_continental_trophy").unwrap();
        let groups = asian_third
            .phases
            .iter()
            .find(|phase| phase.format == "groups")
            .unwrap();
        assert_eq!(
            (
                groups.group_count,
                groups.teams_per_group,
                groups.best_runners_up
            ),
            (6, 4, 2)
        );
        assert!(!groups.two_legged);

        for slug in ["as_continental_supercup", "af_continental_supercup"] {
            let comp = find(&world, slug).unwrap_or_else(|| panic!("{slug} is missing"));
            assert_eq!(comp.format, "super_cup");
            assert!(
                crate::depth::super_cup_skipped(&world, &comp),
                "{slug} belongs outside the first season"
            );
            assert!(!world
                .fixtures
                .iter()
                .any(|fixture| fixture.competition_id == comp.id));
        }

        crate::day::advance_days(&mut world, 560);
        let unplayed: Vec<String> = world
            .fixtures
            .iter()
            .filter(|fixture| !fixture.played)
            .map(|fixture| {
                format!(
                    "{} round {} day {}",
                    world.competition_slugs[fixture.competition_id.index()],
                    fixture.round,
                    fixture.day_index
                )
            })
            .collect();
        assert!(
            crate::next_season::season_ended(&world),
            "the Asian and African season should finish: {unplayed:?}"
        );
        for (slug, _, _) in expected {
            assert!(
                world.honours.iter().any(|honour| {
                    world
                        .competition_slugs
                        .get(honour.competition_id.index())
                        .is_some_and(|item| item == slug)
                }),
                "{slug} should have a champion"
            );
        }

        let previous_year = world.season_year;
        let champion = |world: &crate::world::WorldState, slug: &str| {
            let index = world
                .competition_slugs
                .iter()
                .position(|item| item == slug)
                .unwrap();
            world
                .honours
                .iter()
                .find(|honour| {
                    honour.season_year == previous_year && honour.competition_id.index() == index
                })
                .map(|honour| honour.champion)
        };
        let asian_champions = [
            champion(&world, "as_continental_cup"),
            champion(&world, "as_club_cup"),
        ];
        let african_champions = [
            champion(&world, "af_continental_cup"),
            champion(&world, "af_club_cup"),
        ];
        crate::next_season::start_next_season(&mut world).expect("next season");
        while crate::calendar::calendar_date(world.season_year, world.day_index)[5..] < *"09-02"
            && world.day_index < 300
        {
            crate::day::advance_days(&mut world, 1);
        }

        for (slug, winners) in [
            ("as_continental_supercup", asian_champions),
            ("af_continental_supercup", african_champions),
        ] {
            let comp = find(&world, slug).unwrap();
            assert!(!crate::depth::super_cup_skipped(&world, &comp));
            for winner in winners {
                let winner = winner.expect("previous champion");
                assert!(
                    comp.club_ids.contains(&winner),
                    "{slug} should include the previous champion"
                );
            }
            assert!(
                world
                    .fixtures
                    .iter()
                    .any(|fixture| fixture.competition_id == comp.id),
                "{slug} should be scheduled in the second season"
            );
        }
        let mut asian = Vec::new();
        let mut african = Vec::new();
        for (slug, _, teams) in expected {
            let comp = find(&world, slug).unwrap();
            assert_eq!(comp.club_ids.len(), teams, "{slug} next season");
            let seen = if slug.starts_with("as_") {
                &mut asian
            } else {
                &mut african
            };
            for club in &comp.club_ids {
                assert!(!seen.contains(club), "{slug} repeats a club next season");
                seen.push(*club);
            }
        }
    }

    #[test]
    fn south_american_and_european_continental_super_cups_use_previous_champions() {
        let south = [
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ];
        let europe = [
            "ALB", "GER", "AND", "ARM", "AUT", "AZE", "BEL", "BIH", "BLR", "BUL", "CYP", "CRO",
            "CZE", "DEN", "SCO", "SVK", "SVN", "ESP", "EST", "FIN", "FRA", "WAL", "GEO", "GRE",
            "HUN", "ENG", "IRL", "NIR", "ISL", "ITA", "KOS", "LVA", "LIE", "LTU", "LUX", "MKD",
            "MLT", "MDA", "MCO", "MNE", "NED", "NOR", "POL", "POR", "ROU", "RUS", "SMR", "SRB",
            "SWE", "SUI", "TUR", "UKR",
        ];
        let mut world = start_campaign(StartCampaignRequest {
            seed: 5,
            season_year: 2026,
            generate_nation_codes: south
                .iter()
                .chain(europe.iter())
                .map(|code| (*code).to_string())
                .collect(),
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: vec!["SA".into(), "EU".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let find = |world: &crate::world::WorldState, slug: &str| {
            let index = world
                .competition_slugs
                .iter()
                .position(|item| item == slug)?;
            world
                .competitions
                .iter()
                .find(|comp| comp.id.raw() as usize == index)
                .cloned()
        };
        for (slug, name, legs) in [
            (
                "sa_continental_supercup",
                "Supercopa Continental da América do Sul",
                1,
            ),
            (
                "eu_continental_supercup",
                "Supercopa Continental da Europa",
                1,
            ),
        ] {
            let comp = find(&world, slug).unwrap_or_else(|| panic!("{slug} is missing"));
            assert_eq!(comp.name, name);
            assert_eq!(comp.legs, legs);
            assert!(crate::depth::super_cup_skipped(&world, &comp));
            assert!(!world.fixtures.iter().any(|fixture| {
                fixture.competition_id == comp.id
                    || world.competitions.iter().any(|child| {
                        child.id == fixture.competition_id && child.parent_slug == slug
                    })
            }));
        }

        crate::day::advance_days(&mut world, 700);
        assert!(
            crate::next_season::season_ended(&world),
            "first season should finish"
        );
        let year = world.season_year;
        let champion = |slug: &str| {
            world.honours.iter().find_map(|honour| {
                let matches = world
                    .competition_slugs
                    .get(honour.competition_id.index())
                    .is_some_and(|item| item == slug);
                (matches && honour.season_year == year).then_some(honour.champion)
            })
        };
        let expected = [
            (
                "sa_continental_supercup",
                champion("sa_continental_cup"),
                champion("sa_club_cup"),
                1,
            ),
            (
                "eu_continental_supercup",
                champion("eu_continental_cup"),
                champion("eu_club_cup"),
                1,
            ),
        ];
        crate::next_season::start_next_season(&mut world).expect("next season");
        while crate::calendar::calendar_date(world.season_year, world.day_index)[5..] < *"08-02"
            && world.day_index < 300
        {
            crate::day::advance_days(&mut world, 1);
        }
        for (slug, main, secondary, legs) in expected {
            let comp = find(&world, slug).unwrap();
            assert!(!crate::depth::super_cup_skipped(&world, &comp));
            assert!(
                comp.club_ids.contains(&main.expect("main champion")),
                "{slug}"
            );
            assert!(
                comp.club_ids
                    .contains(&secondary.expect("secondary champion")),
                "{slug}"
            );
            let fixtures = world
                .fixtures
                .iter()
                .filter(|fixture| {
                    fixture.competition_id == comp.id
                        || world.competitions.iter().any(|child| {
                            child.id == fixture.competition_id && child.parent_slug == slug
                        })
                })
                .count();
            assert_eq!(fixtures, legs, "{slug} fixture count");
        }
    }

    #[test]
    fn continental_calendar_reserves_dates_and_ends_in_november() {
        let mut world = south_america(&["BRA"]);
        crate::day::advance_days(&mut world, 370);
        // Group fixtures wait until the preliminary ties of that edition have been played.
        for _ in 0..160 {
            let groups_open = world.fixtures.iter().any(|fixture| {
                world
                    .competition_slugs
                    .get(fixture.competition_id.index())
                    .is_some_and(|slug| {
                        slug.starts_with("sa_continental_cup") && slug.contains("__GROUP__")
                    })
            });
            if groups_open {
                break;
            }
            crate::day::advance_days(&mut world, 1);
        }
        let slug = |id: stadion_core::CompetitionId| {
            world
                .competition_slugs
                .get(id.index())
                .cloned()
                .unwrap_or_default()
        };
        let date = |day: u32| crate::calendar::calendar_date(world.season_year, day);

        let continental: Vec<_> = world
            .fixtures
            .iter()
            .filter(|fixture| slug(fixture.competition_id).starts_with("sa_continental_cup"))
            .collect();
        assert!(!continental.is_empty());

        let group_dates: std::collections::BTreeSet<_> = continental
            .iter()
            .filter(|fixture| slug(fixture.competition_id).contains("__GROUP__"))
            .map(|fixture| date(fixture.day_index))
            .collect();
        assert_eq!(group_dates.len(), 6, "group dates: {group_dates:?}");
        // After the definition date in December, the fixtures belong to the next edition.
        let edition = if crate::definition::is_defined_ahead(&world, "sa_continental_cup") {
            "2027"
        } else {
            "2026"
        };
        assert!(
            group_dates
                .iter()
                .next()
                .unwrap()
                .starts_with(&format!("{edition}-04")),
            "group dates: {group_dates:?}"
        );
        // The group phase ends inside its second window, in May.
        assert!(group_dates
            .iter()
            .next_back()
            .unwrap()
            .starts_with(&format!("{edition}-05")));
        for day in continental
            .iter()
            .filter(|fixture| slug(fixture.competition_id).contains("__GROUP__"))
            .map(|fixture| fixture.day_index)
        {
            assert_eq!(crate::calendar::weekday_of(world.season_year, day), 3);
        }

        let knockout_dates: std::collections::BTreeSet<_> = continental
            .iter()
            .filter(|fixture| slug(fixture.competition_id).contains("Mata-mata"))
            .map(|fixture| date(fixture.day_index))
            .collect();
        if edition == "2027" && knockout_dates.is_empty() {
            // The knockout rounds of the next edition are created after its group phase.
            return;
        }
        assert!(
            knockout_dates.iter().next().unwrap().as_str() >= "2026-08-01",
            "knockout dates: {knockout_dates:?}"
        );

        let finals: Vec<_> = continental
            .iter()
            .filter(|fixture| {
                slug(fixture.competition_id).contains("Mata-mata") && fixture.round == 4
            })
            .collect();
        assert_eq!(finals.len(), 1, "the continental final is a single match");

        let round_of_16 = continental
            .iter()
            .filter(|fixture| {
                slug(fixture.competition_id).contains("Mata-mata") && fixture.round == 1
            })
            .count();
        assert_eq!(round_of_16, 16, "round of 16 is played over two legs");
        assert_eq!(date(finals[0].day_index), "2026-11-28");
        assert_eq!(
            crate::calendar::weekday_of(world.season_year, finals[0].day_index),
            6
        );

        let continental_days: std::collections::BTreeSet<_> = continental
            .iter()
            .map(|fixture| fixture.day_index)
            .collect();
        for fixture in &world.fixtures {
            let name = slug(fixture.competition_id);
            if name.starts_with("sa_continental_cup")
                || !continental_days.contains(&fixture.day_index)
            {
                continue;
            }
            let league = world.competitions.iter().any(|comp| {
                comp.id == fixture.competition_id
                    && comp.parent_slug.is_empty()
                    && comp.nation_id.is_some()
                    && crate::world::format_is_league(&comp.format)
                    && comp.tier <= 2
                    && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
            });
            assert!(
                !league,
                "{name} uses reserved continental date {}",
                date(fixture.day_index)
            );
        }

        for comp in world.competitions.iter().filter(|comp| {
            comp.parent_slug.is_empty()
                && comp.nation_id.is_some()
                && crate::world::format_is_league(&comp.format)
                && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
        }) {
            let last = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.competition_id == comp.id)
                .map(|fixture| fixture.day_index)
                .max();
            if let Some(last) = last {
                if comp.phases.len() > 1 {
                    // The opening phase leaves room for the later phases, which finish
                    // one week before the continental final.
                    assert!(
                        date(last).as_str() <= "2026-11-22",
                        "{} opening phase ends {} after the division deadline",
                        slug(comp.id),
                        date(last)
                    );
                    continue;
                }
                assert_eq!(
                    date(last),
                    "2026-11-22",
                    "{} should finish one week before the continental final",
                    slug(comp.id)
                );
            }
        }

        for comp in world.competitions.iter().filter(|comp| {
            comp.parent_slug.is_empty()
                && comp.nation_id.is_some()
                && crate::world::format_is_cup(&comp.format)
                && comp.format != "super_cup"
        }) {
            let rounds: Vec<_> = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.competition_id == comp.id)
                .collect();
            let Some(final_round) = rounds.iter().map(|fixture| fixture.round).max() else {
                continue;
            };
            let finals = rounds
                .iter()
                .filter(|fixture| fixture.round == final_round)
                .count();
            assert_eq!(
                finals,
                1,
                "{} final should be a single match",
                slug(comp.id)
            );
        }

        for name in ["bra_copa", "arg_copa"] {
            let final_round = world
                .fixtures
                .iter()
                .filter(|fixture| slug(fixture.competition_id) == name)
                .map(|fixture| fixture.round)
                .max()
                .unwrap();
            let days: Vec<_> = world
                .fixtures
                .iter()
                .filter(|fixture| {
                    slug(fixture.competition_id) == name && fixture.round == final_round
                })
                .map(|fixture| date(fixture.day_index))
                .collect();
            assert_eq!(
                days.iter().max().map(String::as_str),
                Some("2026-12-06"),
                "{name} final: {days:?}"
            );
        }
    }

    #[test]
    fn every_phase_names_one_existing_club_window_for_each_round() {
        let stack = crate::calendar_stack::CalendarStack::embedded();
        for def in super::DEFS {
            let config = crate::calendar_stack::ContinentId::from_code(def.code)
                .and_then(|id| stack.continent(id))
                .unwrap_or_else(|| panic!("{} has no calendar", def.code));
            let groups = crate::continental_calendar::group_window_ids(def.id)
                .unwrap_or_else(|| panic!("{} has no windows", def.id));
            let has_groups = super::phases(def)
                .iter()
                .any(|phase| !phase.format.contains("knockout") && phase.format != "playoff_range");
            assert_eq!(!groups.is_empty(), has_groups, "{}", def.id);
            for id in groups {
                assert!(
                    config
                        .reserved_match_windows
                        .iter()
                        .any(|window| window.id == *id),
                    "{}: {id} is not a club window of {}",
                    def.id,
                    def.code
                );
            }
            for phase in super::phases(def) {
                let knockout = phase.format.contains("knockout") || phase.format == "playoff_range";
                if !knockout {
                    continue;
                }
                let windows = crate::continental_calendar::knockout_window_ids(def.id, &phase.name)
                    .unwrap_or_else(|| panic!("{} {} has no windows", def.id, phase.name));
                assert_eq!(
                    windows.len(),
                    phase.round_legs.len(),
                    "{} {}: one window for each round",
                    def.id,
                    phase.name
                );
                for id in windows {
                    assert!(
                        config
                            .reserved_match_windows
                            .iter()
                            .any(|window| window.id == *id),
                        "{} {}: {id} is not a club window of {}",
                        def.id,
                        phase.name,
                        def.code
                    );
                }
            }
        }
    }

    #[test]
    fn view_only_clubs_have_smaller_squads() {
        let world = south_america(&["BRA"]);
        let squad = |nation: &str| {
            let nation_index = world
                .nation_slugs
                .iter()
                .position(|slug| slug == nation)
                .unwrap();
            let club = world
                .clubs
                .iter()
                .find(|club| club.nation_id.index() == nation_index)
                .unwrap();
            world
                .athletes
                .iter()
                .filter(|athlete| athlete.club_id == club.id)
                .count()
        };
        assert!(squad("ARG") <= 11);
        assert!(squad("BRA") >= 18);
    }
}
