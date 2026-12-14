<div align="center">
  <img src="./CartographersDeep.jpeg" alt="Cartographers' Deep Logo" width="240" />

  <h1>Cartographers' Deep</h1>
  <p>
    <strong>A shared encrypted 5×5 dungeon on Zama FHEVM where nobody knows the map—explore privately, trade knowledge as ERC-6909 Map Fragments, and exit with KMS-verified Relics.</strong>
  </p>

  <p>
    <a href="https://sepolia.etherscan.io/address/0x75E8EAb96243a207c33641c3939681ABC56B3358">
      <img src="https://img.shields.io/badge/Sepolia-0x75E8...3358-0ea5e9?style=for-the-badge&logo=ethereum&logoColor=white" alt="Sepolia Contract" />
    </a>
    <img src="https://img.shields.io/badge/FHEVM-Zama%20FHE-f59e0b?style=for-the-badge" alt="Zama FHEVM" />
    <img src="https://img.shields.io/badge/Standard-ERC--6909-10b981?style=for-the-badge" alt="ERC-6909" />
    <img src="https://img.shields.io/badge/Tests-8%2F8%20Passing-22c55e?style=for-the-badge" alt="Tests Passing" />
  </p>
</div>

---

## Why This Needs FHE (And Why Commit-Reveal Fails)

In traditional blockchains, dungeon maps are readable straight from contract storage. **Commit-reveal cannot build a
shared world that nobody knows**: if a creator commits a map, the creator knows every trap and vault; if players commit
locally, there is no shared dungeon to race through and trade.

**Cartographers' Deep** flips that model using **Fully Homomorphic Encryption (FHEVM)**:

- **Zero Omniscient Party:** All 25 room rolls and the Sunken Vault index are generated on-chain via
  `FHE.randEuint8(16)` in one owner transaction—**not even the contract owner has FHE read access** to the map.
- **Information Market over Ciphertexts:** Entering a room grants `FHE.allow(roomType, player)`. Players can mint
  **ERC-6909 Map Fragments** for rooms they survived, sell them for Energy, and buyers burn a fragment
  (`redeemFragment`) to unlock FHE read access to that room's encrypted handle—buying certainty without stepping on a
  trap.
- **Public Footprints, Private Outcomes:** Which room you entered is public (`RoomEntered`), creating bluffing, race
  pressure, and market pricing signals. Whether you hit a trap, looted a Rare Reliquary, or died stays encrypted until
  you exit.

---

## Core Gameplay & Market Loop

```mermaid
flowchart LR
    A["Claim Energy Faucet + Free Permit"] --> B["startExpedition (HP=3, Pack=0)"]
    B --> C{"Explore 5x5 Grid"}
    C -->|"survey(room) · 1 E"| D["Noisy Danger (25% error) + Exact Vault Adjacent"]
    C -->|"enterRoom(room) · 1 E"| E["Public Footprint + FHE.allow(roomType) + FHE.select Loot/Trap"]
    E -->|"mintFragments(room) · 1 E"| F["2 ERC-6909 Map Fragments"]
    F -->|"list / buy (5% Energy burn)"| G["Map Fragment Market"]
    G -->|"redeemFragment(room)"| H["Burns 1 Frag -> FHE.allow(roomType, buyer)"]
    E --> I["requestExit (1..5 E by depth)"]
    I --> J["Zama Relayer: decryptPublicValues"]
    J --> K["finalizeExitForEpoch: FHE.checkSignatures -> Mint Relics"]
```

---

## Five Confidentiality Rules (Judge Security Checklist)

1. **Loot never mints per room.** Because ERC-6909 mints are public, loot goes into an encrypted `pack` (`euint8`). Only
   the final haul total is revealed and minted on exit. Dying (`health == 0`) zeroes the haul.
2. **Secret-branch-free execution.** No `require`, `revert`, or `event` ever depends on an encrypted boolean. Trap
   damage, loot consumption (`_lootLeft`), and vault claims are computed uniformly via `FHE.select`.
3. **Two-step KMS-verified exit.** `requestExit()` marks `haul` and `tookVault` publicly decryptable
   (`FHE.makePubliclyDecryptable`) and locks the expedition. `finalizeExit()` / `finalizeExitForEpoch()` verifies KMS
   signatures against the stored handles via `FHE.checkSignatures`—never trusting caller-supplied numbers.
4. **Information and loot are separate.** Redeeming a Map Fragment grants `FHE.allow` to read the cached `roomType`
   handle, while original discoverers retain their access. Loot is consumed once per room per epoch (`_lootLeft` flips
   to `false` on the first live claim).
5. **Single-contract ACL & zero reentrancy surface.** [`CartographersDeep`](./contracts/CartographersDeep.sol) inherits
   [`DeepTokens`](./contracts/DeepTokens.sol), [`DeepDungeon`](./contracts/DeepDungeon.sol), and
   [`DeepMarket`](./contracts/DeepMarket.sol) in one contract address. Every encrypted handle stays under one ACL owner,
   and ERC-6909 has no mandatory receiver callbacks, making marketplace escrow internal transfers with no approval
   surface.

### Honest MVP Caveat

All encrypted state in this MVP is generated on-chain by the contract (`FHE.randEuint8(16)`, `FHE.randEbool()`,
`FHE.asEuint8(...)`). **There are no encrypted player inputs**—the frontend uses Zama's EIP-712 permit flow
(`useGrantPermit` + `useDecryptValues`) for private state and `useDecryptPublicValues` + `FHE.checkSignatures` for
verified expedition exits. Permits are never requested on page load; users sign only when explicitly clicking **Decrypt
My State**.

---

## Encrypted State & Access Control Matrix

| State                 | Type                        | Readable By                     | Notes                                                                          |
| --------------------- | --------------------------- | ------------------------------- | ------------------------------------------------------------------------------ |
| Room rolls (`25`)     | `euint8` (`0..15`)          | **Contract only**               | Rolled at epoch start; owner receives zero ACL access                          |
| Vault index           | `euint8` (`0..15`)          | **Contract only**               | Uniformly maps to deep rooms `8..23` (`+20 Relics`)                            |
| Room types (`25`)     | `euint8` (`0..4`)           | Contract + entrants / redeemers | Lazily derived from roll and cached; `FHE.allow` granted per player            |
| Loot remaining (`25`) | `ebool`                     | **Contract only**               | Flips to `false` on first live claim via `FHE.select`                          |
| Expedition state      | `euint8`, `euint8`, `ebool` | Contract + that explorer        | `health` (starts `3`), `pack` (`0`), `tookVault` (`false`)                     |
| Survey clue           | `euint8`, `ebool`           | Contract + surveyor             | Noisy danger (`0` Safe, `1` Uneasy, `2` Deadly; 25% error) + exact `vaultNear` |

### Room Distribution (`FHE.randEuint8(16)`)

| Room Type            | Roll Range           | Probability          | Effect                                                             |
| -------------------- | -------------------- | -------------------- | ------------------------------------------------------------------ |
| **Trap**             | `0..3`               | `25.00%`             | `-1 Health` per entry; at `0 Health` your haul becomes `0` on exit |
| **Rare Reliquary**   | `4..5`               | `12.50%`             | `+3 Relics` into encrypted pack (first live claimer per epoch)     |
| **Supply Cache**     | `6..10`              | `31.25%`             | `+1 Relic` into encrypted pack (first live claimer per epoch)      |
| **Empty Cavern**     | `11..15`             | `31.25%`             | Safe stone, no loot                                                |
| **The Sunken Vault** | `vaultIdx` (`8..23`) | `1 of 16 deep rooms` | `+20 Relics` (first claimer) + ends epoch when hauled out alive    |

---

## ERC-6909 Token Economy

| Token ID                  | Asset                 | Source                                                            | Sink                                                                                                 |
| ------------------------- | --------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `1`                       | **Energy**            | Faucet (`20` / `10 min`), or `burnRelics` (`1 Relic -> 5 Energy`) | `survey` (`1`), `enterRoom` (`1`), `mintFragments` (`1`), `requestExit` (`row + 1`), `5%` market fee |
| `2`                       | **Relic**             | KMS-verified `finalizeExit` / `finalizeExitForEpoch`              | `craftPermit` (`2 Relics -> 1 Permit`), `burnRelics`, cumulative Leaderboard score                   |
| `3`                       | **Expedition Permit** | `1` free per address per epoch, or `craftPermit`                  | `startExpedition` (`1`)                                                                              |
| `1000 + epoch*100 + room` | **Map Fragment**      | `mintFragments(room)` (`2` once per discoverer per room)          | `redeemFragment(room)` for FHE room-type read access; expires on epoch rollover                      |

---

## Live Sepolia Deployment

| Item                               | Value                                                                                                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Network**                        | Ethereum Sepolia (`chainId: 11155111`)                                                                                                                                                        |
| **Contract (`CartographersDeep`)** | [`0x75E8EAb96243a207c33641c3939681ABC56B3358`](https://sepolia.etherscan.io/address/0x75E8EAb96243a207c33641c3939681ABC56B3358)                                                               |
| **Deployment Tx**                  | [`0x73114d981f6cbde9571526b358a9cc7b0850bd45d021baf87b9666350b81cfb4`](https://sepolia.etherscan.io/tx/0x73114d981f6cbde9571526b358a9cc7b0850bd45d021baf87b9666350b81cfb4) (`29,918,767` gas) |
| **Epoch 1 Init Tx**                | [`0x7ab71522c57b2817d079956d0c43648f0059c0c4ffdd41e099fff0dbd0f21995`](https://sepolia.etherscan.io/tx/0x7ab71522c57b2817d079956d0c43648f0059c0c4ffdd41e099fff0dbd0f21995) (`9,584,376` gas)  |

---

## Try the Two-Wallet Demo Flow (Sepolia)

1. **Inspect ciphertext-only storage:** Open the Sepolia contract—every room roll, vault index, health, and pack is
   stored as opaque `bytes32` FHE handles.
2. **Alice descends:** Alice claims `+20 Energy`, starts her expedition (auto-claiming her free Permit), surveys an
   adjacent room, and enters Row 0.
3. **Private decryption:** Alice clicks **Decrypt My State** and signs a Zama EIP-712 permit to see her private
   Health/Pack and the revealed room icon—Bob's screen shows only Alice's public footprint and grey fog.
4. **Trade knowledge:** Alice mints **2 ERC-6909 Map Fragments** (`mintFragments`) and lists one on the **Map Market**
   for Energy.
5. **Bob buys & redeems:** Bob buys the fragment (95% Energy to Alice, 5% burned), clicks **Redeem**, and unlocks FHE
   read access to that room on _his_ map—while Alice retains hers.
6. **Verified exit:** Bob clicks **Exit & Claim Haul**, triggering `requestExit` → Zama public decryption →
   `finalizeExitForEpoch` (`FHE.checkSignatures`) to mint his exact Relic haul onto the leaderboard.

---

## Architecture & Repository Layout

```text
CartographersDeep/
├── CartographersDeep.jpeg           # Project logo & UI emblem
├── contracts/
│   ├── DeepTokens.sol               # OpenZeppelin ERC6909TokenSupply, ID ranges, faucet, Relic conversions
│   ├── DeepDungeon.sol              # Encrypted 5x5 dungeon, noisy surveys, branch-free outcomes, KMS exit
│   ├── DeepMarket.sol               # Fixed-price Energy orderbook with internal escrow & 5% burn
│   └── CartographersDeep.sol        # Single-contract entrypoint (ZamaEthereumConfig + Ownable)
├── deploy/deploy.ts                 # Hardhat deploy script (deploys + calls startEpoch())
├── test/CartographersDeep.ts        # 8-test FHEVM mock suite (economy, ACL isolation, KMS proof verification)
└── frontend/                        # Vite + React + TypeScript + Tailwind + wagmi + RainbowKit + @zama-fhe/react-sdk
    ├── public/CartographersDeep.jpeg
    └── src/
        ├── abi/CartographersDeep.ts
        ├── config/wagmi.ts          # Sepolia + RainbowKit + Zama web() relayer config
        ├── hooks/useDungeonData.ts  # Multicall state, 5x5 map, fragment balances, listings, event feed
        └── components/              # HeaderBar, DungeonGrid, ExpeditionPanel, RoomInspector, MarketPanel, LeaderboardAndFeed
```

---

## Quick Start

### 1. Contracts & FHEVM Mock Tests

```bash
npm install
npm run compile
npm test
```

Latest mock test run (`CI=true npx hardhat test`): **8 passing** (covering owner epoch isolation, faucet cooldowns, free
permits, private health/pack/survey decryption, loot single-claim exclusivity, tampered cleartext rejection on
`finalizeExit`, post-rollover `finalizeExitForEpoch`, and ERC-6909 fragment trading & redemption).

### 2. Deploy to Sepolia (Optional — Live Instance Already Deployed)

```bash
npm run deploy:sepolia
```

### 3. Run the Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`, connect a Sepolia wallet, and start your descent.
