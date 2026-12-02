// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @dev Minimal slice of ERC-721 we need. Binance Agent ID is an ERC-721, so
///      `balanceOf(owner)` returns how many Agent IDs `owner` holds.
interface IAgentID {
    function balanceOf(address owner) external view returns (uint256);
}

/**
 * @title AgentGate
 * @notice Access control for Binance Agent ID (.ai) holders on BNB Smart Chain.
 *         Only wallets holding an Agent ID can claim a one-per-wallet badge.
 *         Other contracts can reuse `isAgentIdHolder` or copy the `onlyAgentId` modifier.
 *
 * HOW THE AGENT ID CHECK WORKS
 * ----------------------------
 * The Agent ID registry (BSC mainnet: 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F)
 * is a soulbound ERC-721. "Soulbound" means tokens cannot be transferred, so
 * `balanceOf(account) > 0` is a reliable proof that `account` itself was issued
 * an Agent ID. It cannot be borrowed, sold, or flash-loaned for one transaction.
 *
 * LIMITS (say these in your README/demo)
 * --------------------------------------
 * - The check runs at call time only. If an ID were ever revoked, a badge
 *   already issued here is not removed.
 * - It proves "this address holds an Agent ID", not who controls the address.
 */
contract AgentGate {
    /// @notice The Agent ID registry this gate trusts. Set once, never changes.
    IAgentID public immutable agentId;

    /// @notice Badge number given to each claimer (1-based, in claim order). 0 = none.
    mapping(address => uint256) public badgeNumberOf;

    /// @notice Total badges claimed so far.
    uint256 public totalClaimed;

    event BadgeClaimed(address indexed holder, uint256 indexed badgeNumber);

    error ZeroAddress();
    error NotAgentIdHolder(address account);
    error AlreadyClaimed(address account);

    /// @dev Reverts unless msg.sender holds at least one Agent ID.
    modifier onlyAgentId() {
        if (!isAgentIdHolder(msg.sender)) revert NotAgentIdHolder(msg.sender);
        _;
    }

    constructor(address agentIdRegistry) {
        if (agentIdRegistry == address(0)) revert ZeroAddress();
        agentId = IAgentID(agentIdRegistry);
    }

    /// @notice True if `account` holds at least one Agent ID.
    function isAgentIdHolder(address account) public view returns (bool) {
        return agentId.balanceOf(account) > 0;
    }

    /// @notice True if `account` has already claimed its badge.
    function hasClaimed(address account) external view returns (bool) {
        return badgeNumberOf[account] != 0;
    }

    /// @notice Gated action: claim your badge. Agent ID holders only, once per wallet.
    function claimBadge() external onlyAgentId returns (uint256 badgeNumber) {
        if (badgeNumberOf[msg.sender] != 0) revert AlreadyClaimed(msg.sender);

        badgeNumber = ++totalClaimed;
        badgeNumberOf[msg.sender] = badgeNumber;

        emit BadgeClaimed(msg.sender, badgeNumber);
    }
}
