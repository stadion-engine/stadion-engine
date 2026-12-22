use stadion_football::{
    start_campaign_with_progress, HistoryDirection, HistoryProgress, StartCampaignRequest,
};
use std::time::Instant;

fn main() {
    let years: u16 = std::env::args()
        .nth(1)
        .and_then(|value| value.parse().ok())
        .unwrap_or(2);
    let scope = std::env::args().nth(2).unwrap_or_else(|| "world".into());
    let all_codes: Vec<String> = {
        let data: serde_json::Value =
            serde_json::from_str(include_str!("../data/nations.json")).expect("nations");
        data["nations"]
            .as_array()
            .expect("list")
            .iter()
            .filter_map(|nation| nation["code"].as_str().map(str::to_owned))
            .collect()
    };
    let codes: Vec<String> = if scope == "bra" {
        vec!["BRA".into()]
    } else if let Some(limit) = scope.strip_prefix("n") {
        let limit: usize = limit.parse().unwrap_or(all_codes.len());
        let mut selected: Vec<String> = vec!["BRA".into()];
        for code in [
            "ARG", "URU", "CHI", "COL", "PER", "PAR", "ECU", "BOL", "VEN", "ENG", "ESP", "ITA",
            "GER", "FRA", "POR",
        ] {
            if selected.len() >= limit {
                break;
            }
            selected.push(code.into());
        }
        for code in &all_codes {
            if selected.len() >= limit {
                break;
            }
            if !selected.contains(code) {
                selected.push(code.clone());
            }
        }
        selected
    } else {
        all_codes
    };
    let continental = if scope != "bra" {
        vec!["SA".into()]
    } else {
        Vec::new()
    };

    let mut updates = 0usize;
    let started = Instant::now();
    let mut build_done = None;
    let world = start_campaign_with_progress(
        StartCampaignRequest {
            seed: 42,
            season_year: 2027,
            generate_nation_codes: codes,
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: continental,
            history_years: years,
            history_direction: HistoryDirection::Past,
            live_cup_draws: false,
            ..Default::default()
        },
        &mut |progress: HistoryProgress| {
            if build_done.is_none() {
                build_done = Some(started.elapsed());
            }
            updates += 1;
            let _ = progress;
        },
    )
    .expect("campaign");
    let total = started.elapsed();
    println!(
        "scope={scope} years={years} total={:.3}s before_history={:.3}s updates={updates} clubs={} athletes={} fixtures={} honours={} season={}",
        total.as_secs_f64(),
        build_done.unwrap_or(total).as_secs_f64(),
        world.clubs.len(),
        world.athletes.len(),
        world.fixtures.len(),
        world.honours.len(),
        world.season_year,
    );
    let mut fingerprint = String::new();
    for honour in &world.honours {
        fingerprint.push_str(&format!(
            "{}:{}:{}\n",
            honour.season_year,
            honour.competition_id,
            honour.champion.raw()
        ));
    }
    for record in &world.coefficient_history {
        fingerprint.push_str(&format!("{record:?}\n"));
    }
    for fixture in &world.fixtures {
        fingerprint.push_str(&format!(
            "{}:{}:{}:{}:{}\n",
            fixture.id.raw(),
            fixture.day_index,
            fixture.played,
            fixture.home_goals,
            fixture.away_goals
        ));
    }
    if let Ok(path) = std::env::var("FINGERPRINT") {
        std::fs::write(path, fingerprint).expect("write fingerprint");
    }
}
