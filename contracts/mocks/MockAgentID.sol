// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @dev TEST ONLY. Stands in for the real Agent ID registry on the local network.
contract MockAgentID {
    mapping(address => uint256) public balanceOf;

    function mint(address to) external {
        balanceOf[to] += 1;
    }
}
