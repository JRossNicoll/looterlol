//! Verification that the transaction carries a genuine Ed25519 signature
//! check — performed by the NATIVE ed25519 program — over exactly our
//! canonical claim authorization message with exactly the claim's bearer key.
//!
//! The native program cryptographically verifies the signature (the whole
//! transaction fails otherwise); this module's job is binding: proving that
//! what it verified is the message/key THIS claim requires, with no
//! cross-instruction indirection tricks.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::ed25519_program;
use anchor_lang::solana_program::instruction::Instruction;

use crate::errors::GhostLinksError;

/// Byte layout of the ed25519 program instruction data:
///   u8  num_signatures
///   u8  padding
///   14-byte Ed25519SignatureOffsets:
///     u16 signature_offset
///     u16 signature_instruction_index
///     u16 public_key_offset
///     u16 public_key_instruction_index
///     u16 message_data_offset
///     u16 message_data_size
///     u16 message_instruction_index
///   ...data (signature, pubkey, message at the given offsets)
const HEADER_LEN: usize = 2;
const OFFSETS_LEN: usize = 14;
const SIG_LEN: usize = 64;
const PUBKEY_LEN: usize = 32;

fn u16_at(data: &[u8], pos: usize) -> Result<u16> {
    let bytes: [u8; 2] = data
        .get(pos..pos + 2)
        .ok_or(GhostLinksError::MalformedSignatureVerification)?
        .try_into()
        .unwrap();
    Ok(u16::from_le_bytes(bytes))
}

/// `ed25519_ix` must be the instruction found at `ed25519_ix_index` in this
/// transaction (loaded via the checked instructions-sysvar API by the
/// caller). Verifies it is a single-signature ed25519-program invocation
/// whose signature, public key and message all live INSIDE that same
/// instruction, and that the key/message match expectations exactly.
pub fn verify_ed25519_ix(
    ed25519_ix: &Instruction,
    ed25519_ix_index: u16,
    expected_pubkey: &Pubkey,
    expected_message: &[u8],
) -> Result<()> {
    // A fake "verification" instruction from any other program proves nothing.
    require_keys_eq!(
        ed25519_ix.program_id,
        ed25519_program::ID,
        GhostLinksError::MissingSignatureVerification
    );
    // The native ed25519 program takes no accounts; anything else is forged.
    require!(
        ed25519_ix.accounts.is_empty(),
        GhostLinksError::MalformedSignatureVerification
    );

    let data = &ed25519_ix.data;
    require!(
        data.len() >= HEADER_LEN + OFFSETS_LEN,
        GhostLinksError::MalformedSignatureVerification
    );
    // Exactly one signature: no smuggling extra entries the program ignores.
    require!(
        data[0] == 1,
        GhostLinksError::MalformedSignatureVerification
    );

    let sig_offset = u16_at(data, 2)? as usize;
    let sig_ix_index = u16_at(data, 4)?;
    let pubkey_offset = u16_at(data, 6)? as usize;
    let pubkey_ix_index = u16_at(data, 8)?;
    let msg_offset = u16_at(data, 10)? as usize;
    let msg_size = u16_at(data, 12)? as usize;
    let msg_ix_index = u16_at(data, 14)?;

    // All three data references must point at the ed25519 instruction
    // itself (u16::MAX means "this instruction" to the native program).
    // Otherwise the verified bytes could come from a different instruction
    // than the ones we inspect below.
    for ix_index in [sig_ix_index, pubkey_ix_index, msg_ix_index] {
        require!(
            ix_index == u16::MAX || ix_index == ed25519_ix_index,
            GhostLinksError::MalformedSignatureVerification
        );
    }

    let pubkey = data
        .get(pubkey_offset..pubkey_offset + PUBKEY_LEN)
        .ok_or(GhostLinksError::MalformedSignatureVerification)?;
    require!(
        pubkey == expected_pubkey.as_ref(),
        GhostLinksError::BearerKeyMismatch
    );

    // Signature bytes must be in bounds (content verified by the native
    // program itself; out-of-bounds here means a malformed forgery).
    require!(
        sig_offset
            .checked_add(SIG_LEN)
            .is_some_and(|end| end <= data.len()),
        GhostLinksError::MalformedSignatureVerification
    );

    let message = data
        .get(msg_offset..msg_offset + msg_size)
        .ok_or(GhostLinksError::MalformedSignatureVerification)?;
    // Byte-exact equality — length included. Any altered field (recipient,
    // PDA, nonce, expiry, program id, genesis hash, domain) fails here.
    require!(
        message == expected_message,
        GhostLinksError::AuthorizationMessageMismatch
    );

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_ix(
        num_sigs: u8,
        pubkey: &Pubkey,
        message: &[u8],
        ix_index: u16,
    ) -> Instruction {
        // layout: header(2) + offsets(14) + sig(64) + pubkey(32) + message
        let sig_offset = HEADER_LEN + OFFSETS_LEN;
        let pk_offset = sig_offset + SIG_LEN;
        let msg_offset = pk_offset + PUBKEY_LEN;
        let mut data = vec![num_sigs, 0];
        data.extend_from_slice(&(sig_offset as u16).to_le_bytes());
        data.extend_from_slice(&ix_index.to_le_bytes());
        data.extend_from_slice(&(pk_offset as u16).to_le_bytes());
        data.extend_from_slice(&ix_index.to_le_bytes());
        data.extend_from_slice(&(msg_offset as u16).to_le_bytes());
        data.extend_from_slice(&(message.len() as u16).to_le_bytes());
        data.extend_from_slice(&ix_index.to_le_bytes());
        data.extend_from_slice(&[0u8; SIG_LEN]);
        data.extend_from_slice(pubkey.as_ref());
        data.extend_from_slice(message);
        Instruction {
            program_id: ed25519_program::ID,
            accounts: vec![],
            data,
        }
    }

    #[test]
    fn accepts_canonical_single_signature_layout() {
        let pk = Pubkey::new_unique();
        let msg = b"hello world";
        let ix = make_ix(1, &pk, msg, u16::MAX);
        assert!(verify_ed25519_ix(&ix, 0, &pk, msg).is_ok());
        // explicit self-index also accepted
        let ix2 = make_ix(1, &pk, msg, 3);
        assert!(verify_ed25519_ix(&ix2, 3, &pk, msg).is_ok());
    }

    #[test]
    fn rejects_wrong_program_pubkey_message_and_indirection() {
        let pk = Pubkey::new_unique();
        let other = Pubkey::new_unique();
        let msg = b"canonical message";

        // wrong program id
        let mut fake = make_ix(1, &pk, msg, u16::MAX);
        fake.program_id = Pubkey::new_unique();
        assert!(verify_ed25519_ix(&fake, 0, &pk, msg).is_err());

        // wrong pubkey
        let ix = make_ix(1, &other, msg, u16::MAX);
        assert!(verify_ed25519_ix(&ix, 0, &pk, msg).is_err());

        // altered message
        let ix = make_ix(1, &pk, b"another message!!", u16::MAX);
        assert!(verify_ed25519_ix(&ix, 0, &pk, msg).is_err());

        // message length mismatch (prefix)
        let ix = make_ix(1, &pk, &msg[..5], u16::MAX);
        assert!(verify_ed25519_ix(&ix, 0, &pk, msg).is_err());

        // two signatures
        let ix = make_ix(2, &pk, msg, u16::MAX);
        assert!(verify_ed25519_ix(&ix, 0, &pk, msg).is_err());

        // cross-instruction indirection (offsets point at another ix)
        let ix = make_ix(1, &pk, msg, 2);
        assert!(verify_ed25519_ix(&ix, 0, &pk, msg).is_err());

        // truncated data
        let mut ix = make_ix(1, &pk, msg, u16::MAX);
        ix.data.truncate(10);
        assert!(verify_ed25519_ix(&ix, 0, &pk, msg).is_err());
    }
}
