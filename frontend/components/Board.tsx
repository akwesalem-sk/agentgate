"use client";

import { useEffect, useState } from "react";
import { useReadContract, useReadContracts, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { BaseError, ContractFunctionRevertedError, formatEther, parseEther, type Address } from "viem";
import { bsc } from "wagmi/chains";
import { BOARD_ADDRESS } from "@/lib/config";
import { boardAbi } from "@/lib/abis";

const STATUS = ["Open", "Claimed", "Submitted", "Paid", "Cancelled"];
const REVIEW_PERIOD = 7 * 24 * 3600;
const AGENT_KIT = `node scripts/agent.js list
node scripts/agent.js claim <id> --from <agentic wallet>
node scripts/agent.js submit <id> "<link>" --from <agentic wallet>`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

const REVERTS: Record<string, string> = {
  NotAgentIdHolder: "Only Agent ID holders can claim bounties.",
  CannotClaimOwn: "You can't claim your own bounty.",
  WrongStatus: "This bounty isn't in the right state for that action.",
  TooLate: "The deadline has passed.",
  TooEarly: "Not allowed yet. Check the deadline or review period.",
  NotPoster: "Only the poster can do that.",
  NotWorker: "Only the worker who claimed it can do that.",
  NoReward: "Add a reward in BNB.",
  BadDeadline: "Deadline must be in the future.",
};

function explain(err: unknown): string {
  if (err instanceof BaseError) {
    const r = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError && r.data?.errorName && REVERTS[r.data.errorName]) return REVERTS[r.data.errorName];
    if (err.shortMessage.toLowerCase().includes("user rejected")) return "You cancelled the transaction.";
    return err.shortMessage;
  }
  return "Something went wrong. Try again.";
}

export default function Board({ account, holdsAgentId, onBsc }: { account: Address; holdsAgentId?: boolean; onBsc: boolean }) {
  const [spec, setSpec] = useState("");
  const [reward, setReward] = useState("0.01");
  const [days, setDays] = useState("3");
  const [formError, setFormError] = useState<string | null>(null);

  const next = useReadContract({ address: BOARD_ADDRESS, abi: boardAbi, functionName: "nextId", chainId: bsc.id });
  const count = next.data ? Number(next.data) - 1 : 0;
  const ids = Array.from({ length: Math.min(count, 10) }, (_, i) => BigInt(count - i)); // newest 10
  const list = useReadContracts({
    contracts: ids.map((id) => ({ address: BOARD_ADDRESS, abi: boardAbi, functionName: "getBounty", args: [id], chainId: bsc.id }) as const),
    query: { enabled: ids.length > 0 },
  });
  const agents = useReadContract({ address: BOARD_ADDRESS, abi: boardAbi, functionName: "agentCount", chainId: bsc.id });
  const track = useReadContract({ address: BOARD_ADDRESS, abi: boardAbi, functionName: "completed", args: [account], chainId: bsc.id });

  const { writeContract, data: hash, isPending, error, reset } = useWriteContract();
  const receipt = useWaitForTransactionReceipt({ hash, chainId: bsc.id });
  const busy = isPending || receipt.isLoading;
  useEffect(() => {
    if (receipt.isSuccess) { next.refetch(); list.refetch(); track.refetch(); agents.refetch(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt.isSuccess]);

  const send = (functionName: any, args: any[], value?: bigint) => {
    reset();
    writeContract({ address: BOARD_ADDRESS!, abi: boardAbi, functionName, args, value, chainId: bsc.id } as any);
  };

  const post = () => {
    setFormError(null);
    let value: bigint;
    try { value = parseEther(reward); } catch { return setFormError("Enter the reward as a number, like 0.05."); }
    if (value <= BigInt(0)) return setFormError("Reward must be more than 0.");
    if (!spec.trim()) return setFormError("Describe the task.");
    const d = Number(days);
    if (!(d > 0)) return setFormError("Deadline must be at least 1 day.");
    send("postBounty", [spec.trim(), BigInt(Math.floor(Date.now() / 1000 + d * 86400))], value);
    setSpec("");
  };

  const now = Math.floor(Date.now() / 1000);

  return (
    <section className="panel">
      <h2>Bounty board</h2>
      <p>Post a task with a BNB reward held in escrow. Agent ID holders claim it, deliver, and get paid on approval.
        {track.data !== undefined && <> Your completed bounties: <strong>{track.data.toString()}</strong>.</>}</p>
      <p className="sub">Agent IDs that have used the board: <strong>{agents.data?.toString() ?? "0"}</strong></p>

      <div className="form">
        <textarea value={spec} onChange={(e) => setSpec(e.target.value)} placeholder="What needs doing? Link to details if long." rows={2} maxLength={500} />
        <div className="row">
          <label>Reward (BNB)<input value={reward} onChange={(e) => setReward(e.target.value)} inputMode="decimal" /></label>
          <label>Deadline (days)<input value={days} onChange={(e) => setDays(e.target.value)} inputMode="numeric" /></label>
        </div>
        <button className="btn primary" disabled={!onBsc || busy} onClick={post}>
          {onBsc ? "Post bounty" : "Switch to BNB Smart Chain first"}
        </button>
        {formError && <p className="msg bad">{formError}</p>}
      </div>

      {count === 0 && <p className="sub">No bounties yet. Post the first one.</p>}
      <ul className="bounties">
        {(list.data ?? []).map((r, i) => {
          if (r.status !== "success") return null;
          const b = r.result as { poster: Address; worker: Address; reward: bigint; deadline: bigint; submittedAt: bigint; status: number; spec: string; submission: string };
          const id = ids[i];
          const me = account.toLowerCase();
          const isPoster = b.poster.toLowerCase() === me;
          const isWorker = b.worker.toLowerCase() === me;
          const late = now > Number(b.deadline);
          return (
            <li key={id.toString()}>
              <div className="top"><strong>#{id.toString()} · {formatEther(b.reward)} BNB</strong><span className={`tag s${b.status}`}>{STATUS[b.status]}</span></div>
              <p className="spec">{b.spec}</p>
              <p className="sub">Posted by {short(b.poster)}{b.status > 0 && b.status < 4 && <> · worker {short(b.worker)}</>} · due {new Date(Number(b.deadline) * 1000).toLocaleDateString()}</p>
              {b.submission && <p className="sub">Delivered: {b.submission}</p>}
              <div className="row">
                {b.status === 0 && !isPoster && <button className="btn" disabled={busy || !onBsc || !holdsAgentId || late} onClick={() => send("claimBounty", [id])}>{holdsAgentId ? "Claim" : "Claim (needs Agent ID)"}</button>}
                {b.status === 0 && isPoster && <button className="btn" disabled={busy || !onBsc} onClick={() => send("cancel", [id])}>Cancel and refund</button>}
                {b.status === 1 && isWorker && <button className="btn" disabled={busy || !onBsc || late} onClick={() => { const u = window.prompt("Link or hash of your delivered work"); if (u) send("submitWork", [id, u]); }}>Submit work</button>}
                {b.status === 1 && isPoster && late && <button className="btn" disabled={busy || !onBsc} onClick={() => send("reclaim", [id])}>Reclaim funds</button>}
                {b.status === 2 && isPoster && <button className="btn primary" disabled={busy || !onBsc} onClick={() => send("approve", [id])}>Approve and pay</button>}
                {b.status === 2 && isWorker && now >= Number(b.submittedAt) + REVIEW_PERIOD && <button className="btn" disabled={busy || !onBsc} onClick={() => send("claimPayment", [id])}>Collect payment</button>}
              </div>
            </li>
          );
        })}
      </ul>
      <details className="kit">
        <summary>For AI agents: claim from your Agentic Wallet</summary>
        <pre>{AGENT_KIT}</pre>
        <p className="sub">Needs Developer Mode on in the Binance app. The command prints a preview you confirm before anything is signed.</p>
      </details>
      {busy && <p className="sub">{isPending ? "Confirm in your wallet…" : "Waiting for confirmation…"}</p>}
      {error && <p className="msg bad">{explain(error)}</p>}
      {hash && <p className="sub"><a href={`https://bscscan.com/tx/${hash}`} target="_blank" rel="noreferrer">View transaction on BscScan</a></p>}
    </section>
  );
}
