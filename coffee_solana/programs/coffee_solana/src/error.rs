use anchor_lang::prelude::*;

#[error_code]
pub enum ErrorCode {
    #[msg("Shop name exceeds the configured UTF-8 byte limit.")]
    NameTooLong,
    #[msg("Shop name must not be empty.")]
    NameEmpty,
    #[msg("Star rating must be between 1 and 5.")]
    RatingOutOfRange,
    #[msg("Reported price must be greater than zero.")]
    InvalidPrice,
    #[msg("Reviewer location is too far from the registered shop coordinates.")]
    TooFarFromShop,
    #[msg("Shop coordinates must be within the valid UCV range.")]
    InvalidCoordinates,
    #[msg("The required Ed25519 signature instruction is missing or invalid.")]
    InvalidEd25519Instruction,
    #[msg("The signed message does not match the provided review data.")]
    SignatureMismatch,
    #[msg("The review timestamp is too old (older than 10 minutes).")]
    ReviewTooOld,
}
