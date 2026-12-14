import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { parseAbiItem } from "viem";
import { usePublicClient, useReadContracts } from "wagmi";
import { CARTOGRAPHERS_DEEP_ABI, CARTOGRAPHERS_DEEP_ADDRESS } from "../abi/CartographersDeep";
import type { LeaderboardEntry, FeedEvent } from "../components/LeaderboardAndFeed";
import type { MarketListing } from "../components/MarketPanel";
import {
  ENERGY_ID,
  GRID_SIZE,
  PERMIT_ID,
  RELIC_ID,
  SURFACE,
  computeFragmentId,
  roomLabel,
  shortAddress,
} from "../lib/dungeon";

const ZERO_ADDR = "0x0000000000000000000000000000000000000000" as const;

const EV_ROOM_ENTERED = parseAbiItem(
  "event RoomEntered(uint256 indexed epoch, address indexed player, uint8 indexed room)",
);
const EV_FRAGMENTS_MINTED = parseAbiItem(
  "event FragmentsMinted(uint256 indexed epoch, address indexed player, uint8 indexed room, uint256 tokenId, uint256 amount)",
);
const EV_FRAGMENT_PURCHASED = parseAbiItem(
  "event FragmentPurchased(uint256 indexed listingId, address indexed buyer, address indexed seller, uint256 tokenId, uint256 amount, uint256 totalPrice, uint256 energyBurned)",
);
const EV_EXIT_FINALIZED = parseAbiItem(
  "event ExitFinalized(uint256 indexed epoch, address indexed player, uint8 haul, bool tookVault)",
);
const EV_VAULT_CLAIMED = parseAbiItem("event EpochVaultClaimed(uint256 indexed epoch, address indexed winner)");

export function useDungeonData(address?: `0x${string}`, selectedRoom: number = 0) {
  const queryClient = useQueryClient();
  const publicClient = usePublicClient();
  const playerAddr = address ?? ZERO_ADDR;

  // 1. Global contract state
  const globalReads = useReadContracts({
    contracts: [
      { address: CARTOGRAPHERS_DEEP_ADDRESS, abi: CARTOGRAPHERS_DEEP_ABI, functionName: "currentEpoch" },
      { address: CARTOGRAPHERS_DEEP_ADDRESS, abi: CARTOGRAPHERS_DEEP_ABI, functionName: "epochEnded" },
      { address: CARTOGRAPHERS_DEEP_ADDRESS, abi: CARTOGRAPHERS_DEEP_ABI, functionName: "owner" },
      { address: CARTOGRAPHERS_DEEP_ADDRESS, abi: CARTOGRAPHERS_DEEP_ABI, functionName: "FAUCET_COOLDOWN" },
      { address: CARTOGRAPHERS_DEEP_ADDRESS, abi: CARTOGRAPHERS_DEEP_ABI, functionName: "getActiveListings" },
      { address: CARTOGRAPHERS_DEEP_ADDRESS, abi: CARTOGRAPHERS_DEEP_ABI, functionName: "getLeaderboard" },
    ],
    query: { refetchInterval: 8000 },
  });

  const epoch = (globalReads.data?.[0]?.result as bigint | undefined) ?? 0n;
  const epochEnded = (globalReads.data?.[1]?.result as boolean | undefined) ?? false;
  const owner = globalReads.data?.[2]?.result as `0x${string}` | undefined;
  const faucetCooldown = Number((globalReads.data?.[3]?.result as bigint | undefined) ?? 600n);
  const listings = ((globalReads.data?.[4]?.result as MarketListing[] | undefined) ?? []).map((l) => ({
    id: l.id,
    seller: l.seller,
    tokenId: l.tokenId,
    amount: l.amount,
    pricePerUnit: l.pricePerUnit,
    active: l.active,
  }));

  const leaderboardRaw = globalReads.data?.[5]?.result as
    | readonly [readonly `0x${string}`[], readonly bigint[]]
    | undefined;
  const leaderboard: LeaderboardEntry[] = useMemo(() => {
    if (!leaderboardRaw) return [];
    const [players, scores] = leaderboardRaw;
    return players.map((p, idx) => ({ player: p, score: scores[idx] ?? 0n }));
  }, [leaderboardRaw]);

  // 2. Epoch winner + per-player reads
  const playerReads = useReadContracts({
    contracts: [
      {
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "epochWinner",
        args: [epoch],
      },
      {
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "balanceOf",
        args: [playerAddr, ENERGY_ID],
      },
      {
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "balanceOf",
        args: [playerAddr, RELIC_ID],
      },
      {
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "balanceOf",
        args: [playerAddr, PERMIT_ID],
      },
      {
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "lastFaucetClaim",
        args: [playerAddr],
      },
      {
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "freePermitClaimed",
        args: [epoch, playerAddr],
      },
      {
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "getExpeditionState",
        args: [epoch, playerAddr],
      },
      {
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "pendingExits",
        args: [epoch, playerAddr],
      },
      {
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "getPlayerEpochMap",
        args: [epoch, playerAddr],
      },
      {
        address: CARTOGRAPHERS_DEEP_ADDRESS,
        abi: CARTOGRAPHERS_DEEP_ABI,
        functionName: "getRoomVisitors",
        args: [epoch, selectedRoom],
      },
    ],
    query: { enabled: epoch > 0n, refetchInterval: 6000 },
  });

  const epochWinner = playerReads.data?.[0]?.result as `0x${string}` | undefined;
  const energy = (playerReads.data?.[1]?.result as bigint | undefined) ?? 0n;
  const relics = (playerReads.data?.[2]?.result as bigint | undefined) ?? 0n;
  const permits = (playerReads.data?.[3]?.result as bigint | undefined) ?? 0n;
  const lastFaucetClaim = (playerReads.data?.[4]?.result as bigint | undefined) ?? 0n;
  const freePermitClaimed = (playerReads.data?.[5]?.result as boolean | undefined) ?? false;

  const expTuple = playerReads.data?.[6]?.result as
    | readonly [number, boolean, boolean, `0x${string}`, `0x${string}`, `0x${string}`]
    | undefined;
  const expedition = {
    position: expTuple ? Number(expTuple[0]) : SURFACE,
    active: expTuple ? expTuple[1] : false,
    pendingExit: expTuple ? expTuple[2] : false,
    healthHandle: expTuple?.[3],
    packHandle: expTuple?.[4],
    tookVaultHandle: expTuple?.[5],
  };

  const pendingTuple = playerReads.data?.[7]?.result as readonly [`0x${string}`, `0x${string}`, boolean] | undefined;
  const pendingExitInfo = {
    haulHandle: pendingTuple?.[0],
    tookVaultHandle: pendingTuple?.[1],
    exists: pendingTuple?.[2] ?? false,
  };

  const mapTuple = playerReads.data?.[8]?.result as
    | readonly [
        readonly boolean[],
        readonly boolean[],
        readonly boolean[],
        readonly boolean[],
        readonly number[],
        readonly `0x${string}`[],
      ]
    | undefined;

  const epochMap = {
    entered: mapTuple ? [...mapTuple[0]] : Array<boolean>(GRID_SIZE).fill(false),
    access: mapTuple ? [...mapTuple[1]] : Array<boolean>(GRID_SIZE).fill(false),
    surveyed: mapTuple ? [...mapTuple[2]] : Array<boolean>(GRID_SIZE).fill(false),
    minted: mapTuple ? [...mapTuple[3]] : Array<boolean>(GRID_SIZE).fill(false),
    visitorCounts: mapTuple ? mapTuple[4].map(Number) : Array<number>(GRID_SIZE).fill(0),
    roomHandles: mapTuple ? [...mapTuple[5]] : [],
  };

  const selectedRoomVisitors = (playerReads.data?.[9]?.result as `0x${string}`[] | undefined) ?? [];

  // 3. All 25 fragment balances for connected player in current epoch
  const fragmentContracts = useMemo(() => {
    if (!address || epoch === 0n) return [];
    return Array.from({ length: GRID_SIZE }, (_, r) => ({
      address: CARTOGRAPHERS_DEEP_ADDRESS,
      abi: CARTOGRAPHERS_DEEP_ABI,
      functionName: "balanceOf" as const,
      args: [address, computeFragmentId(epoch, r)] as const,
    }));
  }, [address, epoch]);

  const fragmentReads = useReadContracts({
    contracts: fragmentContracts,
    query: { enabled: fragmentContracts.length > 0, refetchInterval: 8000 },
  });

  const fragmentBalances: Record<number, bigint> = useMemo(() => {
    const out: Record<number, bigint> = {};
    if (!fragmentReads.data) return out;
    fragmentReads.data.forEach((res, idx) => {
      out[idx] = (res.result as bigint | undefined) ?? 0n;
    });
    return out;
  }, [fragmentReads.data]);

  // 4. Survey clue handles for any rooms the player surveyed
  const surveyedRoomsList = useMemo(
    () => epochMap.surveyed.map((s, idx) => (s ? idx : -1)).filter((idx) => idx >= 0),
    [epochMap.surveyed],
  );

  const clueContracts = useMemo(() => {
    if (!address || epoch === 0n || surveyedRoomsList.length === 0) return [];
    return surveyedRoomsList.map((room) => ({
      address: CARTOGRAPHERS_DEEP_ADDRESS,
      abi: CARTOGRAPHERS_DEEP_ABI,
      functionName: "getSurveyClue" as const,
      args: [epoch, address, room] as const,
    }));
  }, [address, epoch, surveyedRoomsList]);

  const clueReads = useReadContracts({
    contracts: clueContracts,
    query: { enabled: clueContracts.length > 0, refetchInterval: 8000 },
  });

  const surveyHandles: Record<number, { dangerHandle: `0x${string}`; vaultNearHandle: `0x${string}` }> = useMemo(() => {
    const out: Record<number, { dangerHandle: `0x${string}`; vaultNearHandle: `0x${string}` }> = {};
    if (!clueReads.data) return out;
    surveyedRoomsList.forEach((room, idx) => {
      const tuple = clueReads.data?.[idx]?.result as readonly [boolean, `0x${string}`, `0x${string}`] | undefined;
      if (tuple && tuple[0]) {
        out[room] = { dangerHandle: tuple[1], vaultNearHandle: tuple[2] };
      }
    });
    return out;
  }, [clueReads.data, surveyedRoomsList]);

  // 5. Public Footprints & Rumor Event Feed (non-blocking)
  const feedQuery = useQuery<FeedEvent[]>({
    queryKey: ["dungeon-feed", CARTOGRAPHERS_DEEP_ADDRESS, epoch.toString()],
    enabled: Boolean(publicClient),
    refetchInterval: 15000,
    queryFn: async () => {
      if (!publicClient) return [];
      try {
        const latest = await publicClient.getBlockNumber();
        const fromBlock = latest > 5000n ? latest - 5000n : 0n;

        const [enteredLogs, mintedLogs, purchasedLogs, exitLogs, vaultLogs] = await Promise.all([
          publicClient.getLogs({
            address: CARTOGRAPHERS_DEEP_ADDRESS,
            event: EV_ROOM_ENTERED,
            fromBlock,
            toBlock: latest,
          }),
          publicClient.getLogs({
            address: CARTOGRAPHERS_DEEP_ADDRESS,
            event: EV_FRAGMENTS_MINTED,
            fromBlock,
            toBlock: latest,
          }),
          publicClient.getLogs({
            address: CARTOGRAPHERS_DEEP_ADDRESS,
            event: EV_FRAGMENT_PURCHASED,
            fromBlock,
            toBlock: latest,
          }),
          publicClient.getLogs({
            address: CARTOGRAPHERS_DEEP_ADDRESS,
            event: EV_EXIT_FINALIZED,
            fromBlock,
            toBlock: latest,
          }),
          publicClient.getLogs({
            address: CARTOGRAPHERS_DEEP_ADDRESS,
            event: EV_VAULT_CLAIMED,
            fromBlock,
            toBlock: latest,
          }),
        ]);

        const events: FeedEvent[] = [];
        for (const l of enteredLogs) {
          events.push({
            id: `${l.transactionHash}-${l.logIndex}`,
            blockNumber: l.blockNumber,
            kind: "FOOTPRINT",
            summary: `${shortAddress(l.args.player)} stepped into ${roomLabel(Number(l.args.room ?? 0))} (Epoch ${l.args.epoch?.toString()})`,
            txHash: l.transactionHash,
          });
        }
        for (const l of mintedLogs) {
          events.push({
            id: `${l.transactionHash}-${l.logIndex}`,
            blockNumber: l.blockNumber,
            kind: "MINT",
            summary: `${shortAddress(l.args.player)} minted ${l.args.amount?.toString()} fragments for ${roomLabel(Number(l.args.room ?? 0))}`,
            txHash: l.transactionHash,
          });
        }
        for (const l of purchasedLogs) {
          events.push({
            id: `${l.transactionHash}-${l.logIndex}`,
            blockNumber: l.blockNumber,
            kind: "TRADE",
            summary: `${shortAddress(l.args.buyer)} bought ${l.args.amount?.toString()} fragment(s) from ${shortAddress(l.args.seller)} for ${l.args.totalPrice?.toString()} Energy`,
            txHash: l.transactionHash,
          });
        }
        for (const l of exitLogs) {
          events.push({
            id: `${l.transactionHash}-${l.logIndex}`,
            blockNumber: l.blockNumber,
            kind: "EXIT",
            summary: `${shortAddress(l.args.player)} exited with ${l.args.haul?.toString()} Relics${l.args.tookVault ? " (CLAIMED THE VAULT!)" : ""}`,
            txHash: l.transactionHash,
          });
        }
        for (const l of vaultLogs) {
          events.push({
            id: `${l.transactionHash}-${l.logIndex}`,
            blockNumber: l.blockNumber,
            kind: "VAULT",
            summary: `${shortAddress(l.args.winner)} ended Epoch ${l.args.epoch?.toString()} by hauling the Sunken Vault!`,
            txHash: l.transactionHash,
          });
        }

        events.sort((a, b) => (b.blockNumber > a.blockNumber ? 1 : b.blockNumber < a.blockNumber ? -1 : 0));
        return events.slice(0, 30);
      } catch {
        return [];
      }
    },
  });

  const refreshAll = useCallback(async () => {
    await Promise.all([
      globalReads.refetch(),
      playerReads.refetch(),
      fragmentReads.refetch(),
      clueReads.refetch(),
      queryClient.invalidateQueries({ queryKey: ["dungeon-feed"] }),
    ]);
  }, [globalReads, playerReads, fragmentReads, clueReads, queryClient]);

  return {
    epoch,
    epochEnded,
    epochWinner,
    owner,
    faucetCooldown,
    energy,
    relics,
    permits,
    lastFaucetClaim,
    freePermitClaimed,
    expedition,
    pendingExitInfo,
    epochMap,
    selectedRoomVisitors,
    fragmentBalances,
    surveyHandles,
    listings,
    leaderboard,
    feed: feedQuery.data ?? [],
    refreshAll,
  };
}
