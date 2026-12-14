import { FhevmType } from "@fhevm/hardhat-plugin";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { CartographersDeep } from "../types";

const ENERGY_ID = 1n;
const RELIC_ID = 2n;
const PERMIT_ID = 3n;

const TYPE_EMPTY = 0n;
const TYPE_SUPPLIES = 1n;
const TYPE_RARE = 2n;
const TYPE_TRAP = 3n;
const TYPE_VAULT = 4n;

describe("CartographersDeep", function () {
  let contract: CartographersDeep;
  let contractAddress: string;
  let owner: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;

  beforeEach(async function () {
    [owner, alice, bob] = await ethers.getSigners();
    const factory = await ethers.getContractFactory("CartographersDeep");
    contract = (await factory.deploy()) as unknown as CartographersDeep;
    await contract.waitForDeployment();
    contractAddress = await contract.getAddress();
    await fhevm.assertCoprocessorInitialized(contract, "CartographersDeep");
  });

  async function decryptRoomType(room: number, signer: HardhatEthersSigner): Promise<bigint> {
    const epoch = await contract.currentEpoch();
    const handle = await contract.getRoomTypeHandle(epoch, room);
    return fhevm.userDecryptEuint(FhevmType.euint8, handle, contractAddress, signer);
  }

  async function decryptExpedition(epoch: bigint, player: HardhatEthersSigner) {
    const state = await contract.getExpeditionState(epoch, player.address);
    const health = await fhevm.userDecryptEuint(FhevmType.euint8, state.healthHandle, contractAddress, player);
    const pack = await fhevm.userDecryptEuint(FhevmType.euint8, state.packHandle, contractAddress, player);
    const tookVault = await fhevm.userDecryptEbool(state.tookVaultHandle, contractAddress, player);
    return {
      position: state.position,
      active: state.active,
      pendingExit: state.pendingExit,
      healthHandle: state.healthHandle,
      packHandle: state.packHandle,
      tookVaultHandle: state.tookVaultHandle,
      health,
      pack,
      tookVault,
    };
  }

  async function finalizePendingExit(player: HardhatEthersSigner, targetEpoch: bigint) {
    const pending = await contract.pendingExits(targetEpoch, player.address);
    expect(pending.exists).to.equal(true);

    const results = await fhevm.publicDecrypt([pending.haulHandle, pending.tookVaultHandle]);

    const finalizeTx = await contract
      .connect(player)
      .finalizeExitForEpoch(targetEpoch, results.abiEncodedClearValues, results.decryptionProof);
    await finalizeTx.wait();

    const haul = results.clearValues[pending.haulHandle as `0x${string}`];
    const tookVault = results.clearValues[pending.tookVaultHandle as `0x${string}`];
    return { haul, tookVault, results };
  }

  async function exitAndFinalize(player: HardhatEthersSigner, epoch?: bigint) {
    const targetEpoch = epoch ?? (await contract.currentEpoch());
    const tx = await contract.connect(player).requestExit();
    await tx.wait();
    return finalizePendingExit(player, targetEpoch);
  }

  describe("Epoch & Economy", function () {
    it("only owner can start an epoch and actions revert before epoch 1", async function () {
      await expect(contract.connect(alice).startEpoch()).to.be.revertedWithCustomError(
        contract,
        "OwnableUnauthorizedAccount",
      );
      await expect(contract.connect(alice).claimFreePermit()).to.be.revertedWithCustomError(contract, "EpochNotActive");
      await expect(contract.connect(alice).startExpedition()).to.be.revertedWithCustomError(contract, "EpochNotActive");

      await expect(contract.connect(owner).startEpoch()).to.emit(contract, "EpochStarted").withArgs(1n);
      expect(await contract.currentEpoch()).to.equal(1n);
      expect(await contract.epochEnded()).to.equal(false);
    });

    it("enforces faucet cooldown and free permit per epoch", async function () {
      await contract.startEpoch();

      await expect(contract.connect(alice).claimFaucet()).to.emit(contract, "FaucetClaimed");
      expect(await contract.balanceOf(alice.address, ENERGY_ID)).to.equal(20n);

      await expect(contract.connect(alice).claimFaucet()).to.be.revertedWithCustomError(
        contract,
        "FaucetCooldownActive",
      );

      await time.increase(10 * 60 + 1);
      await contract.connect(alice).claimFaucet();
      expect(await contract.balanceOf(alice.address, ENERGY_ID)).to.equal(40n);

      await contract.connect(alice).claimFreePermit();
      expect(await contract.balanceOf(alice.address, PERMIT_ID)).to.equal(1n);

      await expect(contract.connect(alice).claimFreePermit()).to.be.revertedWithCustomError(
        contract,
        "FreePermitAlreadyClaimed",
      );
    });

    it("computes deterministic fragment IDs and enforces range bounds", async function () {
      expect(await contract.fragmentId(1n, 0)).to.equal(1100n);
      expect(await contract.fragmentId(2n, 24)).to.equal(1224n);
      await expect(contract.fragmentId(0n, 0)).to.be.revertedWithCustomError(contract, "InvalidFragmentCoordinates");
      await expect(contract.fragmentId(1n, 25)).to.be.revertedWithCustomError(contract, "InvalidFragmentCoordinates");
    });
  });

  describe("Confidential Expedition, Survey, Loot & Exit", function () {
    beforeEach(async function () {
      await contract.startEpoch();
      await contract.connect(alice).claimFaucet();
      await contract.connect(bob).claimFaucet();
    });

    it("initializes private health and pack, enforces adjacency, and keeps state private", async function () {
      await expect(contract.connect(alice).startExpedition())
        .to.emit(contract, "ExpeditionStarted")
        .withArgs(1n, alice.address);

      const exp = await decryptExpedition(1n, alice);
      expect(exp.active).to.equal(true);
      expect(exp.position).to.equal(255n); // SURFACE
      expect(exp.health).to.equal(3n);
      expect(exp.pack).to.equal(0n);
      expect(exp.tookVault).to.equal(false);

      // Bob cannot decrypt Alice's health
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, exp.healthHandle, contractAddress, bob)).to.be.rejected;

      // From SURFACE, only row 0 (rooms 0..4) is adjacent
      await expect(contract.connect(alice).enterRoom(5)).to.be.revertedWithCustomError(contract, "RoomNotAdjacent");
      await expect(contract.connect(alice).survey(5)).to.be.revertedWithCustomError(contract, "RoomNotAdjacent");

      // Survey room 2
      await expect(contract.connect(alice).survey(2)).to.emit(contract, "RoomSurveyed").withArgs(1n, alice.address, 2);
      const clue = await contract.getSurveyClue(1n, alice.address, 2);
      expect(clue.exists).to.equal(true);
      const danger = await fhevm.userDecryptEuint(FhevmType.euint8, clue.dangerHandle, contractAddress, alice);
      const vaultNear = await fhevm.userDecryptEbool(clue.vaultNearHandle, contractAddress, alice);
      expect(danger).to.be.oneOf([0n, 1n, 2n]);
      expect(typeof vaultNear).to.equal("boolean");

      // Bob cannot decrypt Alice's survey clue
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, clue.dangerHandle, contractAddress, bob)).to.be.rejected;
    });

    it("tracks room outcomes privately, prevents double-claim by second player, and verifies exit proof", async function () {
      await contract.connect(alice).startExpedition();
      await contract.connect(bob).startExpedition();

      // Alice enters room 0, then 5, then 10
      await contract.connect(alice).enterRoom(0);
      await contract.connect(alice).enterRoom(5);
      await contract.connect(alice).enterRoom(10);

      // Bob cannot decrypt room 0 without entering or redeeming a fragment
      const r0Handle = await contract.getRoomTypeHandle(1n, 0);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, r0Handle, contractAddress, bob)).to.be.rejected;

      // Check Alice's decrypted room types match her health/pack progression
      const r0 = await decryptRoomType(0, alice);
      const r5 = await decryptRoomType(5, alice);
      const r10 = await decryptRoomType(10, alice);

      let expectedHealth = 3n;
      let expectedPack = 0n;
      for (const rt of [r0, r5, r10]) {
        if (rt === TYPE_TRAP && expectedHealth > 0n) expectedHealth -= 1n;
        if (rt === TYPE_SUPPLIES && expectedHealth > 0n) expectedPack += 1n;
        if (rt === TYPE_RARE && expectedHealth > 0n) expectedPack += 3n;
        if (rt === TYPE_VAULT && expectedHealth > 0n) expectedPack += 20n;
      }

      const aliceState = await decryptExpedition(1n, alice);
      expect(aliceState.health).to.equal(expectedHealth);
      expect(aliceState.pack).to.equal(expectedPack);

      // Bob enters the same rooms after Alice; loot is already consumed so his pack must stay 0
      await contract.connect(bob).enterRoom(0);
      await contract.connect(bob).enterRoom(5);
      await contract.connect(bob).enterRoom(10);
      const bobState = await decryptExpedition(1n, bob);
      expect(bobState.pack).to.equal(0n);

      // Verify getPlayerEpochMap returns footprints & access flags accurately
      const aliceMap = await contract.getPlayerEpochMap(1n, alice.address);
      expect(aliceMap.entered[0]).to.equal(true);
      expect(aliceMap.access[0]).to.equal(true);
      expect(aliceMap.visitorCounts[0]).to.equal(2n);

      // Tampering with cleartexts during finalizeExit must revert
      await contract.connect(alice).requestExit();
      const pending = await contract.pendingExits(1n, alice.address);
      const results = await fhevm.publicDecrypt([pending.haulHandle, pending.tookVaultHandle]);

      const fakeCleartexts = ethers.AbiCoder.defaultAbiCoder().encode(["uint8", "bool"], [99, true]);
      await expect(contract.connect(alice).finalizeExit(fakeCleartexts, results.decryptionProof)).to.be.reverted;

      // Valid proof finalizes and mints exact haul
      await expect(contract.connect(alice).finalizeExit(results.abiEncodedClearValues, results.decryptionProof))
        .to.emit(contract, "ExitFinalized")
        .withArgs(1n, alice.address, expectedPack, results.clearValues[pending.tookVaultHandle as `0x${string}`]);

      expect(await contract.balanceOf(alice.address, RELIC_ID)).to.equal(expectedPack);
    });

    it("allows finalizing exit after epoch rolls over via finalizeExitForEpoch", async function () {
      await contract.connect(alice).startExpedition();
      await contract.connect(alice).enterRoom(1);
      await contract.connect(alice).requestExit();

      // Owner rolls epoch to 2 before Alice finalizes epoch 1 exit
      await contract.connect(owner).startEpoch();
      expect(await contract.currentEpoch()).to.equal(2n);

      const { haul } = await finalizePendingExit(alice, 1n);
      expect(await contract.balanceOf(alice.address, RELIC_ID)).to.equal(haul);
    });
  });

  describe("Map Fragments & Marketplace", function () {
    beforeEach(async function () {
      await contract.startEpoch();
      await contract.connect(alice).claimFaucet();
      await contract.connect(bob).claimFaucet();
    });

    it("mints fragments, lists, buys with 5% Energy burn, redeems for FHE access, and cancels", async function () {
      await contract.connect(alice).startExpedition();

      // Cannot mint before entering
      await expect(contract.connect(alice).mintFragments(0)).to.be.revertedWithCustomError(contract, "RoomNotEntered");

      await contract.connect(alice).enterRoom(0);
      const aliceRoom0 = await decryptRoomType(0, alice);

      const tokenId = await contract.fragmentId(1n, 0);
      await expect(contract.connect(alice).mintFragments(0))
        .to.emit(contract, "FragmentsMinted")
        .withArgs(1n, alice.address, 0, tokenId, 2n);

      // Cannot mint twice for same room
      await expect(contract.connect(alice).mintFragments(0)).to.be.revertedWithCustomError(
        contract,
        "FragmentsAlreadyMinted",
      );

      // List 2 fragments at 10 Energy each
      const aliceEnergyBefore = await contract.balanceOf(alice.address, ENERGY_ID);
      const bobEnergyBefore = await contract.balanceOf(bob.address, ENERGY_ID);

      await expect(contract.connect(alice).list(tokenId, 2n, 10n))
        .to.emit(contract, "FragmentListed")
        .withArgs(1n, alice.address, tokenId, 2n, 10n);

      const active = await contract.getActiveListings();
      expect(active.length).to.equal(1);
      expect(active[0].amount).to.equal(2n);

      // Bob buys 1 fragment for 10 Energy (5% fee = 0 -> wait: 10 * 500 / 10000 = 0; let's test 20 Energy or check fee!)
      // Wait: 10 * 500 / 10000 = 0.5 -> 0. Let's cancel and list at 20 Energy to test non-zero 5% fee too!
      await expect(contract.connect(alice).cancel(1n))
        .to.emit(contract, "ListingCancelled")
        .withArgs(1n, alice.address, tokenId, 2n);

      await contract.connect(alice).list(tokenId, 2n, 20n);
      // Bob has 20 Energy; buys 1 for 20 Energy -> fee = 1 Energy burned, 19 Energy to Alice
      await expect(contract.connect(bob).buy(2n, 1n))
        .to.emit(contract, "FragmentPurchased")
        .withArgs(2n, bob.address, alice.address, tokenId, 1n, 20n, 1n);

      expect(await contract.balanceOf(bob.address, ENERGY_ID)).to.equal(bobEnergyBefore - 20n);
      expect(await contract.balanceOf(alice.address, ENERGY_ID)).to.equal(aliceEnergyBefore + 19n);
      expect(await contract.balanceOf(bob.address, tokenId)).to.equal(1n);

      // Before redeeming, Bob cannot decrypt room 0
      const handle = await contract.getRoomTypeHandle(1n, 0);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, handle, contractAddress, bob)).to.be.rejected;

      // Bob redeems 1 fragment -> burns it and gains FHE read access
      await expect(contract.connect(bob).redeemFragment(0))
        .to.emit(contract, "FragmentRedeemed")
        .withArgs(1n, bob.address, 0, tokenId);

      expect(await contract.balanceOf(bob.address, tokenId)).to.equal(0n);
      expect(await contract.hasRoomAccess(1n, bob.address, 0)).to.equal(true);
      const bobRoom0 = await decryptRoomType(0, bob);
      expect(bobRoom0).to.equal(aliceRoom0);

      // Alice still retains her own read access
      expect(await decryptRoomType(0, alice)).to.equal(aliceRoom0);
    });
  });

  describe("Vault Win & Relic Conversions", function () {
    it("explores deep rooms until vault is found or verifies conversions when relics are earned", async function () {
      await contract.startEpoch();
      // Give Alice plenty of Energy by advancing time between faucet claims
      for (let i = 0; i < 6; i++) {
        await contract.connect(alice).claimFaucet();
        await time.increase(10 * 60 + 1);
      }
      await contract.connect(alice).startExpedition();

      // Walk through row 0..4 (rooms 0 -> 5 -> 6 -> 7 -> 8 -> 9 -> 10 -> 15 -> 16 -> 17 -> 18 -> 19)
      const path = [0, 5, 6, 7, 8, 9, 14, 13, 12, 11, 16, 17, 18, 19, 24, 23, 22, 21, 20];
      for (const room of path) {
        const st = await decryptExpedition(1n, alice);
        if (st.health === 0n) break;
        await contract.connect(alice).enterRoom(room);
      }

      const { haul, tookVault } = await exitAndFinalize(alice, 1n);
      if (tookVault) {
        expect(await contract.epochEnded()).to.equal(true);
        expect(await contract.epochWinner(1n)).to.equal(alice.address);
      }

      if (haul >= 3n) {
        await expect(contract.connect(alice).craftPermit(1n))
          .to.emit(contract, "PermitCrafted")
          .withArgs(alice.address, 1n, 2n);
        expect(await contract.balanceOf(alice.address, PERMIT_ID)).to.equal(1n);

        await expect(contract.connect(alice).burnRelics(1n))
          .to.emit(contract, "RelicsBurnedForEnergy")
          .withArgs(alice.address, 1n, 5n);

        const [players, scores] = await contract.getLeaderboard();
        expect(players).to.include(alice.address);
        const idx = players.indexOf(alice.address);
        expect(scores[idx]).to.equal(haul);
      }
    });
  });
});
