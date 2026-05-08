//! Moving average for price and Bayesian-smoothed mean for star ratings.

use crate::constants::*;
use crate::error::ErrorCode;
use anchor_lang::prelude::*;

/// EMA with smoothing `alpha = 2 / (MA_WINDOW + 1)` (classic setting for a "period" of `MA_WINDOW`).
#[inline]
pub fn next_ema_price(prev: u64, new_price: u64, reviews_before: u64) -> Result<u64> {
    require!(new_price > 0, ErrorCode::InvalidPrice);
    if reviews_before == 0 {
        return Ok(new_price);
    }
    let alpha_num: u128 = 2;
    let alpha_den: u128 = u128::from(MA_WINDOW) + 1;
    let numer = alpha_num * u128::from(new_price) + (alpha_den - alpha_num) * u128::from(prev);
    Ok((numer / alpha_den) as u64)
}

/// Posterior mean with Normal-like prior on the mean rating: equivalent to
/// `(prior_count * prior_mean + sum(new stars in fixed point)) / (prior_count + n)` updated in O(1).
#[inline]
pub fn next_bayesian_rating_micro(current_micro: u64, reviews_before: u64, rating: u8) -> Result<u64> {
    require!(rating >= 1 && rating <= 5, ErrorCode::RatingOutOfRange);
    let r_micro = u128::from(rating) * u128::from(RATING_FP);
    let numer = (u128::from(BAYESIAN_PRIOR_COUNT) + u128::from(reviews_before)) * u128::from(current_micro)
        + r_micro;
    let denom = u128::from(BAYESIAN_PRIOR_COUNT) + u128::from(reviews_before) + 1;
    Ok((numer / denom) as u64)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::constants::BAYESIAN_PRIOR_MEAN_MICRO;

    #[test]
    fn ema_first_observation_is_price() {
        assert_eq!(next_ema_price(0, 9_900, 0).unwrap(), 9_900);
    }

    #[test]
    fn bayesian_first_star_updates_from_prior() {
        let m = next_bayesian_rating_micro(BAYESIAN_PRIOR_MEAN_MICRO, 0, 5).unwrap();
        assert!(m > BAYESIAN_PRIOR_MEAN_MICRO);
    }

    #[test]
    fn invalid_rating_errors() {
        assert!(next_bayesian_rating_micro(BAYESIAN_PRIOR_MEAN_MICRO, 0, 0).is_err());
    }
}
