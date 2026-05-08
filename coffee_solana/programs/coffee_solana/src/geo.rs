//! Geolocation checks: Euclidean distance in micro-degrees with a radius derived from
//! `MAX_REVIEW_DISTANCE_M`. This is a deliberate simplification for on-chain cost; clients
//! should still display true haversine distances off-chain.

use crate::constants::*;
use crate::error::ErrorCode;
use anchor_lang::prelude::*;

/// Maximum squared distance (micro-deg²) allowed between user and shop.
#[inline]
fn max_dist_sq_microdeg() -> i128 {
    let r_micro = (MAX_REVIEW_DISTANCE_M as i128 * GEO_SCALE as i128 + METERS_PER_DEG_LAT as i128 - 1)
        / METERS_PER_DEG_LAT as i128;
    r_micro.saturating_mul(r_micro)
}

pub fn assert_user_near_shop(shop_lat: i64, shop_lon: i64, user_lat: i64, user_lon: i64) -> Result<()> {
    let d_lat = (user_lat as i128) - (shop_lat as i128);
    let d_lon = (user_lon as i128) - (shop_lon as i128);
    let dist_sq = d_lat.saturating_mul(d_lat).saturating_add(d_lon.saturating_mul(d_lon));
    require!(dist_sq <= max_dist_sq_microdeg(), ErrorCode::TooFarFromShop);
    Ok(())
}
