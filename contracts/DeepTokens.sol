// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {ERC6909TokenSupply} from "@openzeppelin/contracts/token/ERC6909/extensions/ERC6909TokenSupply.sol";

/**
 * @title DeepTokens
 * @notice Public ERC-6909 economy for Cartographers' Deep.
 * @dev Token IDs below 1000 are fungibles (Energy, Relic, Expedition Permit).
 *      Token IDs from 1000 upward are per-(epoch, room) Map Fragments:
 *      `1000 + epoch * 100 + room`.
 */
abstract contract DeepTokens is ERC6909TokenSupply {
    uint256 public constant ENERGY_ID = 1;
    uint256 public constant RELIC_ID = 2;
    uint256 public constant PERMIT_ID = 3;
    uint256 public constant FRAGMENT_BASE_ID = 1000;

    uint256 public constant FAUCET_AMOUNT = 20;
    uint256 public constant FAUCET_COOLDOWN = 10 minutes;
    uint256 public constant ENERGY_PER_RELIC = 5;
    uint256 public constant RELICS_PER_PERMIT = 2;

    mapping(address player => uint256 lastClaimTime) public lastFaucetClaim;
    mapping(uint256 epoch => mapping(address player => bool claimed)) public freePermitClaimed;

    /// @notice Cumulative Relics earned by each explorer across all epochs (public leaderboard score).
    mapping(address player => uint256 totalRelics) public totalRelicsEarned;
    mapping(uint256 epoch => mapping(address player => uint256 relics)) public epochRelicsEarned;

    address[] private _leaderboardPlayers;
    mapping(address player => bool tracked) private _isLeaderboardPlayer;

    error InvalidFungibleTokenId(uint256 id);
    error InvalidFragmentCoordinates(uint256 epoch, uint8 room);
    error ZeroAmount();
    error FaucetCooldownActive(uint256 availableAt);
    error FreePermitAlreadyClaimed(uint256 epoch);
    error EpochNotActive();

    event FaucetClaimed(address indexed player, uint256 amount, uint256 nextAvailableAt);
    event FreePermitClaimed(uint256 indexed epoch, address indexed player);
    event PermitCrafted(address indexed player, uint256 permitsMinted, uint256 relicsBurned);
    event RelicsBurnedForEnergy(address indexed player, uint256 relicsBurned, uint256 energyMinted);

    /// @notice Returns the current dungeon epoch. Implemented by {DeepDungeon}.
    function currentEpoch() public view virtual returns (uint256);

    /// @notice Returns whether the current epoch has ended. Implemented by {DeepDungeon}.
    function epochEnded() public view virtual returns (bool);

    /**
     * @notice Computes the deterministic ERC-6909 token ID for a Map Fragment.
     */
    function fragmentId(uint256 epoch, uint8 room) public pure returns (uint256) {
        if (epoch == 0 || room >= 25) {
            revert InvalidFragmentCoordinates(epoch, room);
        }
        return FRAGMENT_BASE_ID + epoch * 100 + uint256(room);
    }

    /**
     * @notice Claims Energy from the rate-limited faucet.
     */
    function claimFaucet() external {
        uint256 lastClaim = lastFaucetClaim[msg.sender];
        if (lastClaim != 0 && block.timestamp < lastClaim + FAUCET_COOLDOWN) {
            revert FaucetCooldownActive(lastClaim + FAUCET_COOLDOWN);
        }
        lastFaucetClaim[msg.sender] = block.timestamp;
        _mintFungible(msg.sender, ENERGY_ID, FAUCET_AMOUNT);
        emit FaucetClaimed(msg.sender, FAUCET_AMOUNT, block.timestamp + FAUCET_COOLDOWN);
    }

    /**
     * @notice Claims the one free Expedition Permit granted per address per epoch.
     */
    function claimFreePermit() external {
        uint256 epoch = currentEpoch();
        if (epoch == 0 || epochEnded()) {
            revert EpochNotActive();
        }
        _claimFreePermitFor(epoch, msg.sender);
    }

    /**
     * @notice Burns Relics to craft Expedition Permits (2 Relics per Permit).
     */
    function craftPermit(uint256 count) external {
        if (count == 0) {
            revert ZeroAmount();
        }
        uint256 relicCost = count * RELICS_PER_PERMIT;
        _burn(msg.sender, RELIC_ID, relicCost);
        _mintFungible(msg.sender, PERMIT_ID, count);
        emit PermitCrafted(msg.sender, count, relicCost);
    }

    /**
     * @notice Burns Relics for Energy (5 Energy per Relic).
     */
    function burnRelics(uint256 relicAmount) external {
        if (relicAmount == 0) {
            revert ZeroAmount();
        }
        uint256 energyOut = relicAmount * ENERGY_PER_RELIC;
        _burn(msg.sender, RELIC_ID, relicAmount);
        _mintFungible(msg.sender, ENERGY_ID, energyOut);
        emit RelicsBurnedForEnergy(msg.sender, relicAmount, energyOut);
    }

    /**
     * @notice Returns all players recorded on the Relic leaderboard and their cumulative Relic scores.
     */
    function getLeaderboard() external view returns (address[] memory players, uint256[] memory scores) {
        uint256 len = _leaderboardPlayers.length;
        players = new address[](len);
        scores = new uint256[](len);
        for (uint256 i = 0; i < len; ++i) {
            address p = _leaderboardPlayers[i];
            players[i] = p;
            scores[i] = totalRelicsEarned[p];
        }
    }

    function _claimFreePermitFor(uint256 epoch, address player) internal {
        if (freePermitClaimed[epoch][player]) {
            revert FreePermitAlreadyClaimed(epoch);
        }
        freePermitClaimed[epoch][player] = true;
        _mintFungible(player, PERMIT_ID, 1);
        emit FreePermitClaimed(epoch, player);
    }

    function _mintFungible(address to, uint256 id, uint256 amount) internal {
        if (id == 0 || id >= FRAGMENT_BASE_ID) {
            revert InvalidFungibleTokenId(id);
        }
        _mint(to, id, amount);
    }

    function _mintFragment(address to, uint256 epoch, uint8 room, uint256 amount) internal returns (uint256 id) {
        id = fragmentId(epoch, room);
        _mint(to, id, amount);
    }

    function _recordRelicsEarned(uint256 epoch, address player, uint256 amount) internal {
        if (!_isLeaderboardPlayer[player]) {
            _isLeaderboardPlayer[player] = true;
            _leaderboardPlayers.push(player);
        }
        totalRelicsEarned[player] += amount;
        epochRelicsEarned[epoch][player] += amount;
    }
}
