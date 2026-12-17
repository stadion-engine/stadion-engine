//! Dense entity identifiers.
//!
//! Pack string slugs (`"bra-porto-alegre-fc"`) are interned once at load into
//! these `u32` newtypes, which index contiguous `Vec`s in world state.
//! Hot-path simulation never looks up `HashMap<String, …>`.

use serde::{Deserialize, Serialize};
use std::fmt;

macro_rules! dense_id {
    ($(#[$meta:meta])* $name:ident) => {
        $(#[$meta])*
        #[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Default, Serialize, Deserialize)]
        #[repr(transparent)]
        pub struct $name(pub u32);

        impl $name {
            #[inline]
            pub const fn from_raw(raw: u32) -> Self {
                Self(raw)
            }

            #[inline]
            pub const fn raw(self) -> u32 {
                self.0
            }

            #[inline]
            pub const fn index(self) -> usize {
                self.0 as usize
            }
        }

        impl fmt::Debug for $name {
            fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                write!(f, "{}({})", stringify!($name), self.0)
            }
        }

        impl fmt::Display for $name {
            fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                write!(f, "{}", self.0)
            }
        }
    };
}

dense_id!(
    /// Dense club index into `WorldState.clubs`.
    ClubId
);
dense_id!(
    /// Dense athlete index into `WorldState.athletes`.
    AthleteId
);
dense_id!(
    /// Dense competition index into `WorldState.competitions`.
    CompetitionId
);
dense_id!(
    /// Dense nation / country index.
    NationId
);
dense_id!(
    /// Dense fixture index.
    FixtureId
);
dense_id!(
    /// Dense participant (club-as-competitor) index when distinct from [`ClubId`].
    ParticipantId
);

/// Convert a dense id into a raw `u32` (serde / IPC boundary).
#[inline]
pub fn raw<T: Copy>(id: impl IntoIdRaw) -> u32 {
    id.into_raw()
}

/// Build a dense id from a raw `u32`.
#[inline]
pub fn densify<T: FromRaw>(raw: u32) -> T {
    T::from_raw(raw)
}

pub trait IntoIdRaw {
    fn into_raw(self) -> u32;
}

pub trait FromRaw {
    fn from_raw(raw: u32) -> Self;
}

macro_rules! impl_raw {
    ($($t:ty),+ $(,)?) => {$(
        impl IntoIdRaw for $t {
            #[inline]
            fn into_raw(self) -> u32 { self.0 }
        }
        impl FromRaw for $t {
            #[inline]
            fn from_raw(raw: u32) -> Self { Self(raw) }
        }
    )+};
}

impl_raw!(
    ClubId,
    AthleteId,
    CompetitionId,
    NationId,
    FixtureId,
    ParticipantId
);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn index_round_trip() {
        let id = ClubId::from_raw(42);
        assert_eq!(id.index(), 42);
        assert_eq!(id.raw(), 42);
    }
}
