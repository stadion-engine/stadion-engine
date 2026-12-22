//! `stadion save create` builds a campaign with the same request the desktop uses
//! and writes it as a playable `.stadion` campaign file.

use stadion_football::{
    encode_save, managed_overview, start_campaign_with_progress, HistoryDirection,
    StartCampaignRequest,
};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

const CONTINENTAL_CODES: [&str; 6] = ["SA", "EU", "NA", "AS", "AF", "OC"];

pub struct SaveOptions {
    output: PathBuf,
    seed: u32,
    year: u16,
    playable: Vec<String>,
    world: Option<Vec<String>>,
    continental: Vec<String>,
    club: Option<String>,
    history_years: u16,
    history_direction: HistoryDirection,
    history_reference: Option<String>,
    label: Option<String>,
    repeat: u32,
    force: bool,
}

pub fn save_help() -> &'static str {
    "\
  stadion save create --out ARQUIVO.stadion [opções]
  stadion clubs [--nation BRA]

save create  cria uma campanha jogável, como a criação de campanha do aplicativo
  --out ARQUIVO          arquivo .stadion a gravar
  --seed N               semente (padrão 42)
  --year N               ano da temporada jogável (padrão 2027)
  --playable BRA,ARG     países jogáveis (padrão BRA)
  --world BRA,ARG        países incluídos no mundo (padrão: todos os países do catálogo)
  --continental SA,EU    competições continentais (padrão: SA,EU,NA,AS,AF,OC; use none para nenhuma)
  --observer             modo observador, sem clube controlado (padrão)
  --club SLUG            clube controlado; use `stadion clubs` para ver os identificadores
  --history-years N      temporadas simuladas antes do início (0 a 40)
  --history-direction D  past ou future (padrão past)
  --history-reference CC país de referência para o início da temporada
  --label TEXTO          nome exibido na lista de saves
  --repeat N             gera a campanha N vezes e mostra a mediana do tempo
  --force                substitui o arquivo de saída se ele já existir

clubs        lista os identificadores dos clubes de um país"
}

fn split_codes(value: &str) -> Vec<String> {
    let mut codes = Vec::new();
    for part in value.split(',') {
        let code = part.trim().to_uppercase();
        if !code.is_empty() && !codes.contains(&code) {
            codes.push(code);
        }
    }
    codes
}

fn fail(message: impl AsRef<str>) -> ! {
    eprintln!("{}", message.as_ref());
    std::process::exit(2);
}

fn value_after<'a>(args: &'a [&str], index: usize, flag: &str) -> &'a str {
    match args.get(index + 1) {
        Some(value) if !value.starts_with("--") => value,
        _ => fail(format!("falta o valor de {flag}")),
    }
}

pub fn parse_save_args(args: &[&str]) -> SaveOptions {
    if args.first().copied() != Some("create") {
        fail("uso: stadion save create --out ARQUIVO.stadion [opções]");
    }
    let args = &args[1..];
    let mut output = None;
    let mut seed = 42;
    let mut year = 2027;
    let mut playable = vec!["BRA".to_owned()];
    let mut world = None;
    let mut continental = CONTINENTAL_CODES
        .iter()
        .map(|code| (*code).to_owned())
        .collect();
    let mut club = None;
    let mut history_years = 0;
    let mut history_direction = HistoryDirection::Past;
    let mut history_reference = None;
    let mut label = None;
    let mut repeat = 1;
    let mut force = false;

    let mut index = 0;
    while index < args.len() {
        let flag = args[index];
        match flag {
            "--observer" => {
                index += 1;
                continue;
            }
            "--force" => {
                force = true;
                index += 1;
                continue;
            }
            _ => {}
        }
        let value = value_after(args, index, flag);
        match flag {
            "--out" => output = Some(PathBuf::from(value)),
            "--seed" => {
                seed = value
                    .parse()
                    .unwrap_or_else(|_| fail("--seed precisa ser um número"))
            }
            "--year" => {
                year = value
                    .parse()
                    .unwrap_or_else(|_| fail("--year precisa ser um número"))
            }
            "--playable" => playable = split_codes(value),
            "--world" => world = Some(split_codes(value)),
            "--continental" => {
                continental = if value.eq_ignore_ascii_case("none") {
                    Vec::new()
                } else {
                    split_codes(value)
                }
            }
            "--club" => club = Some(value.trim().to_owned()),
            "--history-years" => {
                history_years = value
                    .parse()
                    .unwrap_or_else(|_| fail("--history-years precisa ser um número"))
            }
            "--history-direction" => {
                history_direction = match value.to_ascii_lowercase().as_str() {
                    "past" | "passado" => HistoryDirection::Past,
                    "future" | "futuro" => HistoryDirection::Future,
                    _ => fail("--history-direction aceita past ou future"),
                }
            }
            "--history-reference" => history_reference = Some(value.trim().to_uppercase()),
            "--label" => label = Some(value.to_owned()),
            "--repeat" => {
                repeat = value
                    .parse::<u32>()
                    .unwrap_or_else(|_| fail("--repeat precisa ser um número"))
                    .max(1)
            }
            other => fail(format!("opção desconhecida: {other}")),
        }
        index += 2;
    }

    let Some(output) = output else {
        fail("informe o arquivo de saída com --out ARQUIVO.stadion");
    };
    if args.contains(&"--observer") && club.is_some() {
        fail("use --observer ou --club, não os dois");
    }
    if playable.is_empty() {
        fail("--playable precisa de pelo menos um país");
    }
    if history_years > stadion_football::MAX_HISTORY_YEARS {
        fail(format!(
            "--history-years aceita no máximo {}",
            stadion_football::MAX_HISTORY_YEARS
        ));
    }

    SaveOptions {
        output,
        seed,
        year,
        playable,
        world,
        continental,
        club,
        history_years,
        history_direction,
        history_reference,
        label,
        repeat,
        force,
    }
}

fn output_path(path: &Path) -> PathBuf {
    if path
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("stadion"))
    {
        path.to_path_buf()
    } else {
        let mut name = path.as_os_str().to_owned();
        name.push(".stadion");
        PathBuf::from(name)
    }
}

/// Campaign file layout shared with the desktop: STDM, version, metadata length, JSON, world.
fn campaign_file(meta_json: &str, world: &[u8]) -> Vec<u8> {
    let meta = meta_json.as_bytes();
    let mut out = Vec::with_capacity(10 + meta.len() + world.len());
    out.extend_from_slice(b"STDM");
    out.extend_from_slice(&1_u16.to_le_bytes());
    out.extend_from_slice(&(meta.len() as u32).to_le_bytes());
    out.extend_from_slice(meta);
    out.extend_from_slice(world);
    out
}

fn iso_timestamp(time: SystemTime) -> String {
    let seconds = time
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    let days = (seconds / 86_400) as i64;
    let rest = seconds % 86_400;
    // Civil date from days since 1970-01-01.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { year + 1 } else { year };
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.000Z",
        rest / 3_600,
        (rest % 3_600) / 60,
        rest % 60
    )
}

fn peak_memory_kib() -> Option<u64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    status.lines().find_map(|line| {
        line.strip_prefix("VmHWM:")
            .and_then(|value| value.split_whitespace().next())
            .and_then(|value| value.parse().ok())
    })
}

fn direction_name(direction: HistoryDirection) -> &'static str {
    match direction {
        HistoryDirection::Past => "past",
        HistoryDirection::Future => "future",
    }
}

pub fn run_save_create(options: SaveOptions) {
    let output = output_path(&options.output);
    if output.exists() && !options.force {
        fail(format!(
            "{} já existe; use --force para substituir",
            output.display()
        ));
    }

    let known = stadion_football::catalog_nation_codes();
    for code in options
        .playable
        .iter()
        .chain(options.world.iter().flatten())
        .chain(options.history_reference.iter())
    {
        if !known.iter().any(|known| known.eq_ignore_ascii_case(code)) {
            fail(format!("país desconhecido: {code}"));
        }
    }
    if let Some(club) = &options.club {
        if stadion_football::nation_code_for_club(club).is_none() {
            fail(format!(
                "clube desconhecido: {club}; use `stadion clubs --nation PAÍS` para ver os identificadores"
            ));
        }
    }

    let mut world_codes = options.world.clone().unwrap_or(known);
    for code in &options.playable {
        if !world_codes.iter().any(|item| item == code) {
            world_codes.push(code.clone());
        }
    }

    let request = StartCampaignRequest {
        seed: options.seed,
        season_year: options.year,
        merged_pack: None,
        managed_club_slug: options.club.clone(),
        playable_nation_slugs: options.playable.clone(),
        generate_nation_codes: world_codes.clone(),
        user_packs: Vec::new(),
        live_cup_draws: true,
        history_years: options.history_years,
        history_direction: options.history_direction,
        continental_codes: options.continental.clone(),
        history_reference_nation: options.history_reference.clone(),
    };

    let profile = if cfg!(debug_assertions) {
        "debug"
    } else {
        "release"
    };
    println!("perfil de compilação: {profile}");
    println!(
        "configuração: seed={} ano={} jogáveis={} países no mundo={} continentais={} modo={} histórico={} {} referência={}",
        options.seed,
        options.year,
        options.playable.join(","),
        world_codes.len(),
        if options.continental.is_empty() {
            "nenhuma".to_owned()
        } else {
            options.continental.join(",")
        },
        options
            .club
            .as_ref()
            .map(|club| format!("clube {club}"))
            .unwrap_or_else(|| "observador".to_owned()),
        options.history_years,
        direction_name(options.history_direction),
        options
            .history_reference
            .clone()
            .unwrap_or_else(|| "automática".to_owned()),
    );

    let mut durations = Vec::new();
    let mut world = None;
    for run in 1..=options.repeat {
        let started = Instant::now();
        let generated = start_campaign_with_progress(request.clone(), &mut |_| {})
            .unwrap_or_else(|error| fail(format!("não foi possível criar a campanha: {error}")));
        let elapsed = started.elapsed().as_secs_f64();
        println!(
            "execução {run}/{}: geração em {elapsed:.3}s",
            options.repeat
        );
        durations.push(elapsed);
        world = Some(generated);
    }
    let mut sorted = durations.clone();
    sorted.sort_by(|left, right| left.total_cmp(right));
    let median = if sorted.len() % 2 == 1 {
        sorted[sorted.len() / 2]
    } else {
        (sorted[sorted.len() / 2 - 1] + sorted[sorted.len() / 2]) / 2.0
    };
    println!("mediana da geração: {median:.3}s");

    let world = world.expect("campaign");
    let overview = managed_overview(&world);
    let write_started = Instant::now();
    let world_bytes = encode_save(&world)
        .unwrap_or_else(|error| fail(format!("não foi possível serializar: {error}")));
    let stem = output
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or("campanha")
        .to_owned();
    let now = SystemTime::now();
    let created_at = iso_timestamp(now);
    let label = options.label.clone().unwrap_or_else(|| stem.clone());
    let meta = serde_json::json!({
        "id": format!("cli-{stem}-{}", now.duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)),
        "createdAt": created_at,
        "engineVersion": "0.0.0-dev",
        "sportId": "football",
        "sportVersion": "0.0.0-dev",
        "seed": options.seed,
        "label": label,
        "playableNationSlugs": overview.playable_nation_slugs,
    });
    let bytes = campaign_file(&meta.to_string(), &world_bytes);
    if let Some(parent) = output.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)
                .unwrap_or_else(|error| fail(format!("não criou {}: {error}", parent.display())));
        }
    }
    std::fs::write(&output, &bytes)
        .unwrap_or_else(|error| fail(format!("não gravou {}: {error}", output.display())));
    println!(
        "gravação do save: {:.3}s ({} bytes)",
        write_started.elapsed().as_secs_f64(),
        bytes.len()
    );
    println!(
        "estado: temporada {} dia {} clubes {} atletas {} jogos {} arquivos de temporadas {} modo {}",
        world.season_year,
        world.day_index,
        overview.club_count,
        overview.athlete_count,
        overview.fixture_count,
        world.season_archives.len(),
        overview
            .managed_club_slug
            .as_ref()
            .map(|club| format!("clube {club}"))
            .unwrap_or_else(|| "observador".to_owned()),
    );
    if let Some(kib) = peak_memory_kib() {
        println!("pico de memória: {:.1} MiB", kib as f64 / 1024.0);
    }
    println!("save gravado em {}", output.display());
}

pub fn run_clubs(args: &[&str]) {
    let mut nation = "BRA".to_owned();
    let mut index = 0;
    while index < args.len() {
        if args[index] == "--nation" {
            nation = value_after(args, index, "--nation").trim().to_uppercase();
            index += 2;
        } else {
            fail(format!("opção desconhecida: {}", args[index]));
        }
    }
    let catalog = stadion_football::list_nation_clubs(std::slice::from_ref(&nation));
    if catalog.clubs.is_empty() {
        fail(format!("país sem clubes: {nation}"));
    }
    for club in catalog.clubs {
        println!("{}\t{}", club.id, club.name);
    }
}
