pub mod constants;
pub mod error;
pub mod geo;
pub mod logic;
pub mod state;
pub mod stats;

use anchor_lang::prelude::*;

use crate::constants::{INVOICE_SEED, SHOP_SEED};
use crate::state::{CoffeeShop, InvoiceMarker};

#[derive(Accounts)]
#[instruction(name: String)]
pub struct InitializeShop<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + CoffeeShop::INIT_SPACE,
        seeds = [SHOP_SEED, name.as_bytes()],
        bump
    )]
    pub coffee_shop: Account<'info, CoffeeShop>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(invoice_id: [u8; 32])]
pub struct AddReview<'info> {
    #[account(mut)]
    pub reviewer: Signer<'info>,
    #[account(
        mut,
        seeds = [SHOP_SEED, coffee_shop.name.as_bytes()],
        bump = coffee_shop.bump,
    )]
    pub coffee_shop: Account<'info, CoffeeShop>,
    #[account(
        init,
        payer = reviewer,
        space = 8 + InvoiceMarker::INIT_SPACE,
        seeds = [INVOICE_SEED, coffee_shop.key().as_ref(), invoice_id.as_ref()],
        bump
    )]
    pub invoice_marker: Account<'info, InvoiceMarker>,
    /// CHECK: Sysvar instructions for Ed25519 introspection
    #[account(address = pubkey!("Sysvar1nstructions1111111111111111111111111"))]
    pub instruction_sysvar: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

declare_id!("BuVKg3vpXqEPWZYhyME26rzZn7T2wHpgdaYe4kmML3Ht");

// `InitializeShop` / `AddReview` stay in this file (crate root): Anchor's `#[program]` macro
// resolves generated `__client_accounts_*` helpers reliably only for root-level account structs
// on recent toolchains (see solana-foundation/anchor#3690).

#[program]
pub mod coffee_program {
    use crate::logic;
    use crate::{AddReview, InitializeShop};
    use anchor_lang::prelude::*;

    pub fn initialize_shop(ctx: Context<InitializeShop>, name: String, lat: i64, long: i64) -> Result<()> {
        let bump = ctx.bumps.coffee_shop;
        logic::init_shop(&mut ctx.accounts.coffee_shop, bump, name, lat, long)
    }

    pub fn add_review(
        ctx: Context<AddReview>,
        invoice_id: [u8; 32],
        price: u64,
        rating: u8,
        user_lat: i64,
        user_long: i64,
        timestamp: i64,
    ) -> Result<()> {
        let shop_key = ctx.accounts.coffee_shop.key();
        let bump = ctx.bumps.invoice_marker;
        logic::add_review(
            &mut ctx.accounts.coffee_shop,
            &mut ctx.accounts.invoice_marker,
            &ctx.accounts.instruction_sysvar,
            bump,
            shop_key,
            invoice_id,
            price,
            rating,
            user_lat,
            user_long,
            timestamp,
        )
    }
}
