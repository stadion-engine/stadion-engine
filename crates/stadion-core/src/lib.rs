//! Headless simulation primitives shared across sports.
//!
//! Dense `u32` entity IDs, Mulberry32 RNG, Poisson sampling, and string interners
//! used when loading datapacks into contiguous world state.

#![forbid(unsafe_code)]

mod ids;
mod interner;
mod poisson;
mod rng;
mod schedule;

pub use ids::{densify, raw, AthleteId, ClubId, CompetitionId, FixtureId, NationId, ParticipantId};
pub use interner::{IdInterner, InternError};
pub use poisson::sample_poisson;
pub use rng::Rng;
pub use schedule::{generate_knockout_round, generate_round_robin, ScheduledFixture};
