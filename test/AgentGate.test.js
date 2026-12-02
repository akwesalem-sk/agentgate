const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("AgentGate", () => {
  async function setup() {
    const [holder, outsider] = await ethers.getSigners();
    const registry = await (await ethers.getContractFactory("MockAgentID")).deploy();
    const gate = await (await ethers.getContractFactory("AgentGate")).deploy(registry.target);
    await registry.mint(holder.address);
    return { gate, registry, holder, outsider };
  }

  it("rejects zero registry address", async () => {
    const f = await ethers.getContractFactory("AgentGate");
    await expect(f.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(f, "ZeroAddress");
  });

  it("reports holder status from balanceOf", async () => {
    const { gate, holder, outsider } = await setup();
    expect(await gate.isAgentIdHolder(holder.address)).to.equal(true);
    expect(await gate.isAgentIdHolder(outsider.address)).to.equal(false);
  });

  it("lets a holder claim once and numbers badges in order", async () => {
    const { gate, holder } = await setup();
    await expect(gate.connect(holder).claimBadge())
      .to.emit(gate, "BadgeClaimed").withArgs(holder.address, 1);
    expect(await gate.badgeNumberOf(holder.address)).to.equal(1);
    expect(await gate.hasClaimed(holder.address)).to.equal(true);
    await expect(gate.connect(holder).claimBadge())
      .to.be.revertedWithCustomError(gate, "AlreadyClaimed");
  });

  it("blocks wallets without an Agent ID", async () => {
    const { gate, outsider } = await setup();
    await expect(gate.connect(outsider).claimBadge())
      .to.be.revertedWithCustomError(gate, "NotAgentIdHolder").withArgs(outsider.address);
  });
});
