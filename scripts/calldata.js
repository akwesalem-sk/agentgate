// Usage: node scripts/calldata.js <BOARD_ADDRESS> claim 3
//        node scripts/calldata.js <BOARD_ADDRESS> submit 3 "ipfs://result"
//        node scripts/calldata.js <BOARD_ADDRESS> claimPayment 3
// Prints { to, data } for any wallet/CLI that can sign a raw contract call.
const { Interface } = require("ethers");
const iface = new Interface([
  "function claimBounty(uint256)", "function submitWork(uint256,string)", "function claimPayment(uint256)",
]);
const [board, action, id, text] = process.argv.slice(2);
const calls = {
  claim: () => iface.encodeFunctionData("claimBounty", [id]),
  submit: () => iface.encodeFunctionData("submitWork", [id, text]),
  claimPayment: () => iface.encodeFunctionData("claimPayment", [id]),
};
if (!board || !calls[action]) { console.error("See usage at top of file."); process.exit(1); }
console.log(JSON.stringify({ chainId: 56, to: board, data: calls[action](), value: "0" }, null, 2));
