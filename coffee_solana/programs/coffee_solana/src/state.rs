use anchor_lang::prelude::*;

use crate::constants::MAX_SHOP_NAME_LEN;

/// On-chain profile for a coffee shop at UCV.
///
/// **PDA seeds:** `[b"shop", name.as_bytes()]`
/// - `name` is UTF-8; keep it short (see `MAX_SHOP_NAME_LEN`) so PDAs stay predictable for clients.
#[account]
#[derive(InitSpace)]
pub struct CoffeeShop {
    pub bump: u8,
    #[max_len(MAX_SHOP_NAME_LEN)]
    pub name: String,
    /// Latitude in micro-degrees (1e-6 degrees).
    pub lat: i64,
    /// Longitude in micro-degrees (1e-6 degrees).
    pub long: i64,
    /// Price track: exponential moving average with effective window `MA_WINDOW`.
    pub average_price: u64,
    pub total_reviews: u64,
    /// Bayesian-smoothed mean rating in micro-stars (`RATING_FP` == 1.0 star).
    pub weighted_rating: u64,
}

/// Marks a fiscal invoice / receipt ID as consumed so it cannot mint duplicate reviews.
///
/// **PDA seeds:** `[b"invoice", coffee_shop_key, invoice_id]` where `invoice_id` is a fixed 32-byte identifier
/// (hash the real-world invoice number client-side if needed).
#[account]
#[derive(InitSpace)]
pub struct InvoiceMarker {
    pub bump: u8,
    pub shop: Pubkey,
    pub invoice_id: [u8; 32],
    pub timestamp: i64,
}
