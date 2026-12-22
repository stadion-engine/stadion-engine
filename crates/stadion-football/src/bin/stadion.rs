//! CLI over the same campaign loop the desktop uses.
//!
//! `stadion sim match` prints one score. `stadion sim season` prints every
//! score and the final tables.

mod save_command;

use stadion_football::{ReportError, ReportMode, ReportRequest};
use std::time::Instant;

fn main() {
    if let Err(error) = run() {
        eprintln!("{error}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), ReportError> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let words: Vec<&str> = args
        .iter()
        .map(String::as_str)
        .skip_while(|arg| *arg == "--")
        .collect();
    if matches!(words.first().copied(), Some("save" | "clubs")) {
        if words.iter().any(|arg| *arg == "--help" || *arg == "-h") {
            println!("{}", save_command::save_help());
            return Ok(());
        }
        if words[0] == "clubs" {
            save_command::run_clubs(&words[1..]);
        } else {
            save_command::run_save_create(save_command::parse_save_args(&words[1..]));
        }
        return Ok(());
    }
    let Some((request, output)) = parse_args(&args)? else {
        print_help();
        return Ok(());
    };

    let started = Instant::now();
    let report = stadion_football::run_report(&request)?;
    if request.markdown {
        let path = output.unwrap_or_else(|| default_markdown_path(&request));
        if let Err(error) = std::fs::write(&path, &report.text) {
            eprintln!("não gravou {path}: {error}");
            std::process::exit(1);
        }
        eprintln!("documento {path}");
    } else {
        print!("{}", report.text);
    }
    eprintln!("em {:.2}s", started.elapsed().as_secs_f64());
    if report.inconsistencies > 0 {
        std::process::exit(1);
    }
    Ok(())
}

fn parse_args(args: &[String]) -> Result<Option<(ReportRequest, Option<String>)>, ReportError> {
    let args: Vec<&str> = args
        .iter()
        .map(String::as_str)
        .skip_while(|arg| *arg == "--")
        .collect();
    if args.is_empty() || args.iter().any(|arg| *arg == "--help" || *arg == "-h") {
        return Ok(None);
    }

    let rest: &[&str] = if args[0] == "sim" {
        &args[1..]
    } else {
        eprintln!("comando desconhecido: {}", args[0]);
        print_help();
        std::process::exit(2);
    };
    if rest.is_empty() || rest.iter().any(|arg| *arg == "--help" || *arg == "-h") {
        return Ok(None);
    }

    let mode = match rest[0] {
        "match" | "--match" => ReportMode::Match,
        "season" | "--season" => ReportMode::Season,
        other => {
            eprintln!("comando desconhecido: {other}");
            print_help();
            std::process::exit(2);
        }
    };

    let mut seed = 42_u32;
    let mut year = 2027_u16;
    let mut nation = "BRA".to_owned();
    let mut club = None;
    let mut competition = None;
    let mut seasons = 1_u32;
    let mut markdown = false;
    let mut output = None;
    let mut index = 1;
    while index < rest.len() {
        let flag = rest[index];
        if flag == "--markdown" {
            markdown = true;
            index += 1;
            continue;
        }
        let value = rest.get(index + 1).copied().unwrap_or("");
        if value.is_empty() || value.starts_with('-') {
            eprintln!("falta o valor de {flag}");
            std::process::exit(2);
        }
        match flag {
            "--seed" => seed = value.parse().unwrap_or(42),
            "--year" => year = value.parse().unwrap_or(2027),
            "--nation" => nation = value.to_owned(),
            "--club" => club = Some(value.to_owned()),
            "--competition" => competition = Some(value.to_owned()),
            "--seasons" => seasons = value.parse().unwrap_or(1).max(1),
            "--out" => output = Some(value.to_owned()),
            other => {
                eprintln!("opção desconhecida: {other}");
                std::process::exit(2);
            }
        }
        index += 2;
    }
    if output.is_some() && !markdown {
        eprintln!("--out exige --markdown");
        std::process::exit(2);
    }

    Ok(Some((
        ReportRequest {
            seed,
            season_year: year,
            nation_code: nation,
            mode,
            club_slug: club,
            competition_slug: competition,
            seasons,
            markdown,
        },
        output,
    )))
}

fn default_markdown_path(request: &ReportRequest) -> String {
    let nation = request.nation_code.trim().to_uppercase();
    match (request.mode, request.seasons) {
        (ReportMode::Match, _) => format!("stadion-{nation}-{}-jogo.md", request.season_year),
        (ReportMode::Season, 1) => format!("stadion-{nation}-{}.md", request.season_year),
        (ReportMode::Season, seasons) => {
            format!(
                "stadion-{nation}-{}-{seasons}-temporadas.md",
                request.season_year
            )
        }
    }
}

fn help_text() -> &'static str {
    "\
stadion — simula o motor Rust do desktop, com seed fixa

Uso:
  stadion sim match  [--seed 42] [--nation BRA] [--year 2027] [--club SLUG] [--competition SLUG] [--markdown] [--out ARQUIVO]
  stadion sim season [--seed 42] [--nation BRA] [--year 2027] [--competition SLUG] [--seasons N] [--markdown] [--out ARQUIVO]
  stadion start

start      abre o aplicativo em modo de desenvolvimento
match      joga o primeiro jogo e imprime o placar
season     joga a temporada e imprime os placares e a tabela final
--seasons  repete N temporadas (20, 50, 100) e lista inconsistências
--markdown grava um documento Markdown com tabelas, resumo e títulos
--out      caminho do documento; exige --markdown"
}

fn print_help() {
    println!("{}\n{}", help_text(), save_command::save_help());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn owned(args: &[&str]) -> Vec<String> {
        args.iter().map(|arg| (*arg).to_owned()).collect()
    }

    #[test]
    fn sim_match_reads_seed_and_nation() {
        let (request, output) =
            parse_args(&owned(&["sim", "match", "--seed", "7", "--nation", "BRA"]))
                .unwrap()
                .unwrap();
        assert_eq!(request.mode, ReportMode::Match);
        assert_eq!(request.seed, 7);
        assert_eq!(request.nation_code, "BRA");
        assert_eq!(request.seasons, 1);
        assert!(!request.markdown);
        assert!(output.is_none());
    }

    #[test]
    fn seasons_flag_is_read() {
        let (request, _) = parse_args(&owned(&[
            "sim",
            "season",
            "--seasons",
            "50",
            "--nation",
            "BRA",
        ]))
        .unwrap()
        .unwrap();
        assert_eq!(request.mode, ReportMode::Season);
        assert_eq!(request.seasons, 50);
    }

    #[test]
    fn help_uses_the_stadion_command() {
        let help = help_text();
        assert!(help.contains("stadion sim match"));
        assert!(help.contains("stadion sim season"));
        assert!(!help.contains("stadion-sim"));
        assert!(!help.contains("pnpm"));
    }

    #[test]
    fn dashed_subcommand_is_accepted() {
        let (request, _) = parse_args(&owned(&["sim", "--season", "--nation", "BRB"]))
            .unwrap()
            .unwrap();
        assert_eq!(request.mode, ReportMode::Season);
        assert_eq!(request.nation_code, "BRB");
    }

    #[test]
    fn markdown_flag_and_output_path() {
        let (request, output) = parse_args(&owned(&[
            "sim",
            "season",
            "--nation",
            "BRB",
            "--markdown",
            "--out",
            "temporada.md",
        ]))
        .unwrap()
        .unwrap();
        assert!(request.markdown);
        assert_eq!(output.as_deref(), Some("temporada.md"));
        assert_eq!(default_markdown_path(&request), "stadion-BRB-2027.md");
    }
}
