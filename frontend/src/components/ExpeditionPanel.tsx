import {
  ArrowUpRight,
  CheckCircle2,
  Compass,
  Crown,
  Flame,
  Heart,
  KeyRound,
  Lock,
  Package,
  ShieldCheck,
  Sparkles,
  Unlock,
} from "lucide-react";
import { useState } from "react";
import { STARTING_HEALTH, SURFACE, exitEnergyCost, roomLabel, shortHandle } from "../lib/dungeon";

interface ExpeditionPanelProps {
  epoch: bigint;
  epochEnded: boolean;
  active: boolean;
  pendingExit: boolean;
  position: number;
  healthHandle?: string;
  packHandle?: string;
  tookVaultHandle?: string;
  pendingHaulHandle?: string;
  pendingTookVaultHandle?: string;
  decryptedHealth?: number;
  decryptedPack?: number;
  decryptedTookVault?: boolean;
  hasPermit: boolean;
  decryptUnlocked: boolean;
  isDecrypting: boolean;
  isGrantingPermit: boolean;
  exitStep: "idle" | "requesting" | "decrypting" | "finalizing";
  relics: bigint;
  permits: bigint;
  freePermitClaimed: boolean;
  isBusy: boolean;
  onStartExpedition: () => void;
  onDecryptMyState: () => void;
  onRunFullExit: () => void;
  onFinalizePendingExit: () => void;
  onCraftPermit: (count: bigint) => void;
  onBurnRelics: (amount: bigint) => void;
}

export function ExpeditionPanel({
  epoch,
  epochEnded,
  active,
  pendingExit,
  position,
  healthHandle,
  packHandle,
  tookVaultHandle,
  pendingHaulHandle,
  pendingTookVaultHandle,
  decryptedHealth,
  decryptedPack,
  decryptedTookVault,
  hasPermit,
  decryptUnlocked,
  isDecrypting,
  isGrantingPermit,
  exitStep,
  relics,
  permits,
  freePermitClaimed,
  isBusy,
  onStartExpedition,
  onDecryptMyState,
  onRunFullExit,
  onFinalizePendingExit,
  onCraftPermit,
  onBurnRelics,
}: ExpeditionPanelProps) {
  const [relicBurnInput, setRelicBurnInput] = useState("1");

  const exitCost = exitEnergyCost(position);
  const canAutoClaimFreePermit = !freePermitClaimed && permits === 0n;
  const hasAnyExpeditionHandles = active || pendingExit;

  return (
    <div className="space-y-4">
      {/* My Expedition Card */}
      <div className="deep-panel-gold rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#F7F2E7]">My Expedition</h3>
            <p className="text-xs text-slate-400">
              {pendingExit
                ? "Exit requested — awaiting KMS proof finalization"
                : active
                  ? `Active at ${roomLabel(position)}`
                  : "Start a descent to explore the encrypted 5x5 grid"}
            </p>
          </div>

          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              pendingExit
                ? "border-amber-400/50 bg-amber-950/60 text-amber-300"
                : active
                  ? "border-emerald-400/50 bg-emerald-950/60 text-emerald-300"
                  : "border-slate-700 bg-slate-900/70 text-slate-400"
            }`}
          >
            {pendingExit ? "Pending Exit" : active ? "In Dungeon" : "Camp"}
          </span>
        </div>

        {/* Private Health, Pack & Vault State */}
        <div className="mt-4 rounded-xl border border-cyan-500/20 bg-[#040b15] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
              {decryptUnlocked && hasPermit ? (
                <Unlock className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-amber-400" />
              )}
              Encrypted Explorer State
            </span>

            <button
              type="button"
              onClick={onDecryptMyState}
              disabled={isGrantingPermit || isDecrypting || epoch === 0n}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/30 disabled:opacity-40"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {isGrantingPermit
                ? "Sign Permit..."
                : isDecrypting
                  ? "Decrypting..."
                  : hasPermit && decryptUnlocked
                    ? "Refresh Decryption"
                    : "Decrypt My State"}
            </button>
          </div>

          {!hasAnyExpeditionHandles ? (
            <p className="mt-2.5 text-xs text-slate-500">
              No active expedition handles yet. Start an expedition to initialize encrypted Health (3) and Pack (0).
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between rounded-lg bg-slate-900/75 px-3 py-2 text-xs">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <Heart className="h-3.5 w-3.5 text-rose-400" />
                  Health
                </span>
                {decryptedHealth !== undefined ? (
                  <div className="flex items-center gap-1">
                    {Array.from({ length: STARTING_HEALTH }, (_, idx) => (
                      <Heart
                        key={idx}
                        className={`h-3.5 w-3.5 ${
                          idx < decryptedHealth ? "fill-rose-500 text-rose-400" : "text-slate-700"
                        }`}
                      />
                    ))}
                    <span className="ml-1 font-mono-code font-bold text-slate-100">
                      {decryptedHealth}/{STARTING_HEALTH}
                    </span>
                    {decryptedHealth === 0 && (
                      <span className="ml-1 rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                        DEAD (0 Haul)
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="font-mono-code text-[11px] text-slate-500">{shortHandle(healthHandle)}</span>
                )}
              </div>

              <div className="flex items-center justify-between rounded-lg bg-slate-900/75 px-3 py-2 text-xs">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <Package className="h-3.5 w-3.5 text-amber-400" />
                  Private Pack
                </span>
                {decryptedPack !== undefined ? (
                  <span className="font-mono-code font-bold text-amber-300">{decryptedPack} Relics</span>
                ) : (
                  <span className="font-mono-code text-[11px] text-slate-500">{shortHandle(packHandle)}</span>
                )}
              </div>

              <div className="flex items-center justify-between rounded-lg bg-slate-900/75 px-3 py-2 text-xs">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <Crown className="h-3.5 w-3.5 text-amber-300" />
                  Sunken Vault
                </span>
                {decryptedTookVault !== undefined ? (
                  <span
                    className={`font-mono-code font-bold ${
                      decryptedTookVault ? "text-amber-300" : "text-slate-400"
                    }`}
                  >
                    {decryptedTookVault ? "CARRIED IN PACK!" : "Not held"}
                  </span>
                ) : (
                  <span className="font-mono-code text-[11px] text-slate-500">{shortHandle(tookVaultHandle)}</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Expedition Start / Two-step Exit Controls */}
        <div className="mt-4 space-y-2.5">
          {!active && !pendingExit && (
            <button
              type="button"
              onClick={onStartExpedition}
              disabled={isBusy || epochEnded || epoch === 0n || (!canAutoClaimFreePermit && permits === 0n)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/55 bg-emerald-500/20 px-4 py-2.5 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Compass className="h-4 w-4" />
              {canAutoClaimFreePermit
                ? "Start Expedition (Auto-Claims Free Permit)"
                : "Start Expedition (Burns 1 Permit)"}
            </button>
          )}

          {active && !pendingExit && (
            <button
              type="button"
              onClick={onRunFullExit}
              disabled={isBusy || epochEnded || exitStep !== "idle"}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/60 bg-amber-500/20 px-4 py-2.5 text-xs font-bold text-amber-100 transition hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowUpRight className="h-4 w-4" />
              {exitStep === "idle"
                ? `Exit & Claim Haul (${exitCost} Energy · ${position === SURFACE ? "Surface" : `Depth ${exitCost}`})`
                : exitStep === "requesting"
                  ? "Step 1/3: Requesting Exit on-chain..."
                  : exitStep === "decrypting"
                    ? "Step 2/3: Fetching KMS Public Decryption..."
                    : "Step 3/3: Verifying KMS Proof & Minting..."}
            </button>
          )}

          {pendingExit && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-950/35 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                <CheckCircle2 className="h-4 w-4 text-amber-400" />
                Pending KMS Exit Ready
              </div>
              <p className="font-mono-code text-[10px] text-slate-400">
                Haul handle: {shortHandle(pendingHaulHandle)} · Vault: {shortHandle(pendingTookVaultHandle)}
              </p>
              <button
                type="button"
                onClick={onFinalizePendingExit}
                disabled={isBusy || exitStep !== "idle"}
                className="w-full rounded-xl border border-amber-400/60 bg-amber-500/25 py-2 text-xs font-bold text-amber-100 hover:bg-amber-500/35 disabled:opacity-40"
              >
                {exitStep === "decrypting"
                  ? "Fetching KMS Public Decryption..."
                  : exitStep === "finalizing"
                    ? "Submitting FHE.checkSignatures..."
                    : "Complete Step 2: Public Decrypt & Finalize"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Relic Forge (Token Conversions) */}
      <div className="deep-panel rounded-2xl p-4 sm:p-5">
        <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#F7F2E7]">
          <Sparkles className="h-4 w-4 text-amber-400" />
          Relic Forge
        </h3>
        <p className="mt-0.5 text-xs text-slate-400">
          Convert minted Relics into fresh Expedition Permits or Energy.
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onCraftPermit(1n)}
            disabled={isBusy || relics < 2n}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <KeyRound className="h-3.5 w-3.5" />
            2 Relics → 1 Permit
          </button>

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={Number(relics > 0n ? relics : 1n)}
              value={relicBurnInput}
              onChange={(e) => setRelicBurnInput(e.target.value)}
              className="w-12 rounded-xl border border-slate-700 bg-slate-900 px-2 py-2 text-center font-mono-code text-xs text-slate-100"
            />
            <button
              type="button"
              onClick={() => onBurnRelics(BigInt(Math.max(1, Number(relicBurnInput) || 1)))}
              disabled={isBusy || relics < BigInt(Math.max(1, Number(relicBurnInput) || 1))}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Flame className="h-3.5 w-3.5" />
              Burn → 5E
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
