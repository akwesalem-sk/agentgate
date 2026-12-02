"use client";

import { useEffect, useState } from "react";
import { useAccount, useConnect, useDisconnect, useReadContract, useSwitchChain, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BaseError, ContractFunctionRevertedError, erc721Abi } from "viem";
import { bsc } from "wagmi/chains";
import { AGENT_ID_ADDRESS, GATE_ADDRESS, BOARD_ADDRESS } from "@/lib/config";
import Board from "@/components/Board";
import { gateAbi } from "@/lib/abis";

const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

/** Turn a viem error into a sentence a user can act on. */
function explain(err: unknown): string {
  if (err instanceof BaseError) {
    const revert = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      switch (revert.data?.errorName) {
        case "NotAgentIdHolder": return "This wallet doesn't hold an Agent ID, so the contract rejected the claim.";
        case "AlreadyClaimed": return "This wallet already claimed its badge.";
      }
    }
    if (err.shortMessage.toLowerCase().includes("user rejected")) return "You cancelled the transaction in your wallet.";
    return err.shortMessage;
  }
  return "Something went wrong. Try again.";
}

export default function Home() {
  const queryClient = useQueryClient();
  const { address, isConnected, chainId } = useAccount();
  const { connectors, connect, isPending: connecting, error: connectError } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []); // avoids SSR/hydration mismatch with wallet state

  const onBsc = chainId === bsc.id;

  // THE AGENT ID CHECK: the registry is a soulbound ERC-721, so balanceOf > 0
  // means this exact address was issued an Agent ID. We read from BSC directly
  // (chainId: bsc.id) so the status shows even if the wallet is on another network.
  const idBalance = useReadContract({
    address: AGENT_ID_ADDRESS, abi: erc721Abi, functionName: "balanceOf",
    args: address ? [address] : undefined, chainId: bsc.id,
    query: { enabled: !!address },
  });
  const holdsAgentId = idBalance.data !== undefined ? idBalance.data > BigInt(0) : undefined;

  // Optional .ai name, resolved server-side (see app/api/agent-name/route.ts).
  const nameQuery = useQuery({
    queryKey: ["agent-name", address],
    enabled: !!address && holdsAgentId === true,
    queryFn: async () => {
      const r = await fetch(`/api/agent-name?address=${address}`);
      return ((await r.json()) as { name: string | null }).name;
    },
  });

  const badge = useReadContract({
    address: GATE_ADDRESS, abi: gateAbi, functionName: "badgeNumberOf",
    args: address ? [address] : undefined, chainId: bsc.id,
    query: { enabled: !!address && !!GATE_ADDRESS },
  });
  const badgeNumber = badge.data ?? BigInt(0);

  const { writeContract, data: txHash, isPending: signing, error: writeError, reset } = useWriteContract();
  const receipt = useWaitForTransactionReceipt({ hash: txHash, chainId: bsc.id });
  useEffect(() => {
    if (receipt.isSuccess) { badge.refetch(); queryClient.invalidateQueries(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt.isSuccess]);

  if (!mounted) return null;

  const claimed = badgeNumber > BigInt(0);
  const busy = signing || receipt.isLoading;
  const error = writeError ? explain(writeError) : receipt.error ? explain(receipt.error) : null;

  return (
    <main className="shell">
      <header>
        <h1>AgentGate</h1>
        <p className="lede">Hold a Binance Agent ID, unlock what's behind the gate.</p>
      </header>

      {!isConnected ? (
        <section className="panel">
          <h2>Connect a wallet</h2>
          <p>The wallet that holds your Agent ID.</p>
          <div className="row">
            {connectors.map((c) => (
              <button key={c.uid} className="btn" disabled={connecting} onClick={() => connect({ connector: c, chainId: bsc.id })}>
                {connecting ? "Connecting…" : `Connect ${c.name}`}
              </button>
            ))}
          </div>
          {connectError && <p className="msg bad">{connectError.message}</p>}
        </section>
      ) : (
        <>
          <section className={`gate ${holdsAgentId ? "open" : holdsAgentId === false ? "shut" : ""}`} aria-live="polite">
            <p className="who">{short(address)}</p>
            {idBalance.isLoading && <h2>Checking Agent ID…</h2>}
            {idBalance.isError && <h2>Couldn't read BNB Chain. <button className="link" onClick={() => idBalance.refetch()}>Retry</button></h2>}
            {holdsAgentId === true && <h2>{nameQuery.data ?? "Agent ID found"}</h2>}
            {holdsAgentId === false && <h2>No Agent ID in this wallet</h2>}
            {holdsAgentId === true && !nameQuery.data && !nameQuery.isLoading && <p className="sub">Name not resolved.</p>}
            {holdsAgentId === false && <p className="sub">Claim yours free in the Binance Wallet app, then reconnect with that wallet.</p>}
          </section>

          <section className="panel">
            <h2>Gate badge</h2>
            {!GATE_ADDRESS ? (
              <p className="sub">Optional: set NEXT_PUBLIC_GATE_ADDRESS to also show the simple badge gate.</p>
            ) : claimed ? (
              <p className="msg good">Badge #{badgeNumber.toString()} is yours. It's recorded on-chain.</p>
            ) : (
              <>
                <p>One badge per Agent ID holder. The contract checks your Agent ID again when you claim.</p>
                {!onBsc ? (
                  <button className="btn" disabled={switching} onClick={() => switchChain({ chainId: bsc.id })}>Switch to BNB Smart Chain</button>
                ) : (
                  <button className="btn primary" disabled={!holdsAgentId || busy}
                    onClick={() => { reset(); writeContract({ address: GATE_ADDRESS!, abi: gateAbi, functionName: "claimBadge", chainId: bsc.id }); }}>
                    {signing ? "Confirm in wallet…" : receipt.isLoading ? "Waiting for confirmation…" : "Claim badge"}
                  </button>
                )}
                {holdsAgentId === false && <p className="sub">Locked until this wallet holds an Agent ID.</p>}
              </>
            )}
            {error && <p className="msg bad">{error}</p>}
            {txHash && <p className="sub"><a href={`https://bscscan.com/tx/${txHash}`} target="_blank" rel="noreferrer">View transaction on BscScan</a></p>}
          </section>

          {BOARD_ADDRESS && address && <Board account={address} holdsAgentId={holdsAgentId} onBsc={onBsc} />}

          <button className="link" onClick={() => disconnect()}>Disconnect</button>
        </>
      )}

      <footer>
        {BOARD_ADDRESS && <a href={`https://bscscan.com/address/${BOARD_ADDRESS}#code`} target="_blank" rel="noreferrer">Board contract</a>}
        {GATE_ADDRESS && <a href={`https://bscscan.com/address/${GATE_ADDRESS}#code`} target="_blank" rel="noreferrer">Gate contract</a>}
        <a href={`https://bscscan.com/address/${AGENT_ID_ADDRESS}`} target="_blank" rel="noreferrer">Agent ID registry</a>
      </footer>
    </main>
  );
}
