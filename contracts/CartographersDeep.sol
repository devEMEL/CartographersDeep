// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {DeepDungeon} from "./DeepDungeon.sol";
import {DeepMarket} from "./DeepMarket.sol";

/**
 * @title CartographersDeep
 * @notice Shared encrypted 5x5 dungeon with private expeditions, noisy FHE surveys,
 *         two-step KMS-verified exits, and an ERC-6909 Map Fragment marketplace.
 * @dev Single-contract deployment keeps all encrypted handles under one ACL owner and
 *      makes marketplace escrow internal ERC-6909 transfers with no approval surface.
 */
contract CartographersDeep is ZamaEthereumConfig, Ownable, DeepDungeon, DeepMarket {
    constructor() Ownable(msg.sender) {}

    /**
     * @notice Starts a new dungeon epoch by generating 25 encrypted room rolls and 1 encrypted vault index.
     * @dev Only callable by the owner; the owner receives no FHE read access to the rolls or vault index.
     */
    function startEpoch() external onlyOwner {
        _startEpoch();
    }
}
