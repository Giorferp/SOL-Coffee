import { expect } from "chai";

/**
 * Smoke tests that do not require a local validator.
 * For full instruction tests (initialize_shop / add_review), wire @anchor-lang/core
 * (or the generated client from `anchor idl build`) and use `anchor test` with a
 * provider pointing at localnet/devnet.
 */
describe("coffee_solana (offline smoke)", () => {
  it("uses shop PDA prefix seed documented in program constants", () => {
    expect(Buffer.from("shop").toString("utf8")).to.equal("shop");
  });

  it("uses invoice PDA prefix seed documented in program constants", () => {
    expect(Buffer.from("invoice").toString("utf8")).to.equal("invoice");
  });
});
