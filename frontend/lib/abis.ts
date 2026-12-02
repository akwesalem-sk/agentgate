/** Only the AgentGate functions the UI uses. */
export const gateAbi = [
  { type: "function", name: "claimBadge", stateMutability: "nonpayable", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "badgeNumberOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "totalClaimed", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "error", name: "NotAgentIdHolder", inputs: [{ name: "account", type: "address" }] },
  { type: "error", name: "AlreadyClaimed", inputs: [{ name: "account", type: "address" }] },
  { type: "error", name: "ZeroAddress", inputs: [] },
] as const;

/** AgentBountyBoard functions used by the UI. Status: 0 Open, 1 Claimed, 2 Submitted, 3 Paid, 4 Cancelled. */
export const boardAbi = [
  { type: "function", name: "nextId", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "agentCount", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "completed", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  {
    type: "function", name: "getBounty", stateMutability: "view", inputs: [{ type: "uint256" }],
    outputs: [{ type: "tuple", components: [
      { name: "poster", type: "address" }, { name: "worker", type: "address" },
      { name: "reward", type: "uint256" }, { name: "deadline", type: "uint64" },
      { name: "submittedAt", type: "uint64" }, { name: "status", type: "uint8" },
      { name: "spec", type: "string" }, { name: "submission", type: "string" },
    ] }],
  },
  { type: "function", name: "postBounty", stateMutability: "payable", inputs: [{ name: "spec", type: "string" }, { name: "deadline", type: "uint64" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "claimBounty", stateMutability: "nonpayable", inputs: [{ type: "uint256" }], outputs: [] },
  { type: "function", name: "submitWork", stateMutability: "nonpayable", inputs: [{ type: "uint256" }, { type: "string" }], outputs: [] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ type: "uint256" }], outputs: [] },
  { type: "function", name: "claimPayment", stateMutability: "nonpayable", inputs: [{ type: "uint256" }], outputs: [] },
  { type: "function", name: "cancel", stateMutability: "nonpayable", inputs: [{ type: "uint256" }], outputs: [] },
  { type: "function", name: "reclaim", stateMutability: "nonpayable", inputs: [{ type: "uint256" }], outputs: [] },
  { type: "error", name: "NotAgentIdHolder", inputs: [{ name: "account", type: "address" }] },
  { type: "error", name: "NoReward", inputs: [] }, { type: "error", name: "BadDeadline", inputs: [] },
  { type: "error", name: "NotFound", inputs: [] }, { type: "error", name: "WrongStatus", inputs: [{ name: "current", type: "uint8" }] },
  { type: "error", name: "NotPoster", inputs: [] }, { type: "error", name: "NotWorker", inputs: [] },
  { type: "error", name: "CannotClaimOwn", inputs: [] }, { type: "error", name: "TooLate", inputs: [] },
  { type: "error", name: "TooEarly", inputs: [] }, { type: "error", name: "TransferFailed", inputs: [] },
  { type: "error", name: "Reentrancy", inputs: [] },
] as const;
