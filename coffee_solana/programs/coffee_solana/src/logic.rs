use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ErrorCode;
use crate::geo;
use crate::state::{CoffeeShop, InvoiceMarker};
use crate::stats;

pub fn init_shop(shop: &mut CoffeeShop, bump: u8, name: String, lat: i64, long: i64) -> Result<()> {
    require!(name.len() <= MAX_SHOP_NAME_LEN, ErrorCode::NameTooLong);
    require!(!name.is_empty(), ErrorCode::NameEmpty);

    shop.bump = bump;
    shop.name = name;
    shop.lat = lat;
    shop.long = long;
    shop.average_price = 0;
    shop.total_reviews = 0;
    shop.weighted_rating = BAYESIAN_PRIOR_MEAN_MICRO;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn add_review(
    shop: &mut CoffeeShop,
    marker: &mut InvoiceMarker,
    marker_bump: u8,
    shop_key: Pubkey,
    invoice_id: [u8; 32],
    price: u64,
    rating: u8,
    user_lat: i64,
    user_long: i64,
) -> Result<()> {
    geo::assert_user_near_shop(shop.lat, shop.long, user_lat, user_long)?;

    let reviews_before = shop.total_reviews;
    shop.average_price = stats::next_ema_price(shop.average_price, price, reviews_before)?;
    shop.weighted_rating = stats::next_bayesian_rating_micro(shop.weighted_rating, reviews_before, rating)?;
    shop.total_reviews = reviews_before.saturating_add(1);

    marker.bump = marker_bump;
    marker.shop = shop_key;
    marker.invoice_id = invoice_id;
    Ok(())
}
