import { http, createConfig } from "wagmi";
import { bsc } from "wagmi/chains";
import { injected } from "@wagmi/core";
import type { Address } from "viem";

/** Binance Agent ID registry on BSC mainnet (soulbound ERC-721). */
export const AGENT_ID_ADDRESS: Address = "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F";

/** Your deployed contracts. Undefined until set in .env.local. */
export const GATE_ADDRESS = process.env.NEXT_PUBLIC_GATE_ADDRESS as Address | undefined;
export const BOARD_ADDRESS = process.env.NEXT_PUBLIC_BOARD_ADDRESS as Address | undefined;

export const wagmiConfig = createConfig({
  chains: [bsc], // BNB Smart Chain, chainId 56
  connectors: [injected()], // browser wallet extensions (MetaMask, Binance Wallet, etc.)
  transports: { [bsc.id]: http(process.env.NEXT_PUBLIC_BSC_RPC || undefined) },
  ssr: true,
});