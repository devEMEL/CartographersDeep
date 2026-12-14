import {
  Compass,
  Crown,
  Eye,
  Footprints,
  Gem,
  HelpCircle,
  Lock,
  Package,
  Radar,
  Skull,
  Sparkles,
} from "lucide-react";
import {
  DANGER_META,
  GRID_SIZE,
  ROOM_TYPE_META,
  SURFACE,
  TYPE_EMPTY,
  TYPE_RARE,
  TYPE_SUPPLIES,
  TYPE_TRAP,
  TYPE_VAULT,
  VAULT_MAX_ROOM,
  VAULT_MIN_ROOM,
  isAdjacentRoom,
  roomCoords,
} from "../lib/dungeon";

export interface DecryptedClue {
  danger: number;
  vaultNear: boolean;
}

interface DungeonGridProps {
  selectedRoom: number;
  onSelectRoom: (room: number) => void;
  playerPosition: number;
  expeditionActive: boolean;
  entered: boolean[];
  access: boolean[];
  surveyed: boolean[];
  minted: boolean[];
  visitorCounts: number[];
  decryptedRooms: Record<number, number>;
  decryptedClues: Record<number, DecryptedClue>;
  fragmentBalances: Record<number, bigint>;
}

function RoomTypeIcon({ roomType }: { roomType: number }) {
  switch (roomType) {
    case TYPE_EMPTY:
      return <Compass className="h-5 w-5 text-slate-400" />;
    case TYPE_SUPPLIES:
      return <Package className="h-5 w-5 text-cyan-300" />;
    case TYPE_RARE:
      return <Gem className="h-5 w-5 text-emerald-300" />;
    case TYPE_TRAP:
      return <Skull className="h-5 w-5 text-rose-400" />;
    case TYPE_VAULT:
      return <Crown className="h-5 w-5 text-amber-300" />;
    default:
      return <HelpCircle className="h-5 w-5 text-slate-500" />;
  }
}

export function DungeonGrid({
  selectedRoom,
  onSelectRoom,
  playerPosition,
  expeditionActive,
  entered,
  access,
  surveyed,
  minted,
  visitorCounts,
  decryptedRooms,
  decryptedClues,
  fragmentBalances,
}: DungeonGridProps) {
  const rooms = Array.from({ length: GRID_SIZE }, (_, i) => i);

  return (
    <div className="deep-panel rounded-2xl p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold tracking-wide text-[#F7F2E7] sm:text-lg">
            The Sunken 5x5 Grid
          </h2>
          <p className="text-xs text-slate-400">
            Rooms exist only as FHE ciphertexts. Revealed icons appear strictly for rooms you entered or redeemed.
          </p>
        </div>

        {/* Surface status badge */}
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
            expeditionActive && playerPosition === SURFACE
              ? "border-cyan-400/60 bg-cyan-950/60 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.18)]"
              : "border-slate-700/70 bg-slate-900/60 text-slate-400"
          }`}
        >
          <Compass className="h-3.5 w-3.5 text-amber-400" />
          <span>
            {expeditionActive
              ? playerPosition === SURFACE
                ? "Explorer at Surface — Enter Row 0"
                : `Explorer in Room ${playerPosition}`
              : "Surface Camp (No active descent)"}
          </span>
        </div>
      </div>

      {/* Legend */}
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-cyan-500/10 bg-[#040b15]/80 px-3 py-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-cyan-400 bg-cyan-400/30" />
          Adjacent (reachable)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-amber-400/70 border-dashed bg-amber-500/10" />
          Vault candidate (R8–R23)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Footprints className="h-3 w-3 text-slate-300" />
          Public footprints
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Eye className="h-3 w-3 text-emerald-300" />
          FHE Read Access
        </span>
      </div>

      {/* 5x5 Grid */}
      <div className="grid grid-cols-5 gap-2 sm:gap-3">
        {rooms.map((room) => {
          const { row, col } = roomCoords(room);
          const isSelected = selectedRoom === room;
          const isPlayerHere = expeditionActive && playerPosition === room;
          const isAdjacent = expeditionActive && isAdjacentRoom(playerPosition, room);
          const hasAccess = access[room] ?? false;
          const hasEntered = entered[room] ?? false;
          const hasSurveyed = surveyed[room] ?? false;
          const hasMinted = minted[room] ?? false;
          const visitors = visitorCounts[room] ?? 0;
          const decryptedType = decryptedRooms[room];
          const clue = decryptedClues[room];
          const isVaultZone = room >= VAULT_MIN_ROOM && room <= VAULT_MAX_ROOM;
          const ownedFrags = fragmentBalances[room] ?? 0n;

          const typeMeta = decryptedType !== undefined ? ROOM_TYPE_META[decryptedType] : undefined;

          return (
            <button
              key={room}
              type="button"
              onClick={() => onSelectRoom(room)}
              className={`group relative flex min-h-[86px] flex-col justify-between rounded-xl border p-2 text-left transition sm:min-h-[106px] sm:p-2.5 ${
                typeMeta
                  ? typeMeta.accentClass
                  : hasAccess
                    ? "border-emerald-400/45 bg-emerald-950/25 text-emerald-100"
                    : "fog-tile border-slate-700/70 text-slate-300 hover:border-cyan-400/50"
              } ${isAdjacent ? "ring-2 ring-cyan-400/65 ring-offset-1 ring-offset-[#030912]" : ""} ${
                isSelected ? "outline outline-2 outline-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.25)]" : ""
              } ${!typeMeta && isVaultZone ? "border-dashed border-amber-500/35" : ""}`}
            >
              {/* Top row: Room # + Visitor count */}
              <div className="flex w-full items-center justify-between gap-1">
                <span className="font-mono-code text-[10px] font-semibold tracking-tight text-slate-400">
                  {room}
                  <span className="hidden sm:inline">
                    {" "}
                    ({row},{col})
                  </span>
                </span>

                <div className="flex items-center gap-1">
                  {ownedFrags > 0n && (
                    <span
                      className="rounded bg-amber-500/20 px-1 py-0.5 font-mono-code text-[9px] font-semibold text-amber-300"
                      title={`You hold ${ownedFrags.toString()} Map Fragment(s) for Room ${room}`}
                    >
                      {ownedFrags.toString()}F
                    </span>
                  )}
                  {visitors > 0 && (
                    <span
                      className="inline-flex items-center gap-0.5 rounded bg-slate-900/80 px-1 py-0.5 font-mono-code text-[10px] text-slate-300"
                      title={`${visitors} explorer(s) stepped here`}
                    >
                      <Footprints className="h-2.5 w-2.5 text-cyan-400" />
                      {visitors}
                    </span>
                  )}
                </div>
              </div>

              {/* Center icon / state */}
              <div className="my-1 flex flex-col items-center justify-center text-center">
                {typeMeta ? (
                  <>
                    <RoomTypeIcon roomType={decryptedType} />
                    <span className="mt-1 text-[10px] font-bold tracking-wide sm:text-[11px]">
                      {typeMeta.short}
                    </span>
                  </>
                ) : hasAccess ? (
                  <>
                    <Lock className="h-4 w-4 text-emerald-300" />
                    <span className="mt-1 text-[10px] font-medium text-emerald-300">Unlocked</span>
                  </>
                ) : clue ? (
                  <>
                    <Radar className="h-4 w-4 text-cyan-300" />
                    <span
                      className={`mt-1 rounded border px-1 py-0.5 text-[9px] font-semibold ${
                        DANGER_META[clue.danger]?.colorClass ?? "text-slate-300"
                      }`}
                    >
                      {DANGER_META[clue.danger]?.label.split(" ")[0] ?? "Clue"}
                    </span>
                    {clue.vaultNear && (
                      <span className="mt-0.5 inline-flex items-center gap-0.5 text-[9px] font-bold text-amber-300">
                        <Sparkles className="h-2.5 w-2.5" />
                        Vault Near
                      </span>
                    )}
                  </>
                ) : hasSurveyed ? (
                  <>
                    <Radar className="h-4 w-4 text-cyan-400/75" />
                    <span className="mt-1 text-[9px] text-cyan-300/80">Surveyed</span>
                  </>
                ) : (
                  <span className="font-mono-code text-[10px] text-slate-600 group-hover:text-slate-400">
                    {isAdjacent ? "ADJACENT" : "FOG"}
                  </span>
                )}
              </div>

              {/* Bottom markers: player location, entered, minted */}
              <div className="flex w-full items-center justify-between gap-1 text-[9px]">
                <div className="flex items-center gap-1">
                  {hasEntered && (
                    <span className="rounded bg-cyan-500/20 px-1 py-0.2 text-cyan-300" title="You entered this room">
                      Visited
                    </span>
                  )}
                  {hasMinted && (
                    <span className="rounded bg-purple-500/20 px-1 py-0.2 text-purple-300" title="Fragments minted">
                      Minted
                    </span>
                  )}
                </div>

                {isPlayerHere && (
                  <span className="ml-auto inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-bold text-slate-950 shadow">
                    YOU
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
