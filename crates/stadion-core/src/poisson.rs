//! Poisson sampling via Knuth (port of `packages/kernel/src/poisson.ts`).

use crate::rng::Rng;

/// Samples a Poisson random variable with mean `lambda` using Knuth's algorithm.
/// Efficient for small-to-moderate lambdas.
pub fn sample_poisson(lambda: f64, rng: &mut Rng) -> u32 {
    if lambda <= 0.0 || !lambda.is_finite() {
        return 0;
    }

    let limit = (-lambda).exp();
    let mut count = 0_u32;
    let mut product = 1.0_f64;

    loop {
        count = count.saturating_add(1);
        product *= rng.next_f64();
        if product <= limit {
            break;
        }
    }

    count.saturating_sub(1)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rng::Rng;

    #[test]
    fn zero_lambda() {
        let mut rng = Rng::new(1);
        assert_eq!(sample_poisson(0.0, &mut rng), 0);
        assert_eq!(sample_poisson(-1.0, &mut rng), 0);
    }

    #[test]
    fn deterministic_for_seed() {
        let mut a = Rng::new(99);
        let mut b = Rng::new(99);
        for _ in 0..20 {
            assert_eq!(sample_poisson(1.4, &mut a), sample_poisson(1.4, &mut b));
        }
    }
}
