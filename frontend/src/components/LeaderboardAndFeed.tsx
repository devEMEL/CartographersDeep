import { Activity, Crown, Trophy } from "lucide-react";
import { shortAddress } from "../lib/dungeon";

export interface LeaderboardEntry {
  player: `0x${string}`;
  score: bigint;
}

export interface FeedEvent {
  id: string;
  blockNumber: bigint;
  kind: string;
  summary: string;
  txHash: string;
}

interface LeaderboardAndFeedProps {
  leaderboard: LeaderboardEntry[];
  userAddress?: `0x${string}`;
  epochWinner?: `0x${string}`;
  feed: FeedEvent[];
}

export function LeaderboardAndFeed({ leaderboard, userAddress, epochWinner, feed }: LeaderboardAndFeedProps) {
  const sorted = [...leaderboard].sort((a, b) => (b.score > a.score ? 1 : b.score < a.score ? -1 : 0));

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Relic Leaderboard */}
      <div className="deep-panel rounded-2xl p-5 lg:col-span-5">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#F7F2E7]">
          <Trophy className="h-4 w-4 text-amber-400" />
          Relic Leaderboard
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          Cumulative Relics minted via KMS-verified expedition exits across all epochs.
        </p>

        {sorted.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-800 bg-[#040c18] p-6 text-center text-xs text-slate-500">
            No Relics minted yet. Be the first explorer to return with a verified haul!
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            {sorted.map((entry, idx) => {
              const isMe = userAddress && entry.player.toLowerCase() === userAddress.toLowerCase();
              const isWinner = epochWinner && entry.player.toLowerCase() === epochWinner.toLowerCase();
              return (
                <div
                  key={entry.player}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                    isMe
                      ? "border-cyan-400/50 bg-cyan-950/35"
                      : "border-slate-800 bg-[#061120]"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-code text-xs font-bold text-slate-500">#{idx + 1}</span>
                    <span className="font-mono-code text-xs text-slate-200">{shortAddress(entry.player)}</span>
                    {isMe && (
                      <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                        You
                      </span>
                    )}
                    {isWinner && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        <Crown className="h-3 w-3" />
                        Vault
                      </span>
                    )}
                  </div>
                  <span className="font-mono-code text-sm font-bold text-amber-300">
                    {entry.score.toString()} Relics
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Public Footprint & Event Feed */}
      <div className="deep-panel rounded-2xl p-5 lg:col-span-7">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#F7F2E7]">
          <Activity className="h-4 w-4 text-cyan-400" />
          Public Footprints &amp; Rumor Feed
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          On-chain events never leak room types or trap hits—only footsteps, fragment mints/trades, and verified exits.
        </p>

        {feed.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-800 bg-[#040c18] p-6 text-center text-xs text-slate-500">
            No recent dungeon activity recorded in the lookback window.
          </div>
        ) : (
          <div className="mt-4 max-h-80 space-y-2 overflow-y-auto pr-1">
            {feed.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#061120] px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono-code text-[10px] font-semibold text-cyan-300">
                    {ev.kind}
                  </span>
                  <span className="text-slate-200">{ev.summary}</span>
                </div>
                <a
                  href={`https://sepolia.etherscan.io/tx/${ev.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 font-mono-code text-[11px] text-slate-400 hover:text-cyan-300"
                >
                  #{ev.blockNumber.toString()}
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
