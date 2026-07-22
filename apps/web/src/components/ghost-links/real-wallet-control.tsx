"use client";

import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { rawToUi } from "@ghost-links/shared";
import { WalletControl } from "./wallet-control";
import type { WalletStatus } from "@/lib/ghost-links/types";

/**
 * Real wallet control backed by @solana/wallet-adapter. Supplies live status,
 * address, and SOL balance to the presentational WalletControl, and delegates
 * connect/disconnect to the wallet modal + adapter.
 */
export function RealWalletControl() {
  const { connection } = useConnection();
  const { publicKey, connected, connecting, disconnect } = useWallet();
  const { setVisible } = useWalletModal();
  const [balanceLabel, setBalanceLabel] = useState<string | undefined>(undefined);

  useEffect(() => {
    let active = true;
    if (!connected || !publicKey) {
      setBalanceLabel(undefined);
      return;
    }
    void connection
      .getBalance(publicKey, "confirmed")
      .then((lamports) => {
        if (active) setBalanceLabel(`${rawToUi(BigInt(lamports), 9)} SOL`);
      })
      .catch(() => {
        if (active) setBalanceLabel(undefined);
      });
    return () => {
      active = false;
    };
  }, [connected, publicKey, connection]);

  const status: WalletStatus = connected
    ? "connected"
    : connecting
      ? "connecting"
      : "disconnected";

  return (
    <WalletControl
      status={status}
      address={publicKey?.toBase58()}
      balanceLabel={balanceLabel}
      onConnect={() => setVisible(true)}
      onDisconnect={() => void disconnect()}
    />
  );
}
