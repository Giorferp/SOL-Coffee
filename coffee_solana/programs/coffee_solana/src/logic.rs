use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ErrorCode;
use crate::geo;
use crate::state::{CoffeeShop, InvoiceMarker};
use crate::stats;

pub fn init_shop(shop: &mut CoffeeShop, bump: u8, name: String, lat: i64, long: i64) -> Result<()> {
    require!(name.len() <= MAX_SHOP_NAME_LEN, ErrorCode::NameTooLong);
    require!(!name.is_empty(), ErrorCode::NameEmpty);
    
    // Strict geofencing for UCV
    require!(lat >= 10_480_000 && lat <= 10_500_000, ErrorCode::InvalidCoordinates);
    require!(long >= -66_900_000 && long <= -66_880_000, ErrorCode::InvalidCoordinates);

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
    instruction_sysvar: &AccountInfo,
    marker_bump: u8,
    shop_key: Pubkey,
    invoice_id: [u8; 32],
    price: u64,
    rating: u8,
    user_lat: i64,
    user_long: i64,
    timestamp: i64,
) -> Result<()> {
    geo::assert_user_near_shop(shop.lat, shop.long, user_lat, user_long)?;

    // Timestamp check: no more than 10 minutes (600 seconds) old
    let current_time = Clock::get()?.unix_timestamp;
    require!(current_time - timestamp <= 600, ErrorCode::ReviewTooOld);

    // ── Instructions Sysvar binary layout ──────────────────────────────────────
    // Header:
    //   [0:2]  num_instructions (u16, LE)
    //   [2:4]  offset_to_ix_0  (u16, LE)  — byte position of instruction 0
    //   [4:6]  offset_to_ix_1  (u16, LE)  — (if num_instructions > 1)
    //   …
    //
    // Each instruction entry at its offset:
    //   [0:2]              num_accounts (u16, LE)
    //   [2 : 2+33*n]       account entries  (32-byte pubkey + 1-byte flags each)
    //   [2+33*n : 34+33*n] program_id pubkey (32 bytes)
    //   [34+33*n : 36+33*n] data_len (u16, LE)
    //   [36+33*n : …]       instruction data
    // ──────────────────────────────────────────────────────────────────────────
    let sysvar_data = instruction_sysvar.try_borrow_data()?;
    require!(sysvar_data.len() >= 4, ErrorCode::InvalidEd25519Instruction);

    let num_instructions = u16::from_le_bytes([sysvar_data[0], sysvar_data[1]]);
    require!(num_instructions > 0, ErrorCode::InvalidEd25519Instruction);

    // Byte offset where instruction 0 lives inside the sysvar buffer
    let ix_0_offset = u16::from_le_bytes([sysvar_data[2], sysvar_data[3]]) as usize;
    require!(sysvar_data.len() > ix_0_offset + 2, ErrorCode::InvalidEd25519Instruction);

    // Number of accounts referenced by instruction 0
    let num_accounts = u16::from_le_bytes([
        sysvar_data[ix_0_offset],
        sysvar_data[ix_0_offset + 1],
    ]) as usize;

    // program_id starts right after the account list (33 bytes per entry)
    let program_id_start = ix_0_offset + 2 + 33 * num_accounts;
    require!(sysvar_data.len() >= program_id_start + 32 + 2, ErrorCode::InvalidEd25519Instruction);

    let program_id_bytes = &sysvar_data[program_id_start .. program_id_start + 32];
    let expected_program_id = pubkey!("Ed25519SigVerify111111111111111111111111111").to_bytes();
    require!(program_id_bytes == expected_program_id, ErrorCode::InvalidEd25519Instruction);

    // Ed25519 instruction has no CPI accounts — enforce that here
    require!(num_accounts == 0, ErrorCode::InvalidEd25519Instruction);

    // data_len is a u16 immediately after the program_id
    let data_len_start = program_id_start + 32;
    let data_len = u16::from_le_bytes([
        sysvar_data[data_len_start],
        sysvar_data[data_len_start + 1],
    ]) as usize;
    let ix_data_start = data_len_start + 2;
    require!(sysvar_data.len() >= ix_data_start + data_len, ErrorCode::InvalidEd25519Instruction);

    // The Ed25519 precompile instruction data layout:
    // [0]      num_signatures (u8)
    // [1]      padding (u8)
    // [2:4]    signature_offset (u16)
    // [4:6]    signature_instruction_index (u16)
    // [6:8]    public_key_offset (u16)
    // [8:10]   public_key_instruction_index (u16)
    // [10:12]  message_data_offset (u16)
    // [12:14]  message_data_size (u16)
    // [14:16]  message_instruction_index (u16)
    // [16+]    pubkey, signature, message bytes
    let ix_data = &sysvar_data[ix_data_start .. ix_data_start + data_len];
    require!(ix_data.len() >= 16, ErrorCode::InvalidEd25519Instruction);

    let msg_offset = u16::from_le_bytes([ix_data[10], ix_data[11]]) as usize;
    let msg_size  = u16::from_le_bytes([ix_data[12], ix_data[13]]) as usize;
    require!(ix_data.len() >= msg_offset + msg_size, ErrorCode::InvalidEd25519Instruction);

    let signed_message = &ix_data[msg_offset..msg_offset + msg_size];

    let mut expected_message = Vec::with_capacity(8 + 1 + 32);
    expected_message.extend_from_slice(&price.to_le_bytes());
    expected_message.push(rating);
    expected_message.extend_from_slice(&invoice_id);

    require!(signed_message == expected_message, ErrorCode::SignatureMismatch);

    let reviews_before = shop.total_reviews;
    shop.average_price = stats::next_ema_price(shop.average_price, price, reviews_before)?;
    shop.weighted_rating = stats::next_bayesian_rating_micro(shop.weighted_rating, reviews_before, rating)?;
    shop.total_reviews = reviews_before.saturating_add(1);

    marker.bump = marker_bump;
    marker.shop = shop_key;
    marker.invoice_id = invoice_id;
    marker.timestamp = timestamp;
    Ok(())
}
