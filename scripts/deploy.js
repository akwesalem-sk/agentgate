const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

// Binance Agent ID registry on BSC mainnet (soulbound ERC-721).
const AGENT_ID = "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F";

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deployer:", deployer.address);

  const board = await (await hre.ethers.getContractFactory("AgentBountyBoard")).deploy(AGENT_ID);
  await board.waitForDeployment();
  const addr = await board.getAddress();
  console.log("AgentBountyBoard deployed:", addr);
  console.log(`Put this in frontend/.env.local: NEXT_PUBLIC_BOARD_ADDRESS=${addr}`);
  // Saved so scripts/agent.js knows which board to talk to.
  fs.writeFileSync(
    path.join(__dirname, "..", "deployment.json"),
    JSON.stringify({ board: addr, chainId: 56, agentIdRegistry: AGENT_ID }, null, 2) + "\n"
  );

  // Give BscScan a moment to index, then verify.
  await board.deploymentTransaction().wait(5);
  try {
    await hre.run("verify:verify", { address: addr, constructorArguments: [AGENT_ID] });
    console.log("Verified on BscScan.");
  } catch (e) {
    console.log("Verify failed, retry with:");
    console.log(`npx hardhat verify --network bsc ${addr} ${AGENT_ID}`);
    console.log(e.message);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
