//! Fixture positions grouped by competition and by calendar day.
//!
//! The index lives outside the saved world. Before it is reused, the fixture
//! fields that decide its groups are compared with the fields recorded when it
//! was built, so fixtures added, removed, moved, or reassigned rebuild it.

use crate::world::WorldState;
use stadion_core::CompetitionId;
use std::cell::RefCell;
use std::collections::{BTreeMap, HashMap};

#[derive(Clone, Copy, PartialEq, Eq)]
struct FixtureShape {
    id: u32,
    competition: u32,
    day: u32,
    played: bool,
}

pub struct FixtureIndex {
    shape: Vec<FixtureShape>,
    by_competition: HashMap<CompetitionId, Vec<usize>>,
    by_day: BTreeMap<u32, Vec<usize>>,
}

impl FixtureIndex {
    fn build(world: &WorldState) -> Self {
        let mut shape = Vec::with_capacity(world.fixtures.len());
        let mut by_competition: HashMap<CompetitionId, Vec<usize>> = HashMap::new();
        let mut by_day: BTreeMap<u32, Vec<usize>> = BTreeMap::new();
        for (position, fixture) in world.fixtures.iter().enumerate() {
            shape.push(FixtureShape {
                id: fixture.id.raw(),
                competition: fixture.competition_id.raw(),
                day: fixture.day_index,
                played: fixture.played,
            });
            by_competition
                .entry(fixture.competition_id)
                .or_default()
                .push(position);
            by_day.entry(fixture.day_index).or_default().push(position);
        }
        Self {
            shape,
            by_competition,
            by_day,
        }
    }

    fn matches(&self, world: &WorldState) -> bool {
        self.shape.len() == world.fixtures.len()
            && self
                .shape
                .iter()
                .zip(&world.fixtures)
                .all(|(shape, fixture)| {
                    shape.id == fixture.id.raw()
                        && shape.competition == fixture.competition_id.raw()
                        && shape.day == fixture.day_index
                        && shape.played == fixture.played
                })
    }

    /// Positions of the fixtures that belong to `competition`, in fixture order.
    pub fn competition(&self, competition: CompetitionId) -> &[usize] {
        self.by_competition
            .get(&competition)
            .map(Vec::as_slice)
            .unwrap_or(&[])
    }

    /// Positions of unplayed fixtures scheduled on or before `day`.
    pub fn unplayed_through(&self, world: &WorldState, day: u32) -> Vec<usize> {
        let mut positions: Vec<usize> = self
            .by_day
            .range(..=day)
            .flat_map(|(_, positions)| positions.iter().copied())
            .filter(|&position| !world.fixtures[position].played)
            .collect();
        positions.sort_unstable();
        positions
    }
}

thread_local! {
    static INDEX: RefCell<Option<FixtureIndex>> = const { RefCell::new(None) };
}

/// Run `use_index` with an index that matches the fixtures currently in `world`.
pub fn with_fixture_index<R>(world: &WorldState, use_index: impl FnOnce(&FixtureIndex) -> R) -> R {
    INDEX.with(|cell| {
        let mut slot = cell.borrow_mut();
        let current = slot.as_ref().is_some_and(|index| index.matches(world));
        if !current {
            *slot = Some(FixtureIndex::build(world));
        }
        use_index(slot.as_ref().expect("fixture index"))
    })
}
