//! Deterministic Mulberry32 RNG (port of `packages/kernel/src/rng.ts`).

/// Injectable deterministic RNG. Values are in the half-open interval `[0, 1)`.
#[derive(Clone, Debug)]
pub struct Rng {
    state: u32,
}

impl Rng {
    /// Creates a deterministic RNG from a seed.
    /// The same seed always yields the same sequence.
    /// Passing a previously saved [`Self::state`] resumes that sequence.
    pub fn new(seed: u32) -> Self {
        Self { state: seed }
    }

    /// Next float in `[0, 1)`.
    #[inline]
    pub fn next_f64(&mut self) -> f64 {
        self.state = self.state.wrapping_add(0x6d2b_79f5);
        let mut t = self.state;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }

    /// Current Mulberry32 state — use with [`Self::new`] to resume.
    #[inline]
    pub fn state(&self) -> u32 {
        self.state
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_seed_same_sequence() {
        let mut a = Rng::new(42);
        let mut b = Rng::new(42);
        for _ in 0..32 {
            assert_eq!(a.next_f64().to_bits(), b.next_f64().to_bits());
        }
    }

    #[test]
    fn resume_from_state() {
        let mut a = Rng::new(7);
        let _ = a.next_f64();
        let _ = a.next_f64();
        let mid = a.state();
        let x = a.next_f64();
        let mut b = Rng::new(mid);
        assert_eq!(b.next_f64().to_bits(), x.to_bits());
    }
}
