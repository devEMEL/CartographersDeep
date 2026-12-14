import {
  useDecryptPublicValues,
  useDecryptValues,
  useGrantPermit,
  useHasPermit,
} from "@zama-fhe/react-sdk";
import type { ClearValue } from "@zama-fhe/sdk";
import type { DecryptInput } from "@zama-fhe/sdk/query";
import { Compass, Map, ShoppingBag, Trophy, AlertTriangle, CheckCircle2, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { sepolia } from "wagmi/chains";
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { CARTOGRAPHERS_DEEP_ABI, CARTOGRAPHERS_DEEP_ADDRESS } from "./abi/CartographersDeep";
import { ConfidentialityModal } from "./components/ConfidentialityModal";
import { type DecryptedClue, DungeonGrid } from "./components/DungeonGrid";
import { ExpeditionPanel } from "./components/ExpeditionPanel";
import { HeaderBar } from "./components/HeaderBar";
import { LeaderboardAndFeed } from "./components/LeaderboardAndFeed";
import { MarketPanel } from "./components/MarketPanel";
import { RoomInspector } from "./components/RoomInspector";
import { useDungeonData } from "./hooks/useDungeonData";
import { GRID_SIZE } from "./lib/dungeon";

const ZERO_HANDLE = "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

type TabId = "dungeon" | "market" | "leaderboard";

interface ToastState {
  kind: "success" | "error" | "info";
  text: string;
}

function isNonZeroHandle(h?: `0x${string}`): h is `0x${string}` {
  return Boolean(h && h !== ZERO_HANDLE);
}

function toClearNumber(v: ClearValue | undefined): number | undefined {
  if (v === undefined) return undefined;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  return Number(v);
}

function toClearBoolean(v: ClearValue | undefined): boolean | undefined {
  if (v === undefined) return undefined;
  if (typeof v === "boolean") return v;
  if (typeof v === "bigint") return v !== 0n;
  if (typeof v === "number") return v !== 0;
  return v === "true" || v === "1";
}

export function App() {
  const { address, isConnected, chainId } = useAccount();
  const publicClient = usePublicClient();
  const { switchChain } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();

  const [tab, setTab] = useState<TabId>("dungeon");
  const [selectedRoom, setSelectedRoom] = useState<number>(0);
  const [decryptUnlocked, setDecryptUnlocked] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [isTxBusy, setIsTxBusy] = useState(false);
  const [exitStep, setExitStep] = useState<"idle" | "requesting" | "decrypting" | "finalizing">("idle");
  const [toast, setToast] = useState<ToastState | null>(null);

  const data = useDungeonData(address, selectedRoom);
  const { data: hasPermit = false } = useHasPermit({
    contractAddresses: [CARTOGRAPHERS_DEEP_ADDRESS],
  });
  const { mutateAsync: grantPermit, isPending: isGrantingPermit } = useGrantPermit();
  const { mutateAsync: decryptPublicValues } = useDecryptPublicValues();

  // Build deduplicated list of encrypted handles this player is allowed to decrypt
  const decryptInputs: DecryptInput[] = useMemo(() => {
    const handles = new Set<`0x${string}`>();
    if (data.expedition.active || data.expedition.pendingExit) {
      if (isNonZeroHandle(data.expedition.healthHandle)) handles.add(data.expedition.healthHandle);
      if (isNonZeroHandle(data.expedition.packHandle)) handles.add(data.expedition.packHandle);
      if (isNonZeroHandle(data.expedition.tookVaultHandle)) handles.add(data.expedition.tookVaultHandle);
    }

    for (let r = 0; r < GRID_SIZE; r++) {
      if (data.epochMap.access[r] && isNonZeroHandle(data.epochMap.roomHandles[r])) {
        handles.add(data.epochMap.roomHandles[r]);
      }
      const clue = data.surveyHandles[r];
      if (clue) {
        if (isNonZeroHandle(clue.dangerHandle)) handles.add(clue.dangerHandle);
        if (isNonZeroHandle(clue.vaultNearHandle)) handles.add(clue.vaultNearHandle);
      }
    }

    return Array.from(handles).map((encryptedValue) => ({
      encryptedValue,
      contractAddress: CARTOGRAPHERS_DEEP_ADDRESS,
    }));
  }, [data.expedition, data.epochMap.access, data.epochMap.roomHandles, data.surveyHandles]);

  const decryptQuery = useDecryptValues(decryptInputs, {
    enabled: Boolean(isConnected && hasPermit && decryptUnlocked && decryptInputs.length > 0),
  });

  const clearMap = decryptQuery.data ?? {};

  const decryptedHealth = isNonZeroHandle(data.expedition.healthHandle)
    ? toClearNumber(clearMap[data.expedition.healthHandle])
    : undefined;
  const decryptedPack = isNonZeroHandle(data.expedition.packHandle)
    ? toClearNumber(clearMap[data.expedition.packHandle])
    : undefined;
  const decryptedTookVault = isNonZeroHandle(data.expedition.tookVaultHandle)
    ? toClearBoolean(clearMap[data.expedition.tookVaultHandle])
    : undefined;

  const decryptedRooms: Record<number, number> = useMemo(() => {
    const out: Record<number, number> = {};
    for (let r = 0; r < GRID_SIZE; r++) {
      const h = data.epochMap.roomHandles[r];
      if (data.epochMap.access[r] && isNonZeroHandle(h)) {
        const val = toClearNumber(clearMap[h]);
        if (val !== undefined) out[r] = val;
      }
    }
    return out;
  }, [clearMap, data.epochMap.access, data.epochMap.roomHandles]);

  const decryptedClues: Record<number, DecryptedClue> = useMemo(() => {
    const out: Record<number, DecryptedClue> = {};
    for (let r = 0; r < GRID_SIZE; r++) {
      const h = data.surveyHandles[r];
      if (h) {
        const danger = toClearNumber(clearMap[h.dangerHandle]);
        const vaultNear = toClearBoolean(clearMap[h.vaultNearHandle]);
        if (danger !== undefined && vaultNear !== undefined) {
          out[r] = { danger, vaultNear };
        }
      }
    }
    return out;
  }, [clearMap, data.surveyHandles]);

  const notify = useCallback((kind: ToastState["kind"], text: string) => {
    setToast({ kind, text });
  }, []);

  const runWrite = useCallback(
    async (
      label: string,
      params: {
        functionName:
          | "claimFaucet"
          | "claimFreePermit"
          | "startEpoch"
          | "startExpedition"
          | "survey"
          | "enterRoom"
          | "mintFragments"
          | "redeemFragment"
          | "craftPermit"
          | "burnRelics"
          | "list"
          | "buy"
          | "cancel";
        args?: readonly unknown[];
      },
    ) => {
      if (!publicClient) return;
      setIsTxBusy(true);
      try {
        notify("info", `Confirm "${label}" in your wallet...`);
        const hash = await writeContractAsync({
          address: CARTOGRAPHERS_DEEP_ADDRESS,
          abi: CARTOGRAPHERS_DEEP_ABI,
          functionName: params.functionName,
          args: params.args as never,
        });
        notify("info", `${label} submitted — waiting for Sepolia confirmation...`);
        await publicClient.waitForTransactionReceipt({ hash });
        await data.refreshAll();
        if (decryptUnlocked) {
          void decryptQuery.refetch();
        }
        notify("success", `${label} confirmed!`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        notify("error", msg.split("\n")[0] || `${label} failed`);
      } finally {
        setIsTxBusy(false);
      }
    },
    [publicClient, writeContractAsync, data, decryptUnlocked, decryptQuery, notify],
  );

  const handleDecryptMyState = useCallback(async () => {
    if (!isConnected) {
      notify("error", "Connect your wallet first.");
      return;
    }
    try {
      if (!hasPermit) {
        notify("info", "Sign the Zama EIP-712 permit in your wallet to decrypt your private state...");
        await grantPermit([CARTOGRAPHERS_DEEP_ADDRESS]);
      }
      setDecryptUnlocked(true);
      await decryptQuery.refetch();
      notify("success", "Private FHE state decrypted locally.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notify("error", msg.split("\n")[0] || "Permit signing failed");
    }
  }, [isConnected, hasPermit, grantPermit, decryptQuery, notify]);

  const completePendingExit = useCallback(
    async (targetEpoch: bigint) => {
      if (!publicClient || !address) return;
      try {
        setExitStep("decrypting");
        notify("info", "Fetching KMS public decryption & signature proof from Zama Relayer...");

        const pending = (await publicClient.readContract({
          address: CARTOGRAPHERS_DEEP_ADDRESS,
          abi: CARTOGRAPHERS_DEEP_ABI,
          functionName: "pendingExits",
          args: [targetEpoch, address],
        })) as readonly [`0x${string}`, `0x${string}`, boolean];

        if (!pending[2]) {
          throw new Error("No pending exit found on-chain.");
        }

        const publicRes = await decryptPublicValues([pending[0], pending[1]]);

        setExitStep("finalizing");
        notify("info", "Confirm KMS-verified finalizeExit in your wallet...");
        const finalizeHash = await writeContractAsync({
          address: CARTOGRAPHERS_DEEP_ADDRESS,
          abi: CARTOGRAPHERS_DEEP_ABI,
          functionName: "finalizeExitForEpoch",
          args: [targetEpoch, publicRes.abiEncodedClearValues, publicRes.decryptionProof],
        });
        await publicClient.waitForTransactionReceipt({ hash: finalizeHash });
        await data.refreshAll();

        const haul = toClearNumber(publicRes.clearValues[pending[0]]) ?? 0;
        const tookVault = toClearBoolean(publicRes.clearValues[pending[1]]) ?? false;
        notify(
          "success",
          tookVault
            ? `Expedition finalized! You hauled ${haul} Relics and CLAIMED THE SUNKEN VAULT!`
            : `Expedition finalized! Verified haul: ${haul} Relics minted.`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        notify("error", msg.split("\n")[0] || "Exit finalization failed");
      } finally {
        setExitStep("idle");
      }
    },
    [publicClient, address, decryptPublicValues, writeContractAsync, data, notify],
  );

  const handleRunFullExit = useCallback(async () => {
    if (!publicClient || !address) return;
    setIsTxBusy(true);
    try {
      setExitStep("requesting");
      notify("info", "Step 1/3: Confirm requestExit in your wallet...");
      const reqHash = await writeContractAsync({
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "requestExit",
      });
      await publicClient.waitForTransactionReceipt({ hash: reqHash });
      await data.refreshAll();
      await completePendingExit(data.epoch);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notify("error", msg.split("\n")[0] || "Exit request failed");
      setExitStep("idle");
    } finally {
      setIsTxBusy(false);
    }
  }, [publicClient, address, writeContractAsync, data, completePendingExit, notify]);

  const handleFinalizePendingExit = useCallback(async () => {
    setIsTxBusy(true);
    try {
      await completePendingExit(data.epoch);
    } finally {
      setIsTxBusy(false);
    }
  }, [completePendingExit, data.epoch]);

  const isOwner = Boolean(
    address && data.owner && address.toLowerCase() === data.owner.toLowerCase(),
  );
  const wrongNetwork = isConnected && chainId !== sepolia.id;

  return (
    <div className="min-h-screen flex flex-col">
      <HeaderBar
        epoch={data.epoch}
        epochEnded={data.epochEnded}
        epochWinner={data.epochWinner}
        energy={data.energy}
        relics={data.relics}
        permits={data.permits}
        lastFaucetClaim={data.lastFaucetClaim}
        faucetCooldownSeconds={data.faucetCooldown}
        freePermitClaimed={data.freePermitClaimed}
        isOwner={isOwner}
        isConnected={isConnected}
        isBusy={isTxBusy}
        onClaimFaucet={() => void runWrite("Claim Faucet", { functionName: "claimFaucet" })}
        onClaimFreePermit={() => void runWrite("Claim Free Permit", { functionName: "claimFreePermit" })}
        onStartEpoch={() => void runWrite("Start New Epoch", { functionName: "startEpoch" })}
        onOpenInfo={() => setInfoOpen(true)}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {/* Wrong Network Banner */}
        {wrongNetwork && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/50 bg-amber-950/50 px-4 py-3 text-sm text-amber-200">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              Cartographers&apos; Deep is deployed on Ethereum Sepolia. Switch networks to explore.
            </span>
            <button
              type="button"
              onClick={() => switchChain({ chainId: sepolia.id })}
              className="rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
            >
              Switch to Sepolia
            </button>
          </div>
        )}

        {/* Status Toast */}
        {toast && (
          <div
            className={`mb-5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs sm:text-sm ${
              toast.kind === "error"
                ? "border-rose-500/50 bg-rose-950/60 text-rose-200"
                : toast.kind === "success"
                  ? "border-emerald-500/50 bg-emerald-950/60 text-emerald-200"
                  : "border-cyan-500/45 bg-cyan-950/60 text-cyan-100"
            }`}
          >
            <span className="flex items-center gap-2">
              {toast.kind === "error" ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-cyan-300" />
              )}
              {toast.text}
            </span>
            <button type="button" onClick={() => setToast(null)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Hero Welcome Banner when disconnected */}
        {!isConnected && (
          <div className="deep-panel-gold mb-6 flex flex-col items-center gap-5 rounded-2xl p-6 text-center sm:flex-row sm:text-left">
            <img
              src="/CartographersDeep.jpeg"
              alt="Cartographers' Deep"
              className="h-24 w-24 shrink-0 rounded-2xl border border-amber-400/60 object-cover shadow-[0_0_28px_rgba(245,158,11,0.28)]"
            />
            <div className="flex-1">
              <h2 className="font-display text-xl font-bold text-[#F7F2E7] sm:text-2xl">
                Descend into the Shared Encrypted Abyss
              </h2>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                Every room in this 5x5 dungeon is encrypted with Zama FHE. Survey adjacent caverns with noisy readings,
                step through the fog to claim hidden Relics, mint ERC-6909 Map Fragments to trade knowledge, and exit
                with a KMS-verified haul. Connect your Sepolia wallet in the top right to begin.
              </p>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-cyan-500/20 bg-[#05101d] p-1">
            <button
              type="button"
              onClick={() => setTab("dungeon")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                tab === "dungeon"
                  ? "bg-cyan-500/20 text-cyan-200 border border-cyan-400/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Map className="h-3.5 w-3.5" />
              Dungeon Map
            </button>
            <button
              type="button"
              onClick={() => setTab("market")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                tab === "market"
                  ? "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Map Market ({data.listings.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("leaderboard")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                tab === "leaderboard"
                  ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              Leaderboard &amp; Feed
            </button>
          </div>

          <a
            href={`https://sepolia.etherscan.io/address/${CARTOGRAPHERS_DEEP_ADDRESS}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#061120] px-3 py-1.5 font-mono-code text-[11px] text-slate-400 hover:border-cyan-500/40 hover:text-cyan-300"
          >
            <Compass className="h-3.5 w-3.5 text-amber-400" />
            Contract: {CARTOGRAPHERS_DEEP_ADDRESS.slice(0, 8)}...{CARTOGRAPHERS_DEEP_ADDRESS.slice(-6)}
          </a>
        </div>

        {/* Tab Views */}
        {tab === "dungeon" && (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <DungeonGrid
                selectedRoom={selectedRoom}
                onSelectRoom={setSelectedRoom}
                playerPosition={data.expedition.position}
                expeditionActive={data.expedition.active}
                entered={data.epochMap.entered}
                access={data.epochMap.access}
                surveyed={data.epochMap.surveyed}
                minted={data.epochMap.minted}
                visitorCounts={data.epochMap.visitorCounts}
                decryptedRooms={decryptedRooms}
                decryptedClues={decryptedClues}
                fragmentBalances={data.fragmentBalances}
              />
            </div>

            <div className="space-y-5 lg:col-span-5">
              <ExpeditionPanel
                epoch={data.epoch}
                epochEnded={data.epochEnded}
                active={data.expedition.active}
                pendingExit={data.expedition.pendingExit}
                position={data.expedition.position}
                healthHandle={data.expedition.healthHandle}
                packHandle={data.expedition.packHandle}
                tookVaultHandle={data.expedition.tookVaultHandle}
                pendingHaulHandle={data.pendingExitInfo.haulHandle}
                pendingTookVaultHandle={data.pendingExitInfo.tookVaultHandle}
                decryptedHealth={decryptedHealth}
                decryptedPack={decryptedPack}
                decryptedTookVault={decryptedTookVault}
                hasPermit={hasPermit}
                decryptUnlocked={decryptUnlocked}
                isDecrypting={decryptQuery.isFetching}
                isGrantingPermit={isGrantingPermit}
                exitStep={exitStep}
                relics={data.relics}
                permits={data.permits}
                freePermitClaimed={data.freePermitClaimed}
                isBusy={isTxBusy}
                onStartExpedition={() => void runWrite("Start Expedition", { functionName: "startExpedition" })}
                onDecryptMyState={() => void handleDecryptMyState()}
                onRunFullExit={() => void handleRunFullExit()}
                onFinalizePendingExit={() => void handleFinalizePendingExit()}
                onCraftPermit={(count) => void runWrite("Craft Permit", { functionName: "craftPermit", args: [count] })}
                onBurnRelics={(amount) =>
                  void runWrite("Burn Relics for Energy", { functionName: "burnRelics", args: [amount] })
                }
              />

              <RoomInspector
                epoch={data.epoch}
                selectedRoom={selectedRoom}
                playerPosition={data.expedition.position}
                expeditionActive={data.expedition.active}
                pendingExit={data.expedition.pendingExit}
                epochEnded={data.epochEnded}
                entered={data.epochMap.entered[selectedRoom] ?? false}
                hasAccess={data.epochMap.access[selectedRoom] ?? false}
                surveyed={data.epochMap.surveyed[selectedRoom] ?? false}
                minted={data.epochMap.minted[selectedRoom] ?? false}
                roomHandle={data.epochMap.roomHandles[selectedRoom]}
                decryptedRoomType={decryptedRooms[selectedRoom]}
                decryptedClue={decryptedClues[selectedRoom]}
                surveyDangerHandle={data.surveyHandles[selectedRoom]?.dangerHandle}
                visitors={data.selectedRoomVisitors}
                ownedFragments={data.fragmentBalances[selectedRoom] ?? 0n}
                isBusy={isTxBusy}
                onSurvey={(r) => void runWrite(`Survey Room ${r}`, { functionName: "survey", args: [r] })}
                onEnterRoom={(r) => void runWrite(`Enter Room ${r}`, { functionName: "enterRoom", args: [r] })}
                onMintFragments={(r) =>
                  void runWrite(`Mint Fragments (Room ${r})`, { functionName: "mintFragments", args: [r] })
                }
                onRedeemFragment={(r) =>
                  void runWrite(`Redeem Fragment (Room ${r})`, { functionName: "redeemFragment", args: [r] })
                }
                onDecryptAll={() => void handleDecryptMyState()}
              />
            </div>
          </div>
        )}

        {tab === "market" && (
          <MarketPanel
            epoch={data.epoch}
            epochEnded={data.epochEnded}
            userAddress={address}
            listings={data.listings}
            fragmentBalances={data.fragmentBalances}
            energyBalance={data.energy}
            isBusy={isTxBusy}
            onList={(tokenId, amount, pricePerUnit) =>
              void runWrite("List Map Fragment", {
                functionName: "list",
                args: [tokenId, amount, pricePerUnit],
              })
            }
            onBuy={(listingId, amount) =>
              void runWrite("Buy Map Fragment", {
                functionName: "buy",
                args: [listingId, amount],
              })
            }
            onCancel={(listingId) =>
              void runWrite("Cancel Listing", {
                functionName: "cancel",
                args: [listingId],
              })
            }
            onRedeem={(r) =>
              void runWrite(`Redeem Fragment (Room ${r})`, {
                functionName: "redeemFragment",
                args: [r],
              })
            }
          />
        )}

        {tab === "leaderboard" && (
          <LeaderboardAndFeed
            leaderboard={data.leaderboard}
            userAddress={address}
            epochWinner={data.epochWinner}
            feed={data.feed}
          />
        )}
      </main>

      <ConfidentialityModal
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        contractAddress={CARTOGRAPHERS_DEEP_ADDRESS}
      />
    </div>
  );
}

export default App;
