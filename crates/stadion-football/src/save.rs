//! Binary campaign persistence: `[magic][schema_version][zstd(postcard(WorldState))]`.

use crate::world::{WorldState, SAVE_MAGIC, SAVE_SCHEMA_VERSION};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum SaveError {
    #[error("postcard encode: {0}")]
    Encode(postcard::Error),
    #[error("postcard decode: {0}")]
    Decode(postcard::Error),
    #[error("zstd: {0}")]
    Zstd(#[from] std::io::Error),
    #[error("invalid save magic")]
    BadMagic,
    #[error("unsupported schema version {0}")]
    BadSchema(u16),
    #[error("truncated save file")]
    Truncated,
}

/// Serialize `world` to the on-disk binary format.
pub fn encode_save(world: &WorldState) -> Result<Vec<u8>, SaveError> {
    let payload = postcard::to_allocvec(world).map_err(SaveError::Encode)?;
    let compressed = zstd::encode_all(payload.as_slice(), 3)?;
    let mut out = Vec::with_capacity(6 + compressed.len());
    out.extend_from_slice(&SAVE_MAGIC);
    out.extend_from_slice(&SAVE_SCHEMA_VERSION.to_le_bytes());
    out.extend_from_slice(&compressed);
    Ok(out)
}

/// Decode a binary save into `WorldState`.
pub fn decode_save(bytes: &[u8]) -> Result<WorldState, SaveError> {
    if bytes.len() < 6 {
        return Err(SaveError::Truncated);
    }
    if bytes[0..4] != SAVE_MAGIC {
        return Err(SaveError::BadMagic);
    }
    let schema = u16::from_le_bytes([bytes[4], bytes[5]]);
    if schema != SAVE_SCHEMA_VERSION {
        return Err(SaveError::BadSchema(schema));
    }
    let raw = zstd::decode_all(&bytes[6..])?;
    postcard::from_bytes(&raw).map_err(SaveError::Decode)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_empty_world() {
        let world = WorldState::empty(42, 2026);
        let bytes = encode_save(&world).unwrap();
        let loaded = decode_save(&bytes).unwrap();
        assert_eq!(loaded.seed, 42);
        assert_eq!(loaded.season_year, 2026);
        assert_eq!(&bytes[0..4], b"STAD");
    }
}
