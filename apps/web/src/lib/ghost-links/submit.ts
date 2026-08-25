import { SendTransactionError, type Connection, type Transaction } from "@solana/web3.js";

/** The subset of the wallet-adapter surface this module needs. */
type SubmitWallet = {
  signTransaction?: (tx: Transaction) => Promise<Transaction>;
  sendTransaction: (tx: Transaction, connection: Connection) => Promise<string>;
};

/**
 * Fails fast when the RPC this deployment is pointed at serves a different
 * cluster than /api/v1/config reports. Without this the mismatch only shows up
 * as a confusing "program does not exist" much later, after the user has
 * already approved a signature.
 */
export async function assertCluster(
  connection: Connection,
  expectedGenesisHash: string | undefined,
): Promise<void> {
  if (!expectedGenesisHash) return;
  const actual = await connection.getGenesisHash();
  if (actual !== expectedGenesisHash) {
    throw new Error(
      "wrong cluster: the configured Solana RPC does not serve the network this deployment expects. " +
        "Nothing was submitted.",
    );
  }
}

/**
 * Signs with the wallet but broadcasts through the app's own connection.
 *
 * `wallet.sendTransaction` lets the wallet choose where to broadcast, so a
 * wallet left on mainnet submits there instead — the transaction fails and
 * never appears on the cluster this deployment serves, which is impossible to
 * tell apart from an RPC outage. Signing locally and submitting through
 * `connection` pins the broadcast to the configured cluster. Wallets that
 * cannot sign without sending fall back to the old path.
 *
 * Preflight runs against our own RPC, so simulation failures surface here with
 * their program logs rather than as an opaque "transaction failed".
 */
export async function submitTransaction(
  wallet: SubmitWallet,
  connection: Connection,
  transaction: Transaction,
): Promise<string> {
  try {
    if (!wallet.signTransaction) {
      return await wallet.sendTransaction(transaction, connection);
    }
    const signed = await wallet.signTransaction(transaction);
    return await connection.sendRawTransaction(signed.serialize(), {
      preflightCommitment: "confirmed",
      maxRetries: 5,
    });
  } catch (error) {
    throw await withSimulationLogs(error, connection);
  }
}

/**
 * Confirms against the blockhash the transaction was actually signed with.
 * Re-fetching a fresh blockhash to confirm against — as this used to do —
 * measures expiry from the wrong starting point and can wait long past the
 * point where the transaction could still land.
 */
export async function confirmTransaction(
  connection: Connection,
  signature: string,
  transaction: Transaction,
): Promise<void> {
  const blockhash = transaction.recentBlockhash;
  const lastValidBlockHeight = transaction.lastValidBlockHeight;
  const conf =
    blockhash && lastValidBlockHeight !== undefined
      ? await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed")
      : await connection.confirmTransaction(signature, "confirmed");
  if (conf.value.err) {
    throw new Error(`transaction failed on-chain: ${JSON.stringify(conf.value.err)}`);
  }
}

/** Attaches program logs to a send failure so the cause is diagnosable. */
async function withSimulationLogs(error: unknown, connection: Connection): Promise<unknown> {
  if (!(error instanceof SendTransactionError)) return error;
  try {
    const logs = await error.getLogs(connection);
    if (logs?.length) {
      return new Error(`${error.message} — program logs: ${logs.slice(-6).join(" | ")}`);
    }
  } catch {
    // Log retrieval is best-effort; keep the original error.
  }
  return error;
}
