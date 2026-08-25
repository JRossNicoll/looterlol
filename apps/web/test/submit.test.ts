import { describe, expect, it, vi } from "vitest";
import type { Connection, Transaction } from "@solana/web3.js";
import { assertCluster, confirmTransaction, submitTransaction } from "../src/lib/ghost-links/submit";
import { normalizeTxError } from "../src/lib/ghost-links/tx-errors";

const DEVNET = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const MAINNET = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

describe("assertCluster", () => {
  it("passes when the RPC serves the cluster the API reports", async () => {
    const connection = { getGenesisHash: vi.fn().mockResolvedValue(DEVNET) } as unknown as Connection;
    await expect(assertCluster(connection, DEVNET)).resolves.toBeUndefined();
  });

  it("refuses to submit when the RPC serves a different cluster", async () => {
    const connection = { getGenesisHash: vi.fn().mockResolvedValue(MAINNET) } as unknown as Connection;
    await expect(assertCluster(connection, DEVNET)).rejects.toThrow(/wrong cluster/i);
  });

  it("skips the check when the config could not report a genesis hash", async () => {
    const getGenesisHash = vi.fn();
    await assertCluster({ getGenesisHash } as unknown as Connection, "");
    expect(getGenesisHash).not.toHaveBeenCalled();
  });
});

describe("submitTransaction", () => {
  const tx = { serialize: () => Buffer.from("raw") } as unknown as Transaction;

  it("broadcasts through the app's own connection, not the wallet's", async () => {
    const sendRawTransaction = vi.fn().mockResolvedValue("sig");
    const connection = { sendRawTransaction } as unknown as Connection;
    const wallet = {
      signTransaction: vi.fn().mockResolvedValue(tx),
      sendTransaction: vi.fn(),
    };
    await expect(submitTransaction(wallet, connection, tx)).resolves.toBe("sig");
    // The wallet signs but must never choose where the transaction goes.
    expect(wallet.signTransaction).toHaveBeenCalledOnce();
    expect(wallet.sendTransaction).not.toHaveBeenCalled();
    expect(sendRawTransaction).toHaveBeenCalledOnce();
  });

  it("falls back to the wallet when it cannot sign without sending", async () => {
    const connection = { sendRawTransaction: vi.fn() } as unknown as Connection;
    const wallet = { sendTransaction: vi.fn().mockResolvedValue("sig") };
    await expect(submitTransaction(wallet, connection, tx)).resolves.toBe("sig");
    expect(wallet.sendTransaction).toHaveBeenCalledOnce();
  });
});

describe("confirmTransaction", () => {
  it("confirms against the blockhash the transaction was signed with", async () => {
    const confirm = vi.fn().mockResolvedValue({ value: { err: null } });
    const connection = { confirmTransaction: confirm } as unknown as Connection;
    const tx = { recentBlockhash: "bh", lastValidBlockHeight: 42 } as unknown as Transaction;
    await confirmTransaction(connection, "sig", tx);
    expect(confirm).toHaveBeenCalledWith(
      { signature: "sig", blockhash: "bh", lastValidBlockHeight: 42 },
      "confirmed",
    );
  });

  it("reports the on-chain error rather than a bare failure", async () => {
    const connection = {
      confirmTransaction: vi.fn().mockResolvedValue({ value: { err: { InstructionError: [0, "X"] } } }),
    } as unknown as Connection;
    const tx = { recentBlockhash: "bh", lastValidBlockHeight: 42 } as unknown as Transaction;
    await expect(confirmTransaction(connection, "sig", tx)).rejects.toThrow(/InstructionError/);
  });
});

describe("normalizeTxError", () => {
  it("tells the user to check their wallet network when the cluster is wrong", () => {
    for (const raw of [
      new Error("wrong cluster: the configured Solana RPC does not serve the network"),
      new Error("Attempt to load a program that does not exist"),
      new Error("ProgramAccountNotFound"),
    ]) {
      expect(normalizeTxError(raw).message).toMatch(/wallet is set to Devnet/i);
    }
  });
});
