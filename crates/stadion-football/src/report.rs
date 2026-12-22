//! Text report for one match or a full season, driven by the desktop campaign loop.

use crate::calendar::calendar_date;
use crate::campaign::{standings_view, start_campaign, CampaignError, StartCampaignRequest};
use crate::day::advance_days;
use crate::world::WorldState;
use stadion_core::{ClubId, CompetitionId, FixtureId};
use std::fmt::Write as _;
use thiserror::Error;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReportMode {
    Match,
    Season,
}

#[derive(Clone, Debug)]
pub struct ReportRequest {
    pub seed: u32,
    pub season_year: u16,
    pub nation_code: String,
    pub mode: ReportMode,
    pub club_slug: Option<String>,
    pub competition_slug: Option<String>,
    /// How many seasons to play back to back. `1` prints the full score log.
    pub seasons: u32,
    /// Render a structured Markdown document instead of the terminal report.
    pub markdown: bool,
}

#[derive(Debug, Error)]
pub enum ReportError {
    #[error(transparent)]
    Campaign(#[from] CampaignError),
    #[error("nação sem clubes ou competições: {0}")]
    EmptyNation(String),
    #[error("clube desconhecido: {0}")]
    UnknownClub(String),
    #[error("competição desconhecida: {0}")]
    UnknownCompetition(String),
    #[error("nenhum jogo para simular")]
    NoFixtures,
}

pub struct SimulationReport {
    pub text: String,
    pub inconsistencies: usize,
}

pub fn run_report(request: &ReportRequest) -> Result<SimulationReport, ReportError> {
    let seasons = request.seasons.max(1);
    if request.mode == ReportMode::Season && seasons > 1 {
        return run_many(request, seasons);
    }
    let world = simulate(request)?;
    let text = if request.markdown {
        render_markdown(&world, request)
    } else {
        render(&world, request)
    };
    let inconsistencies = if request.mode == ReportMode::Season {
        audit(&world, request.competition_slug.as_deref()).len()
    } else {
        0
    };
    Ok(SimulationReport {
        text,
        inconsistencies,
    })
}

fn simulate(request: &ReportRequest) -> Result<WorldState, ReportError> {
    let nation = request.nation_code.trim().to_uppercase();
    let mut world = match start_campaign(StartCampaignRequest {
        seed: request.seed,
        season_year: request.season_year,
        merged_pack: None,
        managed_club_slug: None,
        playable_nation_slugs: vec![nation.clone()],
        generate_nation_codes: vec![nation.clone()],
        user_packs: Vec::new(),
        live_cup_draws: false,
        ..Default::default()
    }) {
        Ok(world) => world,
        Err(CampaignError::Pack(
            crate::pack::PackError::NoTeams | crate::pack::PackError::NoCompetitions,
        )) => {
            return Err(ReportError::EmptyNation(nation));
        }
        Err(error) => return Err(error.into()),
    };

    if let Some(slug) = &request.club_slug {
        if !world.club_slugs.iter().any(|candidate| candidate == slug) {
            return Err(ReportError::UnknownClub(slug.clone()));
        }
    }
    if let Some(slug) = &request.competition_slug {
        if competition_id_by_slug(&world, slug).is_none() {
            return Err(ReportError::UnknownCompetition(slug.clone()));
        }
    }

    match request.mode {
        ReportMode::Match => {
            let fixture_id = pick_match(&world, request)?;
            let day = world
                .fixtures
                .iter()
                .find(|fixture| fixture.id == fixture_id)
                .map(|fixture| fixture.day_index)
                .ok_or(ReportError::NoFixtures)?;
            advance_through_day(&mut world, day);
        }
        ReportMode::Season => advance_full_season(&mut world),
    }
    Ok(world)
}

fn advance_through_day(world: &mut WorldState, day: u32) {
    if world.day_index > day {
        return;
    }
    let days = day - world.day_index + 1;
    advance_days(world, days);
}

fn advance_full_season(world: &mut WorldState) {
    for _ in 0..800 {
        let Some(next) = world
            .fixtures
            .iter()
            .filter(|fixture| !fixture.played)
            .map(|fixture| fixture.day_index)
            .min()
        else {
            if crate::postponed::has_postponed_editions(world) && world.day_index < 366 {
                advance_days(world, 1);
                continue;
            }
            return;
        };
        let played_before = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.played)
            .count();
        let len_before = world.fixtures.len();
        if next >= world.day_index {
            advance_through_day(world, next);
        } else {
            advance_days(world, 1);
        }
        let played_after = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.played)
            .count();
        if played_after == played_before && world.fixtures.len() == len_before {
            return;
        }
    }
}

struct DivisionSummary {
    name: String,
    champion: String,
    points: u16,
    promoted: Vec<String>,
    relegated: Vec<String>,
}

struct SeasonNote {
    year: u16,
    played: usize,
    divisions: Vec<DivisionSummary>,
    issues: Vec<String>,
}

fn run_many(request: &ReportRequest, seasons: u32) -> Result<SimulationReport, ReportError> {
    let mut world = simulate(request)?;
    let filter = request.competition_slug.as_deref();
    let mut baseline = fixture_counts(&world);
    // Phase competitions are created during the season and removed when the next
    // season opens, so only the competitions defined by the packs are compared.
    let base_competitions = |world: &crate::world::WorldState| {
        world
            .competitions
            .iter()
            .filter(|competition| competition.parent_slug.is_empty())
            .count()
    };
    let mut comp_count = base_competitions(&world);
    let mut notes = vec![note_for(&world, filter, Vec::new())];
    let mut pending = Vec::new();

    for _ in 1..seasons {
        if notes.last().is_some_and(|note| {
            note.issues
                .iter()
                .any(|issue| issue.contains("por disputar"))
        }) {
            notes
                .last_mut()
                .expect("note")
                .issues
                .push("temporada incompleta; a seguinte não abriu".into());
            break;
        }
        let opened = world.season_year.saturating_add(1);
        if let Err(error) = crate::next_season::start_next_season(&mut world) {
            notes
                .last_mut()
                .expect("note")
                .issues
                .push(format!("não abriu {opened}: {error}"));
            break;
        }
        if base_competitions(&world) != comp_count {
            pending.push(format!(
                "competições passaram de {comp_count} para {} ao abrir {opened}",
                base_competitions(&world)
            ));
            comp_count = base_competitions(&world);
        }
        advance_full_season(&mut world);
        let mut issues = std::mem::take(&mut pending);
        issues.extend(fixture_drift(&world, &baseline));
        if baseline.is_empty() {
            baseline = fixture_counts(&world);
        }
        notes.push(note_for(&world, filter, issues));
    }

    let inconsistencies = notes.iter().map(|note| note.issues.len()).sum();
    let text = if request.markdown {
        render_many_markdown(request, &world, &notes)
    } else {
        render_many(request, &world, &notes)
    };
    Ok(SimulationReport {
        text,
        inconsistencies,
    })
}

fn note_for(world: &WorldState, filter: Option<&str>, mut issues: Vec<String>) -> SeasonNote {
    issues.extend(audit(world, filter));
    SeasonNote {
        year: world.season_year,
        played: played_count(world, filter),
        divisions: division_summaries(world, filter),
        issues,
    }
}

fn played_count(world: &WorldState, filter: Option<&str>) -> usize {
    world
        .fixtures
        .iter()
        .filter(|fixture| fixture.played)
        .filter(|fixture| competition_selected(world, fixture.competition_id, filter))
        .count()
}

fn fixture_counts(world: &WorldState) -> Vec<(String, usize)> {
    let mut counts: Vec<(String, usize)> = Vec::new();
    for fixture in world.fixtures.iter().filter(|fixture| fixture.played) {
        let slug = competition_slug(world, fixture.competition_id).to_owned();
        if let Some((_, count)) = counts.iter_mut().find(|(name, _)| *name == slug) {
            *count += 1;
        } else {
            counts.push((slug, 1));
        }
    }
    counts.sort();
    counts
}

fn fixture_drift(world: &WorldState, baseline: &[(String, usize)]) -> Vec<String> {
    let current = fixture_counts(world);
    let mut issues = Vec::new();
    for (slug, expected) in baseline {
        let found = current
            .iter()
            .find(|(name, _)| name == slug)
            .map(|(_, count)| *count)
            .unwrap_or(0);
        if found != *expected {
            let name = competition_name_by_slug(world, slug);
            issues.push(format!(
                "{name}: {expected} jogos na primeira temporada, {found} nesta"
            ));
        }
    }
    issues
}

fn division_summaries(world: &WorldState, filter: Option<&str>) -> Vec<DivisionSummary> {
    crate::next_season::division_outcomes(world)
        .into_iter()
        .filter(|outcome| competition_selected(world, outcome.competition_id, filter))
        .map(|outcome| DivisionSummary {
            name: competition_name(world, outcome.competition_id).to_owned(),
            champion: club_name(world, outcome.champion).to_owned(),
            points: outcome.champion_points,
            promoted: outcome
                .promoted
                .iter()
                .map(|club| club_name(world, *club).to_owned())
                .collect(),
            relegated: outcome
                .relegated
                .iter()
                .map(|club| club_name(world, *club).to_owned())
                .collect(),
        })
        .collect()
}

fn write_divisions(out: &mut String, divisions: &[DivisionSummary], indent: &str) {
    let labels = division_labels(
        &divisions
            .iter()
            .map(|division| division.name.clone())
            .collect::<Vec<_>>(),
    );
    for (index, (division, label)) in divisions.iter().zip(labels).enumerate() {
        if index > 0 {
            let _ = writeln!(out);
        }
        let _ = writeln!(out, "{indent}{label}");
        let _ = writeln!(
            out,
            "{indent}  {} {} ({})",
            field("campeão"),
            division.champion,
            division.points
        );
        if !division.promoted.is_empty() {
            let _ = writeln!(
                out,
                "{indent}  {} {}",
                field("promovidos"),
                division.promoted.join(", ")
            );
        }
        if !division.relegated.is_empty() {
            let _ = writeln!(
                out,
                "{indent}  {} {}",
                field("rebaixados"),
                division.relegated.join(", ")
            );
        }
    }
}

fn field(label: &str) -> String {
    let pad = 11usize.saturating_sub(label.chars().count());
    format!("{label}{}", " ".repeat(pad))
}

fn division_labels(names: &[String]) -> Vec<String> {
    if names.len() < 2 {
        return names.to_vec();
    }
    let shared = shared_prefix(names);
    names
        .iter()
        .map(|name| short_label(name, &shared))
        .collect()
}

fn shared_prefix(names: &[String]) -> String {
    let Some(first) = names.first() else {
        return String::new();
    };
    let mut prefix: String = first.clone();
    for name in names.iter().skip(1) {
        prefix = prefix
            .chars()
            .zip(name.chars())
            .take_while(|(left, right)| left == right)
            .map(|(left, _)| left)
            .collect();
    }
    prefix
}

fn short_label(name: &str, shared: &str) -> String {
    let mut cut = shared.len().min(name.len());
    if cut > 0 && !shared.ends_with(' ') {
        cut = shared.rfind(' ').map(|index| index + 1).unwrap_or(0);
    }
    let rest = name[cut..].trim();
    if rest.is_empty() {
        return name.to_owned();
    }
    if !rest.contains(' ') && rest.chars().count() <= 3 {
        let head = name[..cut].trim_end();
        if let Some(space) = head.rfind(' ') {
            return name[space + 1..].to_owned();
        }
    }
    rest.to_owned()
}

fn audit(world: &WorldState, filter: Option<&str>) -> Vec<String> {
    let mut issues = Vec::new();
    let unplayed = world
        .fixtures
        .iter()
        .filter(|fixture| !fixture.played)
        .filter(|fixture| competition_selected(world, fixture.competition_id, filter))
        .count();
    if unplayed > 0 {
        issues.push(format!("{unplayed} jogos por disputar"));
    }

    let mut seen = Vec::new();
    for fixture in world.fixtures.iter().filter(|fixture| fixture.played) {
        if !competition_selected(world, fixture.competition_id, filter) {
            continue;
        }
        if fixture.home == fixture.away {
            issues.push(format!("{} joga contra si", club_name(world, fixture.home)));
        }
        if !seen.contains(&fixture.competition_id) {
            seen.push(fixture.competition_id);
        }
    }
    for competition_id in seen {
        audit_competition(world, competition_id, &mut issues);
    }
    audit_squads(world, &mut issues);
    if issues.len() > 30 {
        let extra = issues.len() - 30;
        issues.truncate(30);
        issues.push(format!("e mais {extra}"));
    }
    issues
}

fn audit_competition(world: &WorldState, competition_id: CompetitionId, issues: &mut Vec<String>) {
    let name = competition_name(world, competition_id);
    let rows = world
        .standings(competition_id)
        .map(|rows| rows.to_vec())
        .unwrap_or_default();
    if rows.is_empty() {
        if round_robin_format(world, competition_id) {
            issues.push(format!("{name}: sem tabela depois dos jogos"));
        }
        return;
    }

    let competition = world
        .competitions
        .iter()
        .find(|competition| competition.id == competition_id);
    let slug = world
        .competition_slugs
        .get(competition_id.index())
        .map(String::as_str)
        .unwrap_or("");
    let mut counted: std::collections::HashSet<CompetitionId> = std::collections::HashSet::new();
    counted.insert(competition_id);
    if let Some(competition) = competition {
        if competition.parent_slug.is_empty() && competition.phases.len() > 1 {
            // The parent table of a multi-phase league accumulates its league phases.
            let prefix = format!("{slug}__PHASE__");
            for (index, child_slug) in world.competition_slugs.iter().enumerate() {
                if !child_slug.starts_with(&prefix) {
                    continue;
                }
                if let Some(child) = world.competitions.get(index) {
                    if !crate::world::format_is_cup(&child.format) {
                        counted.insert(child.id);
                    }
                }
            }
        } else if !competition.parent_slug.is_empty()
            && (slug.contains("__PHASE__Split__GROUP__")
                || slug.contains("__PHASE__Fase Dividida__GROUP__"))
        {
            // Split groups carry the points of the regular season.
            if let Some(parent) = world
                .competition_slugs
                .iter()
                .position(|item| item == &competition.parent_slug)
            {
                counted.insert(CompetitionId::from_raw(parent as u32));
            }
        }
    }

    let mut totals: Vec<(ClubId, u16, u32, u32)> = Vec::new();
    for fixture in world
        .fixtures
        .iter()
        .filter(|fixture| fixture.played && counted.contains(&fixture.competition_id))
    {
        add_fixture_total(
            &mut totals,
            fixture.home,
            fixture.home_goals,
            fixture.away_goals,
        );
        add_fixture_total(
            &mut totals,
            fixture.away,
            fixture.away_goals,
            fixture.home_goals,
        );
    }

    for row in &rows {
        let expected_points = u32::from(row.won) * 3 + u32::from(row.drawn);
        if u32::from(row.won) + u32::from(row.drawn) + u32::from(row.lost) != u32::from(row.played)
        {
            issues.push(format!(
                "{name}: {} tem J {} diferente de V {} E {} D {}",
                club_name(world, row.club_id),
                row.played,
                row.won,
                row.drawn,
                row.lost
            ));
        }
        if u32::from(row.points) != expected_points {
            issues.push(format!(
                "{name}: {} tem {} pts, a conta dá {expected_points}",
                club_name(world, row.club_id),
                row.points
            ));
        }
        let found = totals.iter().find(|(club, _, _, _)| *club == row.club_id);
        match found {
            Some((_, played, goals_for, goals_against))
                if *played != row.played
                    || *goals_for != u32::from(row.goals_for)
                    || *goals_against != u32::from(row.goals_against) =>
            {
                issues.push(format!(
                    "{name}: placares de {} não fecham com a tabela",
                    club_name(world, row.club_id)
                ));
            }
            None if row.played > 0 => {
                issues.push(format!(
                    "{name}: {} tem jogos na tabela e nenhum placar",
                    club_name(world, row.club_id)
                ));
            }
            _ => {}
        }
    }

    let format = world
        .competitions
        .get(competition_id.index())
        .map(|competition| competition.format.to_ascii_lowercase())
        .unwrap_or_default();
    if round_robin_name(&format) {
        let mut played_values: Vec<u16> = rows.iter().map(|row| row.played).collect();
        played_values.sort_unstable();
        played_values.dedup();
        if played_values.len() > 1 {
            issues.push(format!(
                "{name}: clubes terminaram com números de jogos diferentes"
            ));
        }
    }
}

fn round_robin_format(world: &WorldState, competition_id: CompetitionId) -> bool {
    world
        .competitions
        .get(competition_id.index())
        .is_some_and(|competition| round_robin_name(&competition.format.to_ascii_lowercase()))
}

fn round_robin_name(format: &str) -> bool {
    format.contains("round_robin") || format == "league"
}

fn add_fixture_total(
    totals: &mut Vec<(ClubId, u16, u32, u32)>,
    club: ClubId,
    goals_for: u32,
    goals_against: u32,
) {
    if let Some((_, played, gf, ga)) = totals.iter_mut().find(|(id, _, _, _)| *id == club) {
        *played = played.saturating_add(1);
        *gf = gf.saturating_add(goals_for);
        *ga = ga.saturating_add(goals_against);
    } else {
        totals.push((club, 1, goals_for, goals_against));
    }
}

fn audit_squads(world: &WorldState, issues: &mut Vec<String>) {
    let mut counts = vec![0_u16; world.clubs.len()];
    for athlete in &world.athletes {
        let Some(count) = counts.get_mut(athlete.club_id.index()) else {
            issues.push(format!("{} está num clube inválido", athlete.name));
            continue;
        };
        *count = count.saturating_add(1);
        if !(1..=20).contains(&athlete.ability) {
            issues.push(format!(
                "{} ficou com habilidade {}",
                athlete.name, athlete.ability
            ));
        }
    }
    for (index, count) in counts.iter().enumerate() {
        if *count < 11 {
            let name = world
                .clubs
                .get(index)
                .map(|club| club.name.as_str())
                .unwrap_or("");
            issues.push(format!("{name} ficou com {count} atletas"));
        }
    }
}

fn render_many(request: &ReportRequest, world: &WorldState, notes: &[SeasonNote]) -> String {
    let mut out = String::new();
    let _ = writeln!(
        out,
        "Stadion\nseed {} · {} · {}\n{} temporadas\n\nTemporadas",
        request.seed,
        request.nation_code.trim().to_uppercase(),
        request.season_year,
        notes.len()
    );
    for (index, note) in notes.iter().enumerate() {
        if index > 0 {
            let _ = writeln!(out);
        }
        let status = if note.issues.is_empty() {
            "ok"
        } else {
            "falhou"
        };
        let _ = writeln!(out, "{}  {} jogos  {status}", note.year, note.played);
        write_divisions(&mut out, &note.divisions, "  ");
    }
    let seasons: Vec<&[DivisionSummary]> =
        notes.iter().map(|note| note.divisions.as_slice()).collect();
    write_titles(&mut out, &seasons);
    push_issues(
        &mut out,
        notes.iter().flat_map(|note| {
            note.issues
                .iter()
                .map(|issue| format!("{}  {issue}", note.year))
        }),
    );
    let _ = writeln!(out, "\nTabela final  {}", world.season_year);
    push_tables(&mut out, world, request.competition_slug.as_deref());
    out
}

fn push_issues(out: &mut String, issues: impl Iterator<Item = String>) {
    let issues: Vec<String> = issues.collect();
    let _ = writeln!(out, "\nInconsistências");
    if issues.is_empty() {
        let _ = writeln!(out, "nenhuma");
        return;
    }
    for issue in issues {
        let _ = writeln!(out, "- {issue}");
    }
}

fn pick_match(world: &WorldState, request: &ReportRequest) -> Result<FixtureId, ReportError> {
    let club_id = request
        .club_slug
        .as_ref()
        .and_then(|slug| club_id_by_slug(world, slug));
    let competition_id = request
        .competition_slug
        .as_ref()
        .and_then(|slug| competition_id_by_slug(world, slug))
        .or_else(|| primary_league_id(world));

    world
        .fixtures
        .iter()
        .filter(|fixture| match club_id {
            None => true,
            Some(club) => fixture.home == club || fixture.away == club,
        })
        .filter(|fixture| match competition_id {
            None => true,
            Some(competition) => fixture_in_competition(world, fixture.competition_id, competition),
        })
        .min_by_key(|fixture| (fixture.day_index, fixture.id.raw()))
        .map(|fixture| fixture.id)
        .ok_or(ReportError::NoFixtures)
}

fn render(world: &WorldState, request: &ReportRequest) -> String {
    let mut out = String::new();
    let _ = writeln!(
        out,
        "Stadion\nseed {} · {} · {}",
        request.seed,
        request.nation_code.trim().to_uppercase(),
        request.season_year
    );
    match request.mode {
        ReportMode::Match => {
            if let Some(fixture) = played_target(world, request) {
                let _ = writeln!(out, "\nJogo");
                push_score_group(&mut out, world, &[fixture]);
            }
        }
        ReportMode::Season => {
            let played = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.played)
                .filter(|fixture| {
                    competition_selected(
                        world,
                        fixture.competition_id,
                        request.competition_slug.as_deref(),
                    )
                })
                .count();
            let _ = writeln!(out, "{played} jogos\n\nPlacares");
            push_season_scores(&mut out, world, request.competition_slug.as_deref());
            let _ = writeln!(out, "\nTabelas");
            push_tables(&mut out, world, request.competition_slug.as_deref());
            push_summary(&mut out, world, request.competition_slug.as_deref());
            push_issues(
                &mut out,
                audit(world, request.competition_slug.as_deref()).into_iter(),
            );
        }
    }
    out
}

fn played_target<'a>(
    world: &'a WorldState,
    request: &ReportRequest,
) -> Option<&'a crate::world::Fixture> {
    let Ok(target) = pick_match(world, request) else {
        return None;
    };
    world
        .fixtures
        .iter()
        .find(|fixture| fixture.id == target && fixture.played)
}

fn push_season_scores(out: &mut String, world: &WorldState, competition: Option<&str>) {
    let mut fixtures: Vec<_> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.played)
        .filter(|fixture| competition_selected(world, fixture.competition_id, competition))
        .collect();
    fixtures.sort_by_key(|fixture| {
        (
            fixture.day_index,
            competition_slug(world, fixture.competition_id).to_owned(),
            fixture.round,
            fixture.id.raw(),
        )
    });

    let mut index = 0;
    while index < fixtures.len() {
        let day = fixtures[index].day_index;
        let competition_id = fixtures[index].competition_id;
        let round = fixtures[index].round;
        let end = fixtures[index..]
            .iter()
            .position(|fixture| {
                fixture.day_index != day
                    || fixture.competition_id != competition_id
                    || fixture.round != round
            })
            .map_or(fixtures.len(), |offset| index + offset);
        push_score_group(out, world, &fixtures[index..end]);
        index = end;
    }
}

fn push_score_group(out: &mut String, world: &WorldState, fixtures: &[&crate::world::Fixture]) {
    let Some(first) = fixtures.first() else {
        return;
    };
    let date = calendar_date(world.season_year, first.day_index);
    let competition = competition_name(world, first.competition_id);
    let _ = writeln!(out, "{date} · {competition} · rodada {}", first.round);
    for fixture in fixtures {
        let home = club_name(world, fixture.home);
        let away = club_name(world, fixture.away);
        let _ = writeln!(
            out,
            "  {home:<28} {:>2} x {:<2} {away}",
            fixture.home_goals, fixture.away_goals
        );
    }
}

fn push_summary(out: &mut String, world: &WorldState, competition: Option<&str>) {
    let _ = writeln!(out, "\nResumo");
    let divisions = division_summaries(world, competition);
    if divisions.is_empty() {
        let _ = writeln!(out, "nenhuma divisão");
        return;
    }
    write_divisions(out, &divisions, "");
    write_titles(out, &[divisions.as_slice()]);
}

fn write_titles(out: &mut String, seasons: &[&[DivisionSummary]]) {
    let _ = writeln!(out, "\nTítulos");
    let boards = title_boards(seasons);
    if boards.is_empty() {
        let _ = writeln!(out, "nenhum");
        return;
    }
    let labels = division_labels(
        &boards
            .iter()
            .map(|board| board.name.clone())
            .collect::<Vec<_>>(),
    );
    for (index, (board, label)) in boards.iter().zip(labels).enumerate() {
        if index > 0 {
            let _ = writeln!(out);
        }
        let _ = writeln!(out, "{label}");
        let _ = writeln!(out, "     clube                        títulos");
        for (place, (club, titles)) in board.rows.iter().enumerate() {
            let pad = 28usize.saturating_sub(club.chars().count());
            let _ = writeln!(
                out,
                "{:>2}  {club}{} {titles:>3}",
                place + 1,
                " ".repeat(pad)
            );
        }
    }
}

struct TitleBoard {
    name: String,
    rows: Vec<(String, u16)>,
}

fn title_boards(seasons: &[&[DivisionSummary]]) -> Vec<TitleBoard> {
    let mut order = Vec::new();
    let mut counts: Vec<Vec<(String, u16)>> = Vec::new();
    for season in seasons {
        for division in *season {
            let index = order
                .iter()
                .position(|name: &String| name == &division.name)
                .unwrap_or_else(|| {
                    order.push(division.name.clone());
                    counts.push(Vec::new());
                    order.len() - 1
                });
            let rows = &mut counts[index];
            if let Some((_, titles)) = rows.iter_mut().find(|(club, _)| club == &division.champion)
            {
                *titles = titles.saturating_add(1);
            } else {
                rows.push((division.champion.clone(), 1));
            }
        }
    }
    order
        .into_iter()
        .zip(counts)
        .map(|(name, mut rows)| {
            rows.sort_by(|left, right| right.1.cmp(&left.1).then(left.0.cmp(&right.0)));
            TitleBoard { name, rows }
        })
        .collect()
}

fn push_tables(out: &mut String, world: &WorldState, competition: Option<&str>) {
    let mut indexes: Vec<usize> = (0..world.competitions.len()).collect();
    indexes.sort_by_key(|&index| {
        let comp = &world.competitions[index];
        (
            comp.tier,
            !comp.parent_slug.is_empty(),
            comp.name.clone(),
            index,
        )
    });
    for index in indexes {
        let Some(slug) = world.competition_slugs.get(index) else {
            continue;
        };
        let comp_id = world.competitions[index].id;
        if !competition_selected(world, comp_id, competition) {
            continue;
        }
        let Some(table) = standings_view(world, slug) else {
            continue;
        };
        if table.rows.iter().all(|row| row.played == 0) {
            continue;
        }
        let _ = writeln!(out, "# {}", world.competitions[index].name);
        let _ = writeln!(
            out,
            "     clube                           J    V    E    D     GP-GC   Pts"
        );
        for (place, row) in table.rows.iter().enumerate() {
            let name = club_name_by_slug(world, &row.club_slug);
            let _ = writeln!(
                out,
                "{:>2}  {:<28} {:>3}  {:>3}  {:>3}  {:>3}  {:>3}-{:<3}  {:>3}",
                place + 1,
                name,
                row.played,
                row.won,
                row.drawn,
                row.lost,
                row.goals_for,
                row.goals_against,
                row.points
            );
        }
    }
}

fn competition_selected(world: &WorldState, id: CompetitionId, filter: Option<&str>) -> bool {
    let Some(filter) = filter else {
        return true;
    };
    let slug = competition_slug(world, id);
    if slug == filter || slug.starts_with(&format!("{filter}__")) {
        return true;
    }
    world
        .competitions
        .get(id.index())
        .is_some_and(|competition| competition.parent_slug == filter)
}

fn fixture_in_competition(
    world: &WorldState,
    fixture_comp: CompetitionId,
    selected: CompetitionId,
) -> bool {
    if fixture_comp == selected {
        return true;
    }
    let selected_slug = competition_slug(world, selected);
    competition_selected(world, fixture_comp, Some(selected_slug))
}

fn primary_league_id(world: &WorldState) -> Option<CompetitionId> {
    world
        .competitions
        .iter()
        .filter(|competition| competition.parent_slug.is_empty())
        .filter(|competition| {
            let format = competition.format.to_ascii_lowercase();
            format.contains("round_robin") || format == "league"
        })
        .min_by_key(|competition| (competition.tier, competition.id.raw()))
        .map(|competition| competition.id)
}

fn club_id_by_slug(world: &WorldState, slug: &str) -> Option<ClubId> {
    world
        .club_slugs
        .iter()
        .position(|candidate| candidate == slug)
        .map(|index| ClubId::from_raw(index as u32))
}

fn competition_id_by_slug(world: &WorldState, slug: &str) -> Option<CompetitionId> {
    world
        .competition_slugs
        .iter()
        .position(|candidate| candidate == slug)
        .map(|index| CompetitionId::from_raw(index as u32))
}

fn competition_slug(world: &WorldState, id: CompetitionId) -> &str {
    world
        .competition_slugs
        .get(id.index())
        .map(String::as_str)
        .unwrap_or("")
}

fn competition_name(world: &WorldState, id: CompetitionId) -> &str {
    world
        .competitions
        .get(id.index())
        .map(|competition| competition.name.as_str())
        .unwrap_or("")
}

fn club_name(world: &WorldState, id: ClubId) -> &str {
    world
        .clubs
        .get(id.index())
        .map(|club| club.name.as_str())
        .unwrap_or("")
}

fn competition_name_by_slug(world: &WorldState, slug: &str) -> String {
    competition_id_by_slug(world, slug)
        .map(|id| competition_name(world, id).to_owned())
        .unwrap_or_else(|| slug.to_owned())
}

fn club_name_by_slug(world: &WorldState, slug: &str) -> String {
    club_id_by_slug(world, slug)
        .map(|id| club_name(world, id).to_owned())
        .unwrap_or_else(|| slug.to_owned())
}

fn md(text: &str) -> String {
    text.replace('|', "\\|").replace('\n', " ")
}

fn render_markdown(world: &WorldState, request: &ReportRequest) -> String {
    let mut out = String::new();
    let nation = request.nation_code.trim().to_uppercase();
    let _ = writeln!(out, "# Stadion\n");
    let _ = writeln!(out, "| Campo | Valor |");
    let _ = writeln!(out, "| --- | --- |");
    let _ = writeln!(out, "| Seed | {} |", request.seed);
    let _ = writeln!(out, "| Nação | {} |", md(&nation));
    let _ = writeln!(out, "| Ano | {} |", request.season_year);
    match request.mode {
        ReportMode::Match => {
            if let Some(fixture) = played_target(world, request) {
                let _ = writeln!(out, "\n## Jogo\n");
                push_markdown_scores(&mut out, world, &[fixture]);
            }
        }
        ReportMode::Season => {
            let played = played_count(world, request.competition_slug.as_deref());
            let _ = writeln!(out, "| Jogos | {played} |");
            let _ = writeln!(out, "\n## Placares\n");
            push_markdown_season_scores(&mut out, world, request.competition_slug.as_deref());
            let _ = writeln!(out, "\n## Tabelas\n");
            push_markdown_tables(&mut out, world, request.competition_slug.as_deref(), "###");
            let divisions = division_summaries(world, request.competition_slug.as_deref());
            let _ = writeln!(out, "\n## Resumo\n");
            write_markdown_divisions(&mut out, &divisions, "###");
            write_markdown_titles(&mut out, &[divisions.as_slice()]);
            push_markdown_issues(
                &mut out,
                audit(world, request.competition_slug.as_deref()).into_iter(),
            );
        }
    }
    out
}

fn render_many_markdown(
    request: &ReportRequest,
    world: &WorldState,
    notes: &[SeasonNote],
) -> String {
    let mut out = String::new();
    let nation = request.nation_code.trim().to_uppercase();
    let _ = writeln!(out, "# Stadion\n");
    let _ = writeln!(out, "| Campo | Valor |");
    let _ = writeln!(out, "| --- | --- |");
    let _ = writeln!(out, "| Seed | {} |", request.seed);
    let _ = writeln!(out, "| Nação | {} |", md(&nation));
    let _ = writeln!(out, "| Ano inicial | {} |", request.season_year);
    let _ = writeln!(out, "| Temporadas | {} |", notes.len());
    let _ = writeln!(out, "\n## Temporadas\n");
    for note in notes {
        let status = if note.issues.is_empty() {
            "ok"
        } else {
            "falhou"
        };
        let _ = writeln!(out, "### {}\n", note.year);
        let _ = writeln!(out, "{} jogos · {status}\n", note.played);
        write_markdown_divisions(&mut out, &note.divisions, "####");
    }
    let seasons: Vec<&[DivisionSummary]> =
        notes.iter().map(|note| note.divisions.as_slice()).collect();
    write_markdown_titles(&mut out, &seasons);
    push_markdown_issues(
        &mut out,
        notes.iter().flat_map(|note| {
            note.issues
                .iter()
                .map(|issue| format!("{} · {issue}", note.year))
        }),
    );
    let _ = writeln!(out, "\n## Tabela final\n");
    let _ = writeln!(out, "{}\n", world.season_year);
    push_markdown_tables(&mut out, world, request.competition_slug.as_deref(), "###");
    out
}

fn push_markdown_season_scores(out: &mut String, world: &WorldState, competition: Option<&str>) {
    let mut fixtures: Vec<_> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.played)
        .filter(|fixture| competition_selected(world, fixture.competition_id, competition))
        .collect();
    fixtures.sort_by_key(|fixture| {
        (
            fixture.day_index,
            competition_slug(world, fixture.competition_id).to_owned(),
            fixture.round,
            fixture.id.raw(),
        )
    });
    let mut index = 0;
    while index < fixtures.len() {
        let day = fixtures[index].day_index;
        let competition_id = fixtures[index].competition_id;
        let round = fixtures[index].round;
        let end = fixtures[index..]
            .iter()
            .position(|fixture| {
                fixture.day_index != day
                    || fixture.competition_id != competition_id
                    || fixture.round != round
            })
            .map_or(fixtures.len(), |offset| index + offset);
        push_markdown_scores(out, world, &fixtures[index..end]);
        index = end;
    }
}

fn push_markdown_scores(out: &mut String, world: &WorldState, fixtures: &[&crate::world::Fixture]) {
    let Some(first) = fixtures.first() else {
        return;
    };
    let date = calendar_date(world.season_year, first.day_index);
    let competition = md(competition_name(world, first.competition_id));
    let _ = writeln!(out, "### {date} · {competition} · rodada {}\n", first.round);
    let _ = writeln!(out, "| Casa | Placar | Fora |");
    let _ = writeln!(out, "| --- | --- | --- |");
    for fixture in fixtures {
        let home = md(club_name(world, fixture.home));
        let away = md(club_name(world, fixture.away));
        let _ = writeln!(
            out,
            "| {home} | {} x {} | {away} |",
            fixture.home_goals, fixture.away_goals
        );
    }
    let _ = writeln!(out);
}

fn push_markdown_tables(
    out: &mut String,
    world: &WorldState,
    competition: Option<&str>,
    heading: &str,
) {
    let mut indexes: Vec<usize> = (0..world.competitions.len()).collect();
    indexes.sort_by_key(|&index| {
        let comp = &world.competitions[index];
        (
            comp.tier,
            !comp.parent_slug.is_empty(),
            comp.name.clone(),
            index,
        )
    });
    for index in indexes {
        let Some(slug) = world.competition_slugs.get(index) else {
            continue;
        };
        let comp_id = world.competitions[index].id;
        if !competition_selected(world, comp_id, competition) {
            continue;
        }
        let Some(table) = standings_view(world, slug) else {
            continue;
        };
        if table.rows.iter().all(|row| row.played == 0) {
            continue;
        }
        let _ = writeln!(out, "{heading} {}\n", md(&world.competitions[index].name));
        let _ = writeln!(out, "| # | Clube | J | V | E | D | GP | GC | Pts |");
        let _ = writeln!(
            out,
            "| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"
        );
        for (place, row) in table.rows.iter().enumerate() {
            let name = md(&club_name_by_slug(world, &row.club_slug));
            let _ = writeln!(
                out,
                "| {} | {name} | {} | {} | {} | {} | {} | {} | {} |",
                place + 1,
                row.played,
                row.won,
                row.drawn,
                row.lost,
                row.goals_for,
                row.goals_against,
                row.points
            );
        }
        let _ = writeln!(out);
    }
}

fn write_markdown_divisions(out: &mut String, divisions: &[DivisionSummary], heading: &str) {
    if divisions.is_empty() {
        let _ = writeln!(out, "Nenhuma divisão.\n");
        return;
    }
    let labels = division_labels(
        &divisions
            .iter()
            .map(|division| division.name.clone())
            .collect::<Vec<_>>(),
    );
    for (division, label) in divisions.iter().zip(labels) {
        let _ = writeln!(out, "{heading} {}\n", md(&label));
        let _ = writeln!(out, "| Campo | Valor |");
        let _ = writeln!(out, "| --- | --- |");
        let _ = writeln!(
            out,
            "| Campeão | {} ({}) |",
            md(&division.champion),
            division.points
        );
        if !division.promoted.is_empty() {
            let promoted = division
                .promoted
                .iter()
                .map(|club| md(club))
                .collect::<Vec<_>>()
                .join(", ");
            let _ = writeln!(out, "| Promovidos | {promoted} |");
        }
        if !division.relegated.is_empty() {
            let relegated = division
                .relegated
                .iter()
                .map(|club| md(club))
                .collect::<Vec<_>>()
                .join(", ");
            let _ = writeln!(out, "| Rebaixados | {relegated} |");
        }
        let _ = writeln!(out);
    }
}

fn write_markdown_titles(out: &mut String, seasons: &[&[DivisionSummary]]) {
    let _ = writeln!(out, "## Títulos\n");
    let boards = title_boards(seasons);
    if boards.is_empty() {
        let _ = writeln!(out, "Nenhum.\n");
        return;
    }
    let labels = division_labels(
        &boards
            .iter()
            .map(|board| board.name.clone())
            .collect::<Vec<_>>(),
    );
    for (board, label) in boards.iter().zip(labels) {
        let _ = writeln!(out, "### {}\n", md(&label));
        let _ = writeln!(out, "| # | Clube | Títulos |");
        let _ = writeln!(out, "| ---: | --- | ---: |");
        for (place, (club, titles)) in board.rows.iter().enumerate() {
            let _ = writeln!(out, "| {} | {} | {titles} |", place + 1, md(club));
        }
        let _ = writeln!(out);
    }
}

fn push_markdown_issues(out: &mut String, issues: impl Iterator<Item = String>) {
    let issues: Vec<String> = issues.collect();
    let _ = writeln!(out, "## Inconsistências\n");
    if issues.is_empty() {
        let _ = writeln!(out, "Nenhuma.");
        return;
    }
    for issue in issues {
        let _ = writeln!(out, "- {}", md(&issue));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn brb(mode: ReportMode) -> ReportRequest {
        ReportRequest {
            seed: 42,
            season_year: 2026,
            nation_code: "BRB".into(),
            mode,
            club_slug: None,
            competition_slug: None,
            seasons: 1,
            markdown: false,
        }
    }

    #[test]
    fn match_report_prints_one_score() {
        let report = run_report(&brb(ReportMode::Match)).unwrap();
        assert!(report.text.contains("seed 42 · BRB · 2026"));
        assert!(report.text.contains("Jogo"));
        assert!(report.text.contains("Divisão 1 · Barbados"));
        assert_eq!(report.text.matches(" x ").count(), 1);
        assert_eq!(report.inconsistencies, 0);
    }

    #[test]
    fn season_report_is_complete_and_stable() {
        let request = brb(ReportMode::Season);
        let world = simulate(&request).unwrap();
        assert!(!world.fixtures.is_empty());
        assert!(world.fixtures.iter().all(|fixture| fixture.played));

        let first = render(&world, &request);
        let second = run_report(&request).unwrap();
        assert_eq!(first, second.text);
        assert_eq!(second.inconsistencies, 0);
        assert!(first.contains("Placares"));
        assert!(first.contains("Tabelas"));
        assert!(first.contains("Resumo"));
        assert!(first.contains("Títulos"));
        assert!(!first.starts_with("# Stadion"));
        assert!(first.contains("Divisão 1 · Barbados\n  campeão"));
        assert!(!first.contains("promovidos"));
        assert!(!first.contains("rebaixados"));
        assert!(first.contains("# Divisão 1 · Barbados"));
        assert!(first.matches(" x ").count() >= 42);
    }

    #[test]
    fn season_filter_keeps_one_competition() {
        let mut request = brb(ReportMode::Season);
        request.competition_slug = Some("brb_div_1".into());
        let report = run_report(&request).unwrap();
        assert!(report.text.contains("Divisão 1 · Barbados"));
        assert!(!report.text.contains("Barbados National Cup"));
        assert!(report
            .text
            .starts_with("Stadion\nseed 42 · BRB · 2026\n132 jogos"));
    }

    #[test]
    fn many_seasons_repeat_and_stay_consistent() {
        let mut request = brb(ReportMode::Season);
        request.seasons = 3;
        let report = run_report(&request).unwrap();
        let again = run_report(&request).unwrap();
        assert_eq!(report.text, again.text);
        assert!(report.text.contains("3 temporadas"));
        assert!(report.text.contains("2026"));
        assert!(report.text.contains("2028"));
        assert!(report.text.contains("campeão"));
        assert!(report.text.contains("Títulos"));
        assert!(report.text.contains("nenhuma"));
        assert_eq!(report.inconsistencies, 0);
    }

    #[test]
    fn summary_lists_each_division() {
        let pack = serde_json::json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "Alpha", "reputation": 6000, "balance": 1, "countryId": "FIC" },
                { "id": "b", "name": "Beta", "reputation": 5000, "balance": 1, "countryId": "FIC" },
                { "id": "c", "name": "Gamma", "reputation": 4000, "balance": 1, "countryId": "FIC" },
                { "id": "d", "name": "Delta", "reputation": 3000, "balance": 1, "countryId": "FIC" },
                { "id": "e", "name": "Echo", "reputation": 2000, "balance": 1, "countryId": "FIC" },
                { "id": "f", "name": "Foxtrot", "reputation": 1500, "balance": 1, "countryId": "FIC" },
                { "id": "g", "name": "Golf", "reputation": 1200, "balance": 1, "countryId": "FIC" },
                { "id": "h", "name": "Hotel", "reputation": 1000, "balance": 1, "countryId": "FIC" }
            ],
            "athletes": [],
            "competitions": [
                {
                    "id": "div1",
                    "name": "Primeira",
                    "format": "league_round_robin",
                    "tier": 1,
                    "teamIds": ["a", "b", "c", "d"],
                    "relegationSlots": 1,
                    "pyramidId": "country:FIC"
                },
                {
                    "id": "div2",
                    "name": "Segunda",
                    "format": "league_round_robin",
                    "tier": 2,
                    "teamIds": ["e", "f", "g", "h"],
                    "promotionSlots": 1,
                    "pyramidId": "country:FIC"
                }
            ]
        });
        let mut world = crate::pack::world_from_pack_value(pack, 1, 2026).unwrap();
        write_table(&mut world, 0, &[(0, 9), (1, 6), (2, 3), (3, 0)]);
        write_table(&mut world, 1, &[(4, 9), (5, 6), (6, 3), (7, 0)]);
        let mut text = String::new();
        write_divisions(&mut text, &division_summaries(&world, None), "");
        assert_eq!(
            text,
            "\
Primeira
  campeão     Alpha (9)
  rebaixados  Delta

Segunda
  campeão     Echo (9)
  promovidos  Echo
"
        );
        let filtered = division_summaries(&world, Some("div1"));
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].name, "Primeira");
    }

    #[test]
    fn titles_rank_each_division() {
        let season = |pairs: &[(&str, &str)]| -> Vec<DivisionSummary> {
            pairs
                .iter()
                .map(|(name, champion)| DivisionSummary {
                    name: (*name).to_owned(),
                    champion: (*champion).to_owned(),
                    points: 60,
                    promoted: Vec::new(),
                    relegated: Vec::new(),
                })
                .collect()
        };
        let seasons = [
            season(&[
                ("Campeonato Brasileiro Série A", "Goiânia"),
                ("Campeonato Brasileiro Série B", "Aracaju"),
            ]),
            season(&[
                ("Campeonato Brasileiro Série A", "Goiânia"),
                ("Campeonato Brasileiro Série B", "Santos"),
            ]),
            season(&[
                ("Campeonato Brasileiro Série A", "Santos"),
                ("Campeonato Brasileiro Série B", "Aracaju"),
            ]),
        ];
        let refs: Vec<&[DivisionSummary]> = seasons.iter().map(Vec::as_slice).collect();
        let mut text = String::new();
        write_titles(&mut text, &refs);
        let header = format!("     clube{}títulos", " ".repeat(24));
        let row = |rank: &str, club: &str, gap: usize, titles: &str| {
            format!("{rank}{club}{}{titles}", " ".repeat(gap))
        };
        assert_eq!(
            text,
            format!(
                "\nTítulos\nSérie A\n{header}\n{}\n{}\n\nSérie B\n{header}\n{}\n{}\n",
                row(" 1  ", "Goiânia", 24, "2"),
                row(" 2  ", "Santos", 25, "1"),
                row(" 1  ", "Aracaju", 24, "2"),
                row(" 2  ", "Santos", 25, "1"),
            )
        );
    }

    #[test]
    fn division_labels_keep_the_series_letter() {
        let labels = division_labels(&[
            "Campeonato Brasileiro Série A".into(),
            "Campeonato Brasileiro Série B".into(),
            "Campeonato Brasileiro Série C".into(),
        ]);
        assert_eq!(
            labels,
            vec![
                "Série A".to_owned(),
                "Série B".to_owned(),
                "Série C".to_owned()
            ]
        );
    }

    fn write_table(world: &mut WorldState, competition_index: usize, rows: &[(u32, u16)]) {
        let competition_id = world.competitions[competition_index].id;
        let table = world.standings_mut(competition_id).unwrap();
        for (index, (club, points)) in rows.iter().enumerate() {
            table[index] = crate::world::StandingRow {
                club_id: ClubId::from_raw(*club),
                played: 3,
                won: *points / 3,
                drawn: 0,
                lost: 3 - (*points / 3),
                goals_for: *points,
                goals_against: 0,
                points: *points,
            };
        }
    }

    #[test]
    fn markdown_season_is_a_structured_document() {
        let mut request = brb(ReportMode::Season);
        request.markdown = true;
        let report = run_report(&request).unwrap();
        let again = run_report(&request).unwrap();
        assert_eq!(report.text, again.text);
        assert!(report.text.starts_with("# Stadion\n"));
        assert!(report.text.contains("| Seed | 42 |"));
        assert!(report.text.contains("## Placares"));
        assert!(report.text.contains("| Casa | Placar | Fora |"));
        assert!(report.text.contains("## Tabelas"));
        assert!(report
            .text
            .contains("| # | Clube | J | V | E | D | GP | GC | Pts |"));
        assert!(report.text.contains("## Resumo"));
        assert!(report.text.contains("| Campeão |"));
        assert!(report.text.contains("## Títulos"));
        assert!(report.text.contains("| # | Clube | Títulos |"));
        assert!(report.text.contains("## Inconsistências"));
        assert!(report.text.contains("Nenhuma."));
        assert_eq!(report.inconsistencies, 0);
    }

    #[test]
    fn markdown_many_seasons_keeps_each_year() {
        let mut request = brb(ReportMode::Season);
        request.seasons = 3;
        request.markdown = true;
        let report = run_report(&request).unwrap();
        assert!(report.text.contains("| Temporadas | 3 |"));
        assert!(report.text.contains("## Temporadas"));
        assert!(report.text.contains("### 2026"));
        assert!(report.text.contains("### 2028"));
        assert!(report.text.contains("## Títulos"));
        assert!(report.text.contains("## Tabela final"));
        assert!(!report.text.contains("## Placares"));
        assert_eq!(report.inconsistencies, 0);
    }

    #[test]
    fn unknown_nation_fails() {
        let mut request = brb(ReportMode::Match);
        request.nation_code = "ZZZ".into();
        assert!(matches!(
            run_report(&request),
            Err(ReportError::EmptyNation(_))
        ));
    }
}
