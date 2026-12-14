export const GRID_SIZE = 25;
export const GRID_WIDTH = 5;
export const SURFACE = 255;
export const STARTING_HEALTH = 3;

export const ENERGY_ID = 1n;
export const RELIC_ID = 2n;
export const PERMIT_ID = 3n;
export const FRAGMENT_BASE_ID = 1000n;

export const VAULT_MIN_ROOM = 8;
export const VAULT_MAX_ROOM = 23;

export const TYPE_EMPTY = 0;
export const TYPE_SUPPLIES = 1;
export const TYPE_RARE = 2;
export const TYPE_TRAP = 3;
export const TYPE_VAULT = 4;

export const DANGER_SAFE = 0;
export const DANGER_UNEASY = 1;
export const DANGER_DEADLY = 2;

export const ROOM_TYPE_META: Record<
  number,
  {
    label: string;
    short: string;
    effect: string;
    accentClass: string;
    badgeClass: string;
  }
> = {
  [TYPE_EMPTY]: {
    label: "Empty Cavern",
    short: "EMPTY",
    effect: "Quiet abyssal stone. Nothing to claim.",
    accentClass: "border-slate-500/40 bg-slate-900/70 text-slate-300",
    badgeClass: "bg-slate-800 text-slate-300 border-slate-600/50",
  },
  [TYPE_SUPPLIES]: {
    label: "Supply Cache",
    short: "+1 RELIC",
    effect: "Yields 1 Relic on first discovery.",
    accentClass: "border-cyan-400/50 bg-cyan-950/60 text-cyan-200",
    badgeClass: "bg-cyan-950/80 text-cyan-300 border-cyan-500/40",
  },
  [TYPE_RARE]: {
    label: "Rare Reliquary",
    short: "+3 RELICS",
    effect: "Yields 3 Relics on first discovery.",
    accentClass: "border-emerald-400/55 bg-emerald-950/60 text-emerald-200",
    badgeClass: "bg-emerald-950/80 text-emerald-300 border-emerald-500/40",
  },
  [TYPE_TRAP]: {
    label: "Abyssal Trap",
    short: "-1 HP",
    effect: "Deals 1 damage every time an explorer steps inside.",
    accentClass: "border-rose-500/60 bg-rose-950/60 text-rose-200",
    badgeClass: "bg-rose-950/80 text-rose-300 border-rose-500/40",
  },
  [TYPE_VAULT]: {
    label: "The Sunken Vault",
    short: "+20 VAULT",
    effect: "Yields 20 Relics and ends the epoch when hauled out!",
    accentClass: "border-amber-400/80 bg-amber-950/55 text-amber-200 shadow-[0_0_24px_rgba(245,158,11,0.28)]",
    badgeClass: "bg-amber-950/80 text-amber-300 border-amber-400/60",
  },
};

export const DANGER_META: Record<
  number,
  {
    label: string;
    colorClass: string;
  }
> = {
  [DANGER_SAFE]: {
    label: "Safe (Noisy)",
    colorClass: "text-cyan-300 border-cyan-500/40 bg-cyan-950/60",
  },
  [DANGER_UNEASY]: {
    label: "Uneasy (Noisy)",
    colorClass: "text-amber-300 border-amber-500/40 bg-amber-950/60",
  },
  [DANGER_DEADLY]: {
    label: "Deadly (Noisy)",
    colorClass: "text-rose-300 border-rose-500/40 bg-rose-950/60",
  },
};

export function roomCoords(room: number): { row: number; col: number } {
  return {
    row: Math.floor(room / GRID_WIDTH),
    col: room % GRID_WIDTH,
  };
}

export function roomLabel(room: number): string {
  if (room === SURFACE) return "Surface";
  const { row, col } = roomCoords(room);
  return `R${room} (${row},${col})`;
}

export function isAdjacentRoom(currentPos: number, targetRoom: number): boolean {
  if (targetRoom < 0 || targetRoom >= GRID_SIZE) return false;
  if (currentPos === SURFACE) {
    return targetRoom < GRID_WIDTH;
  }
  if (currentPos < 0 || currentPos >= GRID_SIZE) return false;
  const r1 = Math.floor(currentPos / GRID_WIDTH);
  const c1 = currentPos % GRID_WIDTH;
  const r2 = Math.floor(targetRoom / GRID_WIDTH);
  const c2 = targetRoom % GRID_WIDTH;
  return Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1;
}

export function exitEnergyCost(position: number): number {
  if (position === SURFACE) return 1;
  return Math.floor(position / GRID_WIDTH) + 1;
}

export function computeFragmentId(epoch: bigint, room: number): bigint {
  return FRAGMENT_BASE_ID + epoch * 100n + BigInt(room);
}

export function decodeFragmentId(tokenId: bigint): { epoch: bigint; room: number } | null {
  if (tokenId < FRAGMENT_BASE_ID) return null;
  const offset = tokenId - FRAGMENT_BASE_ID;
  const epoch = offset / 100n;
  const room = Number(offset % 100n);
  if (epoch === 0n || room < 0 || room >= GRID_SIZE) return null;
  return { epoch, room };
}

export function shortAddress(addr?: string): string {
  if (!addr) return "";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function shortHandle(handle?: string): string {
  if (!handle || handle === "0x0000000000000000000000000000000000000000000000000000000000000000") {
    return "0x0000…0000";
  }
  return `${handle.slice(0, 10)}…${handle.slice(-6)}`;
}
