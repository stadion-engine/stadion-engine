//! String → dense `u32` interning for pack load / save boundary.
//!
//! Build maps once when materializing a world; discard (or keep only for UI
//! slug queries) before the simulation hot path.

use crate::ids::{AthleteId, ClubId, CompetitionId, FromRaw, NationId};
use std::collections::HashMap;
use thiserror::Error;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum InternError {
    #[error("unknown slug: {0}")]
    UnknownSlug(String),
    #[error("id overflow (more than u32::MAX entities)")]
    Overflow,
}

/// Bidirectional slug tables for one entity kind.
#[derive(Debug, Default, Clone)]
pub struct IdInterner {
    slug_to_id: HashMap<String, u32>,
    id_to_slug: Vec<String>,
}

impl IdInterner {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn len(&self) -> usize {
        self.id_to_slug.len()
    }

    pub fn is_empty(&self) -> bool {
        self.id_to_slug.is_empty()
    }

    /// Intern `slug`, returning the stable dense id (existing or newly allocated).
    pub fn intern(&mut self, slug: impl Into<String>) -> Result<u32, InternError> {
        let slug = slug.into();
        if let Some(&id) = self.slug_to_id.get(&slug) {
            return Ok(id);
        }
        let id = u32::try_from(self.id_to_slug.len()).map_err(|_| InternError::Overflow)?;
        self.slug_to_id.insert(slug.clone(), id);
        self.id_to_slug.push(slug);
        Ok(id)
    }

    pub fn get(&self, slug: &str) -> Option<u32> {
        self.slug_to_id.get(slug).copied()
    }

    pub fn require(&self, slug: &str) -> Result<u32, InternError> {
        self.get(slug)
            .ok_or_else(|| InternError::UnknownSlug(slug.to_owned()))
    }

    pub fn slug(&self, id: u32) -> Option<&str> {
        self.id_to_slug.get(id as usize).map(String::as_str)
    }

    pub fn slugs(&self) -> &[String] {
        &self.id_to_slug
    }

    pub fn intern_club(&mut self, slug: impl Into<String>) -> Result<ClubId, InternError> {
        Ok(ClubId::from_raw(self.intern(slug)?))
    }

    pub fn intern_athlete(&mut self, slug: impl Into<String>) -> Result<AthleteId, InternError> {
        Ok(AthleteId::from_raw(self.intern(slug)?))
    }

    pub fn intern_competition(
        &mut self,
        slug: impl Into<String>,
    ) -> Result<CompetitionId, InternError> {
        Ok(CompetitionId::from_raw(self.intern(slug)?))
    }

    pub fn intern_nation(&mut self, slug: impl Into<String>) -> Result<NationId, InternError> {
        Ok(NationId::from_raw(self.intern(slug)?))
    }

    pub fn club(&self, slug: &str) -> Result<ClubId, InternError> {
        Ok(ClubId::from_raw(self.require(slug)?))
    }

    pub fn athlete(&self, slug: &str) -> Result<AthleteId, InternError> {
        Ok(AthleteId::from_raw(self.require(slug)?))
    }

    pub fn competition(&self, slug: &str) -> Result<CompetitionId, InternError> {
        Ok(CompetitionId::from_raw(self.require(slug)?))
    }

    pub fn nation(&self, slug: &str) -> Result<NationId, InternError> {
        Ok(NationId::from_raw(self.require(slug)?))
    }

    pub fn resolve<T: FromRaw>(&self, slug: &str) -> Result<T, InternError> {
        Ok(T::from_raw(self.require(slug)?))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn intern_is_stable_and_dense() {
        let mut i = IdInterner::new();
        let a = i.intern("bra-porto-alegre-fc").unwrap();
        let b = i.intern("brasileirao_serie_a").unwrap();
        let a2 = i.intern("bra-porto-alegre-fc").unwrap();
        assert_eq!(a, 0);
        assert_eq!(b, 1);
        assert_eq!(a, a2);
        assert_eq!(i.slug(a), Some("bra-porto-alegre-fc"));
        assert_eq!(i.club("bra-porto-alegre-fc").unwrap(), ClubId::from_raw(0));
    }
}
