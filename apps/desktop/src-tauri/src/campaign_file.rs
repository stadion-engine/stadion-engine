//! Campaign files: a short lobby header followed by the Rust world bytes.
//!
//! The layout matches `apps/desktop/src/save/campaignFile.ts`.

use serde_json::Value;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};

const CONTAINER_MAGIC: [u8; 4] = [0x53, 0x54, 0x44, 0x4d]; // STDM
const CONTAINER_VERSION: u16 = 1;
const HEADER_LENGTH: usize = 10;

pub fn encode(meta_json: &str, world: &[u8]) -> Vec<u8> {
    let meta = meta_json.as_bytes();
    let mut out = Vec::with_capacity(HEADER_LENGTH + meta.len() + world.len());
    out.extend_from_slice(&CONTAINER_MAGIC);
    out.extend_from_slice(&CONTAINER_VERSION.to_le_bytes());
    out.extend_from_slice(&(meta.len() as u32).to_le_bytes());
    out.extend_from_slice(meta);
    out.extend_from_slice(world);
    out
}

fn is_container(bytes: &[u8]) -> bool {
    bytes.len() >= HEADER_LENGTH && bytes[..4] == CONTAINER_MAGIC
}

pub fn split(bytes: &[u8]) -> Result<(String, &[u8]), String> {
    if !is_container(bytes) {
        return Err("not a campaign file".into());
    }
    let version = u16::from_le_bytes([bytes[4], bytes[5]]);
    if version != CONTAINER_VERSION {
        return Err(format!("unsupported campaign file version {version}"));
    }
    let meta_length = u32::from_le_bytes([bytes[6], bytes[7], bytes[8], bytes[9]]) as usize;
    let meta_end = HEADER_LENGTH + meta_length;
    if meta_length == 0 || meta_end > bytes.len() {
        return Err("campaign file header is truncated".into());
    }
    let meta = std::str::from_utf8(&bytes[HEADER_LENGTH..meta_end])
        .map_err(|_| "campaign file header is not valid text".to_string())?
        .to_owned();
    let parsed: Value = serde_json::from_str(&meta)
        .map_err(|_| "campaign file is missing save info".to_string())?;
    if !parsed.get("id").is_some_and(Value::is_string)
        || !parsed.get("seed").is_some_and(Value::is_number)
    {
        return Err("campaign file is missing save info".into());
    }
    Ok((meta, &bytes[meta_end..]))
}

pub fn is_rust_binary_save(bytes: &[u8]) -> bool {
    if bytes.len() < 6 || &bytes[..4] != b"STAD" {
        return false;
    }
    u16::from_le_bytes([bytes[4], bytes[5]]) >= 2
}

/// Read only the lobby header of a campaign file.
pub fn read_meta(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let mut header = [0_u8; HEADER_LENGTH];
    file.read_exact(&mut header).map_err(|e| e.to_string())?;
    if header[..4] != CONTAINER_MAGIC {
        return Err("not a campaign file".into());
    }
    let version = u16::from_le_bytes([header[4], header[5]]);
    if version != CONTAINER_VERSION {
        return Err(format!("unsupported campaign file version {version}"));
    }
    let meta_length = u32::from_le_bytes([header[6], header[7], header[8], header[9]]) as usize;
    if meta_length == 0 || meta_length > 1_000_000 {
        return Err("campaign file header is truncated".into());
    }
    let mut meta = vec![0_u8; meta_length];
    file.read_exact(&mut meta).map_err(|e| e.to_string())?;
    let mut prefix = header.to_vec();
    prefix.extend_from_slice(&meta);
    split(&prefix).map(|(meta, _)| meta)
}

pub fn list_meta(dir: &Path) -> Vec<(String, String)> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut listed = Vec::new();
    for entry in entries.flatten() {
        let path: PathBuf = entry.path();
        if path.is_dir() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        if !name.to_ascii_lowercase().ends_with(".stadion") {
            continue;
        }
        if let Ok(meta) = read_meta(&path) {
            listed.push((name.to_owned(), meta));
        }
    }
    listed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn container_round_trip_keeps_metadata_and_world() {
        let meta = r#"{"id":"base","seed":42}"#;
        let bytes = encode(meta, b"STADworld");
        let (read_meta, world) = split(&bytes).unwrap();
        assert_eq!(read_meta, meta);
        assert_eq!(world, b"STADworld");
        assert!(is_rust_binary_save(&[b'S', b'T', b'A', b'D', 17, 0]));
    }
}
