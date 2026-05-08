use anchor_lang::prelude::*;

#[constant]
pub const SHOP_SEED: &[u8] = b"shop";

#[constant]
pub const INVOICE_SEED: &[u8] = b"invoice";

/// Max `shop_name` length in bytes (UTF-8). Used for account sizing.
/// Not marked `#[constant]` because Anchor IDL generation does not support `usize` constants.
pub const MAX_SHOP_NAME_LEN: usize = 64;

/// Latitude/longitude scaling factor: micro-degrees (1e-6 degrees).
#[constant]
pub const GEO_SCALE: i64 = 1_000_000;

/// Max allowed review distance to the shop, in meters.
#[constant]
pub const MAX_REVIEW_DISTANCE_M: i64 = 250;

/// Window size for the simple moving-average update.
#[constant]
pub const MA_WINDOW: u32 = 20;

/// Fixed-point scale for star ratings (1.0 == 1_000_000).
#[constant]
pub const RATING_FP: u64 = 1_000_000;

/// Virtual prior review count for Bayesian smoothing (higher = slower to move from prior).
#[constant]
pub const BAYESIAN_PRIOR_COUNT: u64 = 8;

/// Prior mean rating in micro-stars (3.0).
#[constant]
pub const BAYESIAN_PRIOR_MEAN_MICRO: u64 = 3_000_000;

/// ~Meters per degree of latitude (WGS84, mid-latitude approximation for anti-fraud bound).
#[constant]
pub const METERS_PER_DEG_LAT: i64 = 111_320;
