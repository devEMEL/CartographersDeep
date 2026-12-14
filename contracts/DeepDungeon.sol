// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, ebool, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {DeepTokens} from "./DeepTokens.sol";

/**
 * @title DeepDungeon
 * @notice Encrypted 5x5 dungeon gameplay: epoch initialization, lazy room type derivation,
 *         noisy surveys, secret-branch-free room entry, fragment minting/redemption,
 *         and two-step KMS-verified expedition exit.
 */
abstract contract DeepDungeon is DeepTokens {
    uint8 public constant GRID_SIZE = 25;
    uint8 public constant GRID_WIDTH = 5;
    uint8 public constant SURFACE = 255;
    uint8 public constant STARTING_HEALTH = 3;

    uint8 public constant TYPE_EMPTY = 0;
    uint8 public constant TYPE_SUPPLIES = 1;
    uint8 public constant TYPE_RARE = 2;
    uint8 public constant TYPE_TRAP = 3;
    uint8 public constant TYPE_VAULT = 4;

    uint8 public constant DANGER_SAFE = 0;
    uint8 public constant DANGER_UNEASY = 1;
    uint8 public constant DANGER_DEADLY = 2;

    uint8 public constant VAULT_MIN_ROOM = 8;
    uint8 public constant VAULT_MAX_ROOM = 23;

    uint8 public constant RELICS_SUPPLIES = 1;
    uint8 public constant RELICS_RARE = 3;
    uint8 public constant RELICS_VAULT = 20;

    uint256 public constant FRAGMENTS_PER_MINT = 2;

    struct Expedition {
        uint8 position;
        bool active;
        bool pendingExit;
        euint8 health;
        euint8 pack;
        ebool tookVault;
    }

    struct SurveyClue {
        euint8 danger;
        ebool vaultNear;
        bool exists;
    }

    struct PendingExit {
        bytes32 haulHandle;
        bytes32 tookVaultHandle;
        bool exists;
    }

    uint256 private _currentEpoch;
    bool private _epochEnded;

    mapping(uint256 epoch => address winner) public epochWinner;

    // Strictly contract-only encrypted epoch secrets
    mapping(uint256 epoch => mapping(uint8 room => euint8 roll)) private _roomRolls;
    mapping(uint256 epoch => euint8 vaultIdx) private _vaultIndices;
    mapping(uint256 epoch => mapping(uint8 room => ebool lootLeft)) private _lootLeft;

    // Cached encrypted room types (shared handle per room; ACL-gated per player)
    mapping(uint256 epoch => mapping(uint8 room => euint8 roomType)) private _roomTypes;
    mapping(uint256 epoch => mapping(uint8 room => bool derived)) public roomTypeDerived;

    // Per-player expedition and clue handles
    mapping(uint256 epoch => mapping(address player => Expedition exp)) private _expeditions;
    mapping(uint256 epoch => mapping(address player => mapping(uint8 room => SurveyClue clue))) private _surveyClues;
    mapping(uint256 epoch => mapping(address player => PendingExit pending)) public pendingExits;

    // Public footprints and read-access tracking
    mapping(uint256 epoch => mapping(address player => mapping(uint8 room => bool entered))) public hasEnteredRoom;
    mapping(uint256 epoch => mapping(address player => mapping(uint8 room => bool allowed))) public hasRoomAccess;
    mapping(uint256 epoch => mapping(address player => mapping(uint8 room => bool minted))) public fragmentsMinted;
    mapping(uint256 epoch => mapping(uint8 room => address[] visitors)) private _roomVisitors;

    error InvalidRoom(uint8 room);
    error ExpeditionAlreadyActive();
    error ExpeditionNotActive();
    error ExitAlreadyPending();
    error NoPendingExit();
    error RoomNotAdjacent(uint8 currentPos, uint8 targetRoom);
    error RoomNotEntered(uint8 room);
    error FragmentsAlreadyMinted(uint8 room);

    event EpochStarted(uint256 indexed epoch);
    event EpochVaultClaimed(uint256 indexed epoch, address indexed winner);
    event ExpeditionStarted(uint256 indexed epoch, address indexed player);
    event RoomSurveyed(uint256 indexed epoch, address indexed player, uint8 indexed room);
    event RoomEntered(uint256 indexed epoch, address indexed player, uint8 indexed room);
    event FragmentsMinted(
        uint256 indexed epoch,
        address indexed player,
        uint8 indexed room,
        uint256 tokenId,
        uint256 amount
    );
    event FragmentRedeemed(uint256 indexed epoch, address indexed player, uint8 indexed room, uint256 tokenId);
    event ExitRequested(uint256 indexed epoch, address indexed player, bytes32 haulHandle, bytes32 tookVaultHandle);
    event ExitFinalized(uint256 indexed epoch, address indexed player, uint8 haul, bool tookVault);

    /// @inheritdoc DeepTokens
    function currentEpoch() public view override returns (uint256) {
        return _currentEpoch;
    }

    /// @inheritdoc DeepTokens
    function epochEnded() public view override returns (bool) {
        return _epochEnded;
    }

    /**
     * @notice Starts a new expedition in the current active epoch.
     * @dev Automatically claims the player's free per-epoch Permit if they have 0 Permits
     *      and haven't claimed it yet; otherwise burns 1 Permit.
     */
    function startExpedition() external {
        uint256 epoch = _requireActiveEpoch();
        Expedition storage exp = _expeditions[epoch][msg.sender];
        if (exp.active) revert ExpeditionAlreadyActive();
        if (exp.pendingExit) revert ExitAlreadyPending();

        if (balanceOf(msg.sender, PERMIT_ID) == 0 && !freePermitClaimed[epoch][msg.sender]) {
            _claimFreePermitFor(epoch, msg.sender);
        }
        _burn(msg.sender, PERMIT_ID, 1);

        euint8 health = FHE.asEuint8(STARTING_HEALTH);
        euint8 pack = FHE.asEuint8(0);
        ebool tookVault = FHE.asEbool(false);

        FHE.allowThis(health);
        FHE.allow(health, msg.sender);
        FHE.allowThis(pack);
        FHE.allow(pack, msg.sender);
        FHE.allowThis(tookVault);
        FHE.allow(tookVault, msg.sender);

        exp.position = SURFACE;
        exp.active = true;
        exp.pendingExit = false;
        exp.health = health;
        exp.pack = pack;
        exp.tookVault = tookVault;

        emit ExpeditionStarted(epoch, msg.sender);
    }

    /**
     * @notice Surveys an adjacent room for 1 Energy, producing a noisy encrypted danger reading
     *         (wrong 1 in 4 times) and an encrypted boolean indicating if the vault is adjacent to that room.
     */
    function survey(uint8 room) external {
        uint256 epoch = _requireActiveEpoch();
        if (room >= GRID_SIZE) revert InvalidRoom(room);

        Expedition storage exp = _expeditions[epoch][msg.sender];
        if (!exp.active) revert ExpeditionNotActive();
        if (exp.pendingExit) revert ExitAlreadyPending();
        if (!_isAdjacent(exp.position, room)) revert RoomNotAdjacent(exp.position, room);

        _burn(msg.sender, ENERGY_ID, 1);

        euint8 rType = _getOrDeriveRoomType(epoch, room);
        euint8 clueDanger = _computeNoisyDanger(rType);
        ebool vaultNear = _computeVaultAdjacency(epoch, room);

        FHE.allowThis(clueDanger);
        FHE.allow(clueDanger, msg.sender);
        FHE.allowThis(vaultNear);
        FHE.allow(vaultNear, msg.sender);

        _surveyClues[epoch][msg.sender][room] = SurveyClue({danger: clueDanger, vaultNear: vaultNear, exists: true});

        emit RoomSurveyed(epoch, msg.sender, room);
    }

    function _computeNoisyDanger(euint8 rType) private returns (euint8) {
        // True danger: Trap -> DEADLY(2), Rare/Vault -> UNEASY(1), Empty/Supplies -> SAFE(0)
        ebool isTrap = FHE.eq(rType, TYPE_TRAP);
        ebool isHigh = FHE.or(FHE.eq(rType, TYPE_RARE), FHE.eq(rType, TYPE_VAULT));
        euint8 trueDanger = FHE.select(
            isTrap,
            FHE.asEuint8(DANGER_DEADLY),
            FHE.select(isHigh, FHE.asEuint8(DANGER_UNEASY), FHE.asEuint8(DANGER_SAFE))
        );

        // 25% noise (randEbool && randEbool) shifts danger mod 3 without encrypted division
        ebool noiseTrigger = FHE.and(FHE.randEbool(), FHE.randEbool());
        ebool noiseDir = FHE.randEbool();
        euint8 shiftPlus1 = FHE.select(
            FHE.eq(trueDanger, DANGER_DEADLY),
            FHE.asEuint8(DANGER_SAFE),
            FHE.add(trueDanger, 1)
        );
        euint8 shiftMinus1 = FHE.select(
            FHE.eq(trueDanger, DANGER_SAFE),
            FHE.asEuint8(DANGER_DEADLY),
            FHE.sub(trueDanger, 1)
        );
        euint8 wrongDanger = FHE.select(noiseDir, shiftPlus1, shiftMinus1);
        return FHE.select(noiseTrigger, wrongDanger, trueDanger);
    }

    /**
     * @notice Enters an adjacent room for 1 Energy. Footprints are public; outcomes and room contents remain private.
     */
    function enterRoom(uint8 room) external {
        uint256 epoch = _requireActiveEpoch();
        if (room >= GRID_SIZE) revert InvalidRoom(room);

        Expedition storage exp = _expeditions[epoch][msg.sender];
        if (!exp.active) revert ExpeditionNotActive();
        if (exp.pendingExit) revert ExitAlreadyPending();
        if (!_isAdjacent(exp.position, room)) revert RoomNotAdjacent(exp.position, room);

        _burn(msg.sender, ENERGY_ID, 1);

        exp.position = room;
        if (!hasEnteredRoom[epoch][msg.sender][room]) {
            hasEnteredRoom[epoch][msg.sender][room] = true;
            _roomVisitors[epoch][room].push(msg.sender);
        }

        euint8 rType = _getOrDeriveRoomType(epoch, room);
        hasRoomAccess[epoch][msg.sender][room] = true;
        FHE.allow(rType, msg.sender);

        _applyRoomOutcome(epoch, room, rType, exp);

        emit RoomEntered(epoch, msg.sender, room);
    }

    function _applyRoomOutcome(uint256 epoch, uint8 room, euint8 rType, Expedition storage exp) private {
        ebool isAlive = FHE.gt(exp.health, 0);
        ebool isTrap = FHE.eq(rType, TYPE_TRAP);
        exp.health = FHE.select(FHE.and(isAlive, isTrap), FHE.sub(exp.health, 1), exp.health);
        FHE.allowThis(exp.health);
        FHE.allow(exp.health, msg.sender);

        _applyLoot(epoch, room, rType, isAlive, exp);
    }

    function _applyLoot(uint256 epoch, uint8 room, euint8 rType, ebool isAlive, Expedition storage exp) private {
        ebool isSupplies = FHE.eq(rType, TYPE_SUPPLIES);
        ebool isRare = FHE.eq(rType, TYPE_RARE);
        ebool isVault = FHE.eq(rType, TYPE_VAULT);

        euint8 lootAmount = FHE.asEuint8(0);
        lootAmount = FHE.select(isSupplies, FHE.asEuint8(RELICS_SUPPLIES), lootAmount);
        lootAmount = FHE.select(isRare, FHE.asEuint8(RELICS_RARE), lootAmount);
        lootAmount = FHE.select(isVault, FHE.asEuint8(RELICS_VAULT), lootAmount);

        ebool canClaim = FHE.and(isAlive, _lootLeft[epoch][room]);
        ebool claims = FHE.and(canClaim, FHE.or(FHE.or(isSupplies, isRare), isVault));

        exp.pack = FHE.select(claims, FHE.add(exp.pack, lootAmount), exp.pack);
        _lootLeft[epoch][room] = FHE.select(claims, FHE.asEbool(false), _lootLeft[epoch][room]);
        exp.tookVault = FHE.or(exp.tookVault, FHE.and(canClaim, isVault));

        FHE.allowThis(exp.pack);
        FHE.allow(exp.pack, msg.sender);
        FHE.allowThis(exp.tookVault);
        FHE.allow(exp.tookVault, msg.sender);
        FHE.allowThis(_lootLeft[epoch][room]);
    }

    /**
     * @notice Mints 2 ERC-6909 Map Fragments for a room the caller has publicly entered (once per discoverer per room).
     */
    function mintFragments(uint8 room) external {
        uint256 epoch = _requireActiveEpoch();
        if (room >= GRID_SIZE) revert InvalidRoom(room);
        if (_expeditions[epoch][msg.sender].pendingExit) revert ExitAlreadyPending();
        if (!hasEnteredRoom[epoch][msg.sender][room]) revert RoomNotEntered(room);
        if (fragmentsMinted[epoch][msg.sender][room]) revert FragmentsAlreadyMinted(room);

        _burn(msg.sender, ENERGY_ID, 1);
        fragmentsMinted[epoch][msg.sender][room] = true;

        uint256 tokenId = _mintFragment(msg.sender, epoch, room, FRAGMENTS_PER_MINT);
        emit FragmentsMinted(epoch, msg.sender, room, tokenId, FRAGMENTS_PER_MINT);
    }

    /**
     * @notice Burns 1 Map Fragment for `room` in the current epoch to grant the caller FHE read access
     *         to that room's encrypted type.
     */
    function redeemFragment(uint8 room) external {
        uint256 epoch = _requireActiveEpoch();
        if (room >= GRID_SIZE) revert InvalidRoom(room);
        if (_expeditions[epoch][msg.sender].pendingExit) revert ExitAlreadyPending();

        uint256 tokenId = fragmentId(epoch, room);
        _burn(msg.sender, tokenId, 1);

        euint8 rType = _getOrDeriveRoomType(epoch, room);
        hasRoomAccess[epoch][msg.sender][room] = true;
        FHE.allow(rType, msg.sender);

        emit FragmentRedeemed(epoch, msg.sender, room, tokenId);
    }

    /**
     * @notice Step 1 of exit: burns 1 Energy per row of depth (1 if still on surface), computes the final haul
     *         (pack if alive, else 0) and took-vault flag, marks both publicly decryptable, and locks the expedition.
     */
    function requestExit() external {
        uint256 epoch = _requireActiveEpoch();
        Expedition storage exp = _expeditions[epoch][msg.sender];
        if (!exp.active) revert ExpeditionNotActive();
        if (exp.pendingExit) revert ExitAlreadyPending();

        uint256 exitCost = exp.position == SURFACE ? 1 : (uint256(exp.position / GRID_WIDTH) + 1);
        _burn(msg.sender, ENERGY_ID, exitCost);

        ebool isAlive = FHE.gt(exp.health, 0);
        euint8 haul = FHE.select(isAlive, exp.pack, FHE.asEuint8(0));
        ebool tookVault = FHE.and(isAlive, exp.tookVault);

        FHE.allowThis(haul);
        FHE.makePubliclyDecryptable(haul);
        FHE.allowThis(tookVault);
        FHE.makePubliclyDecryptable(tookVault);

        bytes32 haulHandle = euint8.unwrap(haul);
        bytes32 tookVaultHandle = ebool.unwrap(tookVault);

        exp.active = false;
        exp.pendingExit = true;

        pendingExits[epoch][msg.sender] = PendingExit({
            haulHandle: haulHandle,
            tookVaultHandle: tookVaultHandle,
            exists: true
        });

        emit ExitRequested(epoch, msg.sender, haulHandle, tookVaultHandle);
    }

    /**
     * @notice Step 2 of exit for the current epoch: verifies KMS signatures against the stored handles
     *         and mints Relics.
     */
    function finalizeExit(bytes calldata abiEncodedCleartexts, bytes calldata decryptionProof) external {
        _finalizeExitForEpoch(_currentEpoch, abiEncodedCleartexts, decryptionProof);
    }

    /**
     * @notice Step 2 of exit for a specified epoch (allows finalizing even after an epoch rolls over).
     */
    function finalizeExitForEpoch(
        uint256 epoch,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external {
        _finalizeExitForEpoch(epoch, abiEncodedCleartexts, decryptionProof);
    }

    function getExpeditionState(
        uint256 epoch,
        address player
    )
        external
        view
        returns (
            uint8 position,
            bool active,
            bool pendingExit,
            bytes32 healthHandle,
            bytes32 packHandle,
            bytes32 tookVaultHandle
        )
    {
        Expedition storage exp = _expeditions[epoch][player];
        return (
            exp.position,
            exp.active,
            exp.pendingExit,
            euint8.unwrap(exp.health),
            euint8.unwrap(exp.pack),
            ebool.unwrap(exp.tookVault)
        );
    }

    function getSurveyClue(
        uint256 epoch,
        address player,
        uint8 room
    ) external view returns (bool exists, bytes32 dangerHandle, bytes32 vaultNearHandle) {
        if (room >= GRID_SIZE) revert InvalidRoom(room);
        SurveyClue storage clue = _surveyClues[epoch][player][room];
        return (clue.exists, euint8.unwrap(clue.danger), ebool.unwrap(clue.vaultNear));
    }

    function getRoomTypeHandle(uint256 epoch, uint8 room) external view returns (bytes32) {
        if (room >= GRID_SIZE) revert InvalidRoom(room);
        if (!roomTypeDerived[epoch][room]) return bytes32(0);
        return euint8.unwrap(_roomTypes[epoch][room]);
    }

    function getRoomVisitors(uint256 epoch, uint8 room) external view returns (address[] memory) {
        if (room >= GRID_SIZE) revert InvalidRoom(room);
        return _roomVisitors[epoch][room];
    }

    /**
     * @notice Returns the full 5x5 fog grid metadata for `player` in `epoch` in a single RPC call.
     */
    function getPlayerEpochMap(
        uint256 epoch,
        address player
    )
        external
        view
        returns (
            bool[25] memory entered,
            bool[25] memory access,
            bool[25] memory surveyed,
            bool[25] memory minted,
            uint8[25] memory visitorCounts,
            bytes32[25] memory roomHandles
        )
    {
        for (uint8 i = 0; i < GRID_SIZE; ++i) {
            entered[i] = hasEnteredRoom[epoch][player][i];
            access[i] = hasRoomAccess[epoch][player][i];
            surveyed[i] = _surveyClues[epoch][player][i].exists;
            minted[i] = fragmentsMinted[epoch][player][i];
            uint256 vCount = _roomVisitors[epoch][i].length;
            visitorCounts[i] = vCount > 255 ? 255 : uint8(vCount);
            if (roomTypeDerived[epoch][i]) {
                roomHandles[i] = euint8.unwrap(_roomTypes[epoch][i]);
            }
        }
    }

    function _startEpoch() internal {
        uint256 nextEpoch = _currentEpoch + 1;
        _currentEpoch = nextEpoch;
        _epochEnded = false;

        euint8 vaultIdx = FHE.randEuint8(16);
        FHE.allowThis(vaultIdx);
        _vaultIndices[nextEpoch] = vaultIdx;

        for (uint8 i = 0; i < GRID_SIZE; ++i) {
            euint8 roll = FHE.randEuint8(16);
            FHE.allowThis(roll);
            _roomRolls[nextEpoch][i] = roll;

            ebool loot = FHE.asEbool(true);
            FHE.allowThis(loot);
            _lootLeft[nextEpoch][i] = loot;
        }

        emit EpochStarted(nextEpoch);
    }

    function _finalizeExitForEpoch(
        uint256 epoch,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) internal {
        PendingExit storage pending = pendingExits[epoch][msg.sender];
        if (!pending.exists) revert NoPendingExit();

        bytes32[] memory handlesList = new bytes32[](2);
        handlesList[0] = pending.haulHandle;
        handlesList[1] = pending.tookVaultHandle;

        FHE.checkSignatures(handlesList, abiEncodedCleartexts, decryptionProof);

        (uint8 haul, bool tookVault) = abi.decode(abiEncodedCleartexts, (uint8, bool));

        delete pendingExits[epoch][msg.sender];
        _expeditions[epoch][msg.sender].pendingExit = false;

        if (haul > 0) {
            _mintFungible(msg.sender, RELIC_ID, haul);
            _recordRelicsEarned(epoch, msg.sender, haul);
        }

        if (tookVault && epoch == _currentEpoch && !_epochEnded) {
            _epochEnded = true;
            epochWinner[epoch] = msg.sender;
            emit EpochVaultClaimed(epoch, msg.sender);
        }

        emit ExitFinalized(epoch, msg.sender, haul, tookVault);
    }

    function _getOrDeriveRoomType(uint256 epoch, uint8 room) internal returns (euint8) {
        if (roomTypeDerived[epoch][room]) {
            return _roomTypes[epoch][room];
        }

        euint8 roll = _roomRolls[epoch][room];
        // Exact partition of 0..15:
        // 0..3 (4/16 = 25%)     -> TRAP
        // 4..5 (2/16 = 12.5%)   -> RARE
        // 6..10 (5/16 = 31.25%) -> SUPPLIES
        // 11..15 (5/16 = 31.25%)-> EMPTY
        euint8 rType = FHE.asEuint8(TYPE_EMPTY);
        rType = FHE.select(FHE.lt(roll, 11), FHE.asEuint8(TYPE_SUPPLIES), rType);
        rType = FHE.select(FHE.lt(roll, 6), FHE.asEuint8(TYPE_RARE), rType);
        rType = FHE.select(FHE.lt(roll, 4), FHE.asEuint8(TYPE_TRAP), rType);

        if (room >= VAULT_MIN_ROOM && room <= VAULT_MAX_ROOM) {
            ebool isVault = FHE.eq(_vaultIndices[epoch], room - VAULT_MIN_ROOM);
            rType = FHE.select(isVault, FHE.asEuint8(TYPE_VAULT), rType);
        }

        FHE.allowThis(rType);
        _roomTypes[epoch][room] = rType;
        roomTypeDerived[epoch][room] = true;
        return rType;
    }

    function _computeVaultAdjacency(uint256 epoch, uint8 room) internal returns (ebool) {
        ebool near = FHE.asEbool(false);
        euint8 vIdx = _vaultIndices[epoch];

        if (room >= GRID_WIDTH) {
            near = _orIfDeepVaultCandidate(near, vIdx, room - GRID_WIDTH);
        }
        if (room < GRID_SIZE - GRID_WIDTH) {
            near = _orIfDeepVaultCandidate(near, vIdx, room + GRID_WIDTH);
        }
        if (room % GRID_WIDTH > 0) {
            near = _orIfDeepVaultCandidate(near, vIdx, room - 1);
        }
        if (room % GRID_WIDTH < GRID_WIDTH - 1) {
            near = _orIfDeepVaultCandidate(near, vIdx, room + 1);
        }
        return near;
    }

    function _orIfDeepVaultCandidate(ebool acc, euint8 vIdx, uint8 neighbor) private returns (ebool) {
        if (neighbor >= VAULT_MIN_ROOM && neighbor <= VAULT_MAX_ROOM) {
            return FHE.or(acc, FHE.eq(vIdx, neighbor - VAULT_MIN_ROOM));
        }
        return acc;
    }

    function _isAdjacent(uint8 currentPos, uint8 targetRoom) internal pure returns (bool) {
        if (targetRoom >= GRID_SIZE) return false;
        if (currentPos == SURFACE) {
            return targetRoom < GRID_WIDTH;
        }
        if (currentPos >= GRID_SIZE) return false;
        uint8 r1 = currentPos / GRID_WIDTH;
        uint8 c1 = currentPos % GRID_WIDTH;
        uint8 r2 = targetRoom / GRID_WIDTH;
        uint8 c2 = targetRoom % GRID_WIDTH;
        uint8 dr = r1 > r2 ? r1 - r2 : r2 - r1;
        uint8 dc = c1 > c2 ? c1 - c2 : c2 - c1;
        return (dr + dc) == 1;
    }

    function _requireActiveEpoch() internal view returns (uint256 epoch) {
        epoch = _currentEpoch;
        if (epoch == 0 || _epochEnded) {
            revert EpochNotActive();
        }
    }
}
