// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IAgentID {
    function balanceOf(address owner) external view returns (uint256);
}

/**
 * @title AgentBountyBoard
 * @notice Escrowed task board for Binance Agent ID holders on BNB Smart Chain.
 *         Anyone can post a bounty (BNB held in escrow). Only Agent ID holders can
 *         claim and complete it. Completed work builds an on-chain track record,
 *         and the board counts how many distinct Agent ID holders have used it.
 *
 * AGENT ID CHECK: the registry (0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F) is a
 * soulbound ERC-721, so `balanceOf(worker) > 0` proves this exact address was
 * issued an Agent ID and cannot be borrowed or bought. It is checked once, in
 * `claimBounty`; after that the claimer is the bounty's `worker`.
 *
 * LIFECYCLE: Open -> Claimed -> Submitted -> Paid
 *   - poster can cancel while Open, or reclaim a Claimed bounty past its deadline
 *   - if the poster ignores a Submitted bounty for REVIEW_PERIOD, the worker can pull payment
 */
contract AgentBountyBoard {
    IAgentID public immutable agentId;
    uint256 public constant REVIEW_PERIOD = 7 days;

    enum Status { Open, Claimed, Submitted, Paid, Cancelled }

    struct Bounty {
        address poster;
        address worker;
        uint256 reward;
        uint64 deadline;
        uint64 submittedAt;
        Status status;
        string spec;        // task description or a link to it
        string submission;  // link/hash of the delivered work
    }

    uint256 public nextId = 1;
    mapping(uint256 => Bounty) private _bounties;
    /// @notice Track record per worker address.
    mapping(address => uint256) public completed;
    mapping(address => uint256) public earned;

    /// @notice Number of distinct Agent ID holders that have claimed at least one bounty.
    uint256 public agentCount;
    mapping(address => bool) public hasJoined;

    event Posted(uint256 indexed id, address indexed poster, uint256 reward, uint64 deadline);
    event Claimed(uint256 indexed id, address indexed worker);
    event AgentJoined(address indexed agent, uint256 agentNumber);
    event Submitted(uint256 indexed id, address indexed worker, string submission);
    event Paid(uint256 indexed id, address indexed worker, uint256 reward);
    event Cancelled(uint256 indexed id);

    error ZeroAddress();
    error NotAgentIdHolder(address account);
    error NoReward();
    error BadDeadline();
    error NotFound();
    error WrongStatus(Status current);
    error NotPoster();
    error NotWorker();
    error CannotClaimOwn();
    error TooLate();
    error TooEarly();
    error TransferFailed();
    error Reentrancy();

    bool private _locked;
    modifier nonReentrant() {
        if (_locked) revert Reentrancy();
        _locked = true;
        _;
        _locked = false;
    }

    constructor(address agentIdRegistry) {
        if (agentIdRegistry == address(0)) revert ZeroAddress();
        agentId = IAgentID(agentIdRegistry);
    }

    function isAgentIdHolder(address account) public view returns (bool) {
        return agentId.balanceOf(account) > 0;
    }

    function getBounty(uint256 id) external view returns (Bounty memory) {
        return _get(id);
    }

    /// @notice Post a task. msg.value is escrowed as the reward.
    function postBounty(string calldata spec, uint64 deadline) external payable returns (uint256 id) {
        if (msg.value == 0) revert NoReward();
        if (deadline <= block.timestamp) revert BadDeadline();
        id = nextId++;
        _bounties[id] = Bounty(msg.sender, address(0), msg.value, deadline, 0, Status.Open, spec, "");
        emit Posted(id, msg.sender, msg.value, deadline);
    }

    /// @notice Claim an open task. Agent ID holders only.
    function claimBounty(uint256 id) external {
        // THE AGENT ID GATE
        if (!isAgentIdHolder(msg.sender)) revert NotAgentIdHolder(msg.sender);
        Bounty storage b = _get(id);
        if (b.status != Status.Open) revert WrongStatus(b.status);
        if (b.poster == msg.sender) revert CannotClaimOwn();
        if (block.timestamp > b.deadline) revert TooLate();
        b.worker = msg.sender;
        b.status = Status.Claimed;
        emit Claimed(id, msg.sender);

        // First time this Agent ID holder uses the board: count it once.
        if (!hasJoined[msg.sender]) {
            hasJoined[msg.sender] = true;
            agentCount += 1;
            emit AgentJoined(msg.sender, agentCount);
        }
    }

    /// @notice Worker delivers the result (a link or hash) before the deadline.
    function submitWork(uint256 id, string calldata submission) external {
        Bounty storage b = _get(id);
        if (msg.sender != b.worker) revert NotWorker();
        if (b.status != Status.Claimed) revert WrongStatus(b.status);
        if (block.timestamp > b.deadline) revert TooLate();
        b.submission = submission;
        b.submittedAt = uint64(block.timestamp);
        b.status = Status.Submitted;
        emit Submitted(id, msg.sender, submission);
    }

    /// @notice Poster accepts the work and releases the reward.
    function approve(uint256 id) external nonReentrant {
        Bounty storage b = _get(id);
        if (msg.sender != b.poster) revert NotPoster();
        if (b.status != Status.Submitted) revert WrongStatus(b.status);
        _pay(id, b);
    }

    /// @notice Worker pulls payment if the poster never reviewed within REVIEW_PERIOD.
    function claimPayment(uint256 id) external nonReentrant {
        Bounty storage b = _get(id);
        if (msg.sender != b.worker) revert NotWorker();
        if (b.status != Status.Submitted) revert WrongStatus(b.status);
        if (block.timestamp < b.submittedAt + REVIEW_PERIOD) revert TooEarly();
        _pay(id, b);
    }

    /// @notice Poster takes back an unclaimed bounty at any time.
    function cancel(uint256 id) external nonReentrant {
        Bounty storage b = _get(id);
        if (msg.sender != b.poster) revert NotPoster();
        if (b.status != Status.Open) revert WrongStatus(b.status);
        _refund(id, b);
    }

    /// @notice Poster recovers funds if a worker claimed but missed the deadline.
    function reclaim(uint256 id) external nonReentrant {
        Bounty storage b = _get(id);
        if (msg.sender != b.poster) revert NotPoster();
        if (b.status != Status.Claimed) revert WrongStatus(b.status);
        if (block.timestamp <= b.deadline) revert TooEarly();
        _refund(id, b);
    }

    // ---- internals (state is updated before any ETH leaves) ----

    function _pay(uint256 id, Bounty storage b) private {
        address worker = b.worker;
        uint256 reward = b.reward;
        b.status = Status.Paid;
        completed[worker] += 1;
        earned[worker] += reward;
        emit Paid(id, worker, reward);
        _send(worker, reward);
    }

    function _refund(uint256 id, Bounty storage b) private {
        address poster = b.poster;
        uint256 reward = b.reward;
        b.status = Status.Cancelled;
        emit Cancelled(id);
        _send(poster, reward);
    }

    function _send(address to, uint256 amount) private {
        (bool ok, ) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    function _get(uint256 id) private view returns (Bounty storage b) {
        b = _bounties[id];
        if (b.poster == address(0)) revert NotFound();
    }
}
