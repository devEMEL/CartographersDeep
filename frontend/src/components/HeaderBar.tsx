import { ConnectButton } from "@rainbow-me/rainbowkit";
import { Compass, Droplets, Flame, KeyRound, ShieldAlert, Sparkles, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { shortAddress } from "../lib/dungeon";

interface HeaderBarProps {
  epoch: bigint;
  epochEnded: boolean;
  epochWinner?: `0x${string}`;
  energy: bigint;
  relics: bigint;
  permits: bigint;
  lastFaucetClaim: bigint;
  faucetCooldownSeconds: number;
  freePermitClaimed: boolean;
  isOwner: boolean;
  isConnected: boolean;
  isBusy: boolean;
  onClaimFaucet: () => void;
  onClaimFreePermit: () => void;
  onStartEpoch: () => void;
  onOpenInfo: () => void;
}

export function HeaderBar({
  epoch,
  epochEnded,
  epochWinner,
  energy,
  relics,
  permits,
  lastFaucetClaim,
  faucetCooldownSeconds,
  freePermitClaimed,
  isOwner,
  isConnected,
  isBusy,
  onClaimFaucet,
  onClaimFreePermit,
  onStartEpoch,
  onOpenInfo,
}: HeaderBarProps) {
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  const availableAt = Number(lastFaucetClaim) + faucetCooldownSeconds;
  const remainingCooldown = lastFaucetClaim > 0n && nowSec < availableAt ? availableAt - nowSec : 0;

  const formatCooldown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <header className="sticky top-0 z-30 border-b border-cyan-500/20 bg-[#030912]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand + Logo */}
        <div className="flex items-center gap-3.5">
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-amber-400/50 bg-[#040c18] shadow-[0_0_20px_rgba(245,158,11,0.22)]">
            <img
              src="/CartographersDeep.jpeg"
              alt="Cartographers' Deep Logo"
              className="h-full w-full object-cover"
            />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-lg font-bold tracking-wide text-[#F7F2E7] sm:text-xl">
                Cartographers&apos; <span className="text-amber-400">Deep</span>
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                  epoch === 0n
                    ? "border-slate-600/60 bg-slate-900/80 text-slate-300"
                    : epochEnded
                      ? "border-amber-400/50 bg-amber-950/60 text-amber-300"
                      : "border-cyan-400/45 bg-cyan-950/60 text-cyan-300"
                }`}
              >
                <Compass className="h-3 w-3" />
                {epoch === 0n
                  ? "No Epoch"
                  : epochEnded
                    ? `Epoch ${epoch.toString()} Ended`
                    : `Epoch ${epoch.toString()} Live`}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Shared FHE 5x5 Dungeon · ERC-6909</span>
              {epochEnded && epochWinner && epochWinner !== "0x0000000000000000000000000000000000000000" && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Trophy className="h-3 w-3" />
                  Vault claimed by {shortAddress(epochWinner)}
                </span>
              )}
              <button
                type="button"
                onClick={onOpenInfo}
                className="text-cyan-400 underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-300"
              >
                Confidentiality Model
              </button>
            </div>
          </div>
        </div>

        {/* Economy Pills + Actions + Wallet */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {isConnected && (
            <>
              <div className="flex items-center gap-1.5 rounded-lg border border-cyan-500/25 bg-[#071525] px-2.5 py-1.5 text-xs">
                <Flame className="h-3.5 w-3.5 text-cyan-400" />
                <span className="text-slate-400">Energy</span>
                <span className="font-mono-code font-semibold text-cyan-200">{energy.toString()}</span>
              </div>

              <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-[#121927] px-2.5 py-1.5 text-xs">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span className="text-slate-400">Relics</span>
                <span className="font-mono-code font-semibold text-amber-200">{relics.toString()}</span>
              </div>

              <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-[#071b1e] px-2.5 py-1.5 text-xs">
                <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-slate-400">Permits</span>
                <span className="font-mono-code font-semibold text-emerald-200">{permits.toString()}</span>
              </div>

              <button
                type="button"
                onClick={onClaimFaucet}
                disabled={isBusy || remainingCooldown > 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                title="Claim 20 Energy from the rate-limited faucet (10 min cooldown)"
              >
                <Droplets className="h-3.5 w-3.5" />
                {remainingCooldown > 0 ? `Faucet ${formatCooldown(remainingCooldown)}` : "+20 Energy"}
              </button>

              {!freePermitClaimed && epoch > 0n && !epochEnded && (
                <button
                  type="button"
                  onClick={onClaimFreePermit}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  title="Claim your 1 free Expedition Permit for this epoch"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Free Permit
                </button>
              )}

              {isOwner && (
                <button
                  type="button"
                  onClick={onStartEpoch}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30 disabled:opacity-50"
                  title="Owner action: start a fresh dungeon epoch with 25 new encrypted rolls"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  New Epoch
                </button>
              )}
            </>
          )}

          <ConnectButton chainStatus="icon" showBalance={false} accountStatus="address" />
        </div>
      </div>
    </header>
  );
}
