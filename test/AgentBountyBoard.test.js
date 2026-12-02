const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

const ONE = ethers.parseEther("1");

describe("AgentBountyBoard", () => {
  async function setup() {
    const [poster, worker, outsider] = await ethers.getSigners();
    const registry = await (await ethers.getContractFactory("MockAgentID")).deploy();
    const board = await (await ethers.getContractFactory("AgentBountyBoard")).deploy(registry.target);
    await registry.mint(worker.address);
    const deadline = (await time.latest()) + 3 * 24 * 3600;
    await board.connect(poster).postBounty("Summarise 10 BSC contracts", deadline, { value: ONE });
    return { board, poster, worker, outsider, deadline };
  }

  it("requires a reward and a future deadline", async () => {
    const { board, poster } = await setup();
    await expect(board.connect(poster).postBounty("x", (await time.latest()) + 100))
      .to.be.revertedWithCustomError(board, "NoReward");
    await expect(board.connect(poster).postBounty("x", 1, { value: 1 }))
      .to.be.revertedWithCustomError(board, "BadDeadline");
  });

  it("only Agent ID holders can claim; poster cannot claim own", async () => {
    const { board, poster, outsider } = await setup();
    await expect(board.connect(outsider).claimBounty(1))
      .to.be.revertedWithCustomError(board, "NotAgentIdHolder");
    await expect(board.connect(poster).claimBounty(1))
      .to.be.revertedWithCustomError(board, "NotAgentIdHolder");
  });

  it("happy path: claim, submit, approve pays worker and records track record", async () => {
    const { board, poster, worker } = await setup();
    await board.connect(worker).claimBounty(1);
    await board.connect(worker).submitWork(1, "ipfs://result");
    await expect(board.connect(poster).approve(1)).to.changeEtherBalance(worker, ONE);
    expect(await board.completed(worker.address)).to.equal(1);
    expect(await board.earned(worker.address)).to.equal(ONE);
    await expect(board.connect(poster).approve(1)).to.be.revertedWithCustomError(board, "WrongStatus");
  });

  it("only the worker can submit; only the poster can approve", async () => {
    const { board, poster, worker, outsider } = await setup();
    await board.connect(worker).claimBounty(1);
    await expect(board.connect(outsider).submitWork(1, "x")).to.be.revertedWithCustomError(board, "NotWorker");
    await board.connect(worker).submitWork(1, "x");
    await expect(board.connect(worker).approve(1)).to.be.revertedWithCustomError(board, "NotPoster");
  });

  it("poster can cancel while open, refunded", async () => {
    const { board, poster } = await setup();
    await expect(board.connect(poster).cancel(1)).to.changeEtherBalance(poster, ONE);
  });

  it("poster can reclaim a claimed bounty after the deadline", async () => {
    const { board, poster, worker, deadline } = await setup();
    await board.connect(worker).claimBounty(1);
    await expect(board.connect(poster).reclaim(1)).to.be.revertedWithCustomError(board, "TooEarly");
    await time.increaseTo(deadline + 1);
    await expect(board.connect(poster).reclaim(1)).to.changeEtherBalance(poster, ONE);
  });

  it("worker can pull payment if the poster never reviews", async () => {
    const { board, worker } = await setup();
    await board.connect(worker).claimBounty(1);
    await board.connect(worker).submitWork(1, "x");
    await expect(board.connect(worker).claimPayment(1)).to.be.revertedWithCustomError(board, "TooEarly");
    await time.increase(7 * 24 * 3600);
    await expect(board.connect(worker).claimPayment(1)).to.changeEtherBalance(worker, ONE);
  });

  it("counts each Agent ID holder once, however many bounties they claim", async () => {
    const { board, poster, worker } = await setup();
    const deadline = (await time.latest()) + 3 * 24 * 3600;
    await board.connect(poster).postBounty("Second task", deadline, { value: ONE });
    expect(await board.agentCount()).to.equal(0);
    await expect(board.connect(worker).claimBounty(1))
      .to.emit(board, "AgentJoined").withArgs(worker.address, 1);
    await board.connect(worker).claimBounty(2);
    expect(await board.agentCount()).to.equal(1);
    expect(await board.hasJoined(worker.address)).to.equal(true);
  });

  it("does not count wallets without an Agent ID", async () => {
    const { board, outsider } = await setup();
    await expect(board.connect(outsider).claimBounty(1)).to.be.reverted;
    expect(await board.agentCount()).to.equal(0);
  });
});
