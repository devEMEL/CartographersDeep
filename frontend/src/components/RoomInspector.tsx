import {
  Compass,
  DoorOpen,
  Footprints,
  KeyRound,
  Lock,
  Radar,
  ScrollText,
  Sparkles,
} from "lucide-react";
import {
  DANGER_META,
  ROOM_TYPE_META,
  VAULT_MAX_ROOM,
  VAULT_MIN_ROOM,
  exitEnergyCost,
  isAdjacentRoom,
  roomCoords,
  shortAddress,
  shortHandle,
} from "../lib/dungeon";
import type { DecryptedClue } from "./DungeonGrid";

interface RoomInspectorProps {
  epoch: bigint;
  selectedRoom: number;
  playerPosition: number;
  expeditionActive: boolean;
  pendingExit: boolean;
  epochEnded: boolean;
  entered: boolean;
  hasAccess: boolean;
  surveyed: boolean;
  minted: boolean;
  roomHandle?: string;
  decryptedRoomType?: number;
  decryptedClue?: DecryptedClue;
  surveyDangerHandle?: string;
  visitors: `0x${string}`[];
  ownedFragments: bigint;
  isBusy: boolean;
  onSurvey: (room: number) => void;
  onEnterRoom: (room: number) => void;
  onMintFragments: (room: number) => void;
  onRedeemFragment: (room: number) => void;
  onDecryptAll: () => void;
}

export function RoomInspector({
  epoch,
  selectedRoom,
  playerPosition,
  expeditionActive,
  pendingExit,
  epochEnded,
  entered,
  hasAccess,
  surveyed,
  minted,
  roomHandle,
  decryptedRoomType,
  decryptedClue,
  surveyDangerHandle,
  visitors,
  ownedFragments,
  isBusy,
  onSurvey,
  onEnterRoom,
  onMintFragments,
  onRedeemFragment,
  onDecryptAll,
}: RoomInspectorProps) {
  const { row, col } = roomCoords(selectedRoom);
  const adjacent = expeditionActive && !pendingExit && isAdjacentRoom(playerPosition, selectedRoom);
  const isVaultCandidate = selectedRoom >= VAULT_MIN_ROOM && selectedRoom <= VAULT_MAX_ROOM;
  const typeMeta = decryptedRoomType !== undefined ? ROOM_TYPE_META[decryptedRoomType] : undefined;

  return (
    <div className="deep-panel rounded-2xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-display text-base font-bold text-[#F7F2E7]">
              Room {selectedRoom} ({row}, {col})
            </h3>
            {isVaultCandidate && (
              <span className="rounded-full border border-amber-400/40 bg-amber-950/50 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                Deep Zone
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Depth {row + 1} · Exit cost from here: {exitEnergyCost(selectedRoom)} Energy
          </p>
        </div>

        <span className="rounded-lg border border-slate-700/70 bg-slate-900/70 px-2 py-1 font-mono-code text-[11px] text-slate-300">
          Token #{epoch > 0n ? (1000n + epoch * 100n + BigInt(selectedRoom)).toString() : "—"}
        </span>
      </div>

      {/* Private Knowledge Section */}
      <div className="mt-4 space-y-2.5">
        {typeMeta ? (
          <div className={`rounded-xl border p-3 ${typeMeta.accentClass}`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider">{typeMeta.label}</span>
              <span className="font-mono-code text-xs font-bold">{typeMeta.short}</span>
            </div>
            <p className="mt-1 text-xs opacity-90">{typeMeta.effect}</p>
          </div>
        ) : hasAccess ? (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                <Lock className="h-3.5 w-3.5" />
                FHE Access Granted
              </span>
              <button
                type="button"
                onClick={onDecryptAll}
                className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
              >
                Decrypt with Permit
              </button>
            </div>
            <p className="mt-1 font-mono-code text-[11px] text-slate-400">
              Handle: {shortHandle(roomHandle)}
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-700/70 bg-[#040c18] p-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <Compass className="h-3.5 w-3.5 text-slate-500" />
                Room Contents Encrypted
              </span>
              <span className="font-mono-code text-[11px] text-slate-500">{shortHandle(roomHandle)}</span>
            </div>
          </div>
        )}

        {/* Survey Clue Box */}
        {surveyed && (
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
                <Radar className="h-3.5 w-3.5 text-cyan-400" />
                Private Survey Clue (25% Noise)
              </span>
              {!decryptedClue && (
                <button
                  type="button"
                  onClick={onDecryptAll}
                  className="rounded bg-cyan-500/20 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/30"
                >
                  Decrypt Clue
                </button>
              )}
            </div>
            {decryptedClue ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    DANGER_META[decryptedClue.danger]?.colorClass ?? ""
                  }`}
                >
                  {DANGER_META[decryptedClue.danger]?.label ?? "Unknown"}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    decryptedClue.vaultNear
                      ? "border-amber-400/50 bg-amber-950/50 text-amber-200"
                      : "border-slate-700 bg-slate-900/70 text-slate-400"
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  {decryptedClue.vaultNear ? "Vault is Adjacent!" : "No Vault Adjacent"}
                </span>
              </div>
            ) : (
              <p className="mt-1 font-mono-code text-[11px] text-slate-400">
                Handle: {shortHandle(surveyDangerHandle)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onSurvey(selectedRoom)}
          disabled={isBusy || epochEnded || !adjacent}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Radar className="h-3.5 w-3.5" />
          Survey (1 Energy)
        </button>

        <button
          type="button"
          onClick={() => onEnterRoom(selectedRoom)}
          disabled={isBusy || epochEnded || !adjacent}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <DoorOpen className="h-3.5 w-3.5" />
          Enter (1 Energy)
        </button>

        <button
          type="button"
          onClick={() => onMintFragments(selectedRoom)}
          disabled={isBusy || epochEnded || !entered || minted || pendingExit}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-purple-400/40 bg-purple-500/15 px-3 py-2 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ScrollText className="h-3.5 w-3.5" />
          {minted ? "Fragments Minted" : "Mint 2 Frags (1 E)"}
        </button>

        <button
          type="button"
          onClick={() => onRedeemFragment(selectedRoom)}
          disabled={isBusy || epochEnded || ownedFragments === 0n || pendingExit}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <KeyRound className="h-3.5 w-3.5" />
          Redeem ({ownedFragments.toString()})
        </button>
      </div>

      {/* Public Footprints */}
      <div className="mt-4 border-t border-slate-800/80 pt-3">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5 font-medium text-slate-300">
            <Footprints className="h-3.5 w-3.5 text-cyan-400" />
            Public Footprints ({visitors.length})
          </span>
        </div>
        {visitors.length === 0 ? (
          <p className="mt-1.5 text-xs text-slate-500">No explorers have entered this room yet.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {visitors.map((v) => (
              <span
                key={v}
                className="rounded-md border border-slate-700/70 bg-slate-900/80 px-2 py-0.5 font-mono-code text-[11px] text-slate-300"
              >
                {shortAddress(v)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
