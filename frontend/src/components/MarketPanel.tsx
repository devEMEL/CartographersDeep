import { Coins, Flame, KeyRound, ScrollText, ShoppingBag, Tag, XCircle } from "lucide-react";
import { useState } from "react";
import { GRID_SIZE, computeFragmentId, decodeFragmentId, roomLabel, shortAddress } from "../lib/dungeon";

export interface MarketListing {
  id: bigint;
  seller: `0x${string}`;
  tokenId: bigint;
  amount: bigint;
  pricePerUnit: bigint;
  active: boolean;
}

interface MarketPanelProps {
  epoch: bigint;
  epochEnded: boolean;
  userAddress?: `0x${string}`;
  listings: MarketListing[];
  fragmentBalances: Record<number, bigint>;
  energyBalance: bigint;
  isBusy: boolean;
  onList: (tokenId: bigint, amount: bigint, pricePerUnit: bigint) => void;
  onBuy: (listingId: bigint, amount: bigint) => void;
  onCancel: (listingId: bigint) => void;
  onRedeem: (room: number) => void;
}

export function MarketPanel({
  epoch,
  epochEnded,
  userAddress,
  listings,
  fragmentBalances,
  energyBalance,
  isBusy,
  onList,
  onBuy,
  onCancel,
  onRedeem,
}: MarketPanelProps) {
  const ownedRooms = Array.from({ length: GRID_SIZE }, (_, r) => r).filter(
    (r) => (fragmentBalances[r] ?? 0n) > 0n,
  );

  const [listRoom, setListRoom] = useState<number>(ownedRooms[0] ?? 0);
  const [listAmount, setListAmount] = useState("1");
  const [listPrice, setListPrice] = useState("10");
  const [buyAmounts, setBuyAmounts] = useState<Record<string, string>>({});

  const selectedListRoom = ownedRooms.includes(listRoom) ? listRoom : (ownedRooms[0] ?? 0);
  const maxListAmount = fragmentBalances[selectedListRoom] ?? 0n;

  const currentEpochListings = listings.filter((l) => {
    const decoded = decodeFragmentId(l.tokenId);
    return decoded && decoded.epoch === epoch;
  });

  const handleListSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (epoch === 0n || maxListAmount === 0n) return;
    const amt = BigInt(Math.max(1, Number(listAmount) || 1));
    const price = BigInt(Math.max(1, Number(listPrice) || 1));
    const tokenId = computeFragmentId(epoch, selectedListRoom);
    onList(tokenId, amt > maxListAmount ? maxListAmount : amt, price);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left: My Map Fragments + Create Listing */}
      <div className="deep-panel rounded-2xl p-5 lg:col-span-5">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#F7F2E7]">
          <ScrollText className="h-4 w-4 text-amber-400" />
          Your Map Fragments (Epoch {epoch.toString()})
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          Redeem a fragment to burn it for private FHE read access, or escrow fragments for Energy.
        </p>

        {ownedRooms.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-800 bg-[#040c18] p-4 text-center text-xs text-slate-500">
            You hold no Map Fragments in Epoch {epoch.toString()}. Enter a room and mint 2 fragments, or buy one from
            the orderbook.
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-2">
              {ownedRooms.map((room) => {
                const bal = fragmentBalances[room] ?? 0n;
                return (
                  <div
                    key={room}
                    className="flex items-center justify-between rounded-xl border border-slate-700/70 bg-[#061120] px-3 py-2.5"
                  >
                    <div>
                      <span className="text-xs font-semibold text-slate-200">{roomLabel(room)}</span>
                      <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 font-mono-code text-[11px] text-amber-300">
                        x{bal.toString()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRedeem(room)}
                      disabled={isBusy || epochEnded}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
                    >
                      <KeyRound className="h-3 w-3" />
                      Redeem 1
                    </button>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleListSubmit}
              className="mt-5 rounded-xl border border-amber-500/25 bg-[#050f1d] p-4 space-y-3"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                <Tag className="h-3.5 w-3.5" />
                List Fragments for Sale
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400">Room</label>
                  <select
                    value={selectedListRoom}
                    onChange={(e) => setListRoom(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100"
                  >
                    {ownedRooms.map((r) => (
                      <option key={r} value={r}>
                        Room {r} ({(fragmentBalances[r] ?? 0n).toString()})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400">Amount</label>
                  <input
                    type="number"
                    min={1}
                    max={Number(maxListAmount)}
                    value={listAmount}
                    onChange={(e) => setListAmount(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono-code text-xs text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400">Price (E)</label>
                  <input
                    type="number"
                    min={1}
                    value={listPrice}
                    onChange={(e) => setListPrice(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono-code text-xs text-slate-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy || epochEnded || maxListAmount === 0n}
                className="w-full rounded-xl border border-amber-400/50 bg-amber-500/20 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30 disabled:opacity-40"
              >
                Escrow &amp; List Fragment
              </button>
            </form>
          </>
        )}
      </div>

      {/* Right: Active Marketplace Listings */}
      <div className="deep-panel rounded-2xl p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#F7F2E7]">
              <ShoppingBag className="h-4 w-4 text-cyan-400" />
              Fragment Orderbook
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Internal ERC-6909 escrow · 95% Energy to seller, 5% Energy burned.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/25 bg-cyan-950/40 px-2.5 py-1 text-xs text-cyan-200">
            <Flame className="h-3.5 w-3.5 text-cyan-400" />
            Your Energy: <strong className="font-mono-code">{energyBalance.toString()}</strong>
          </span>
        </div>

        {currentEpochListings.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-800 bg-[#040c18] p-8 text-center text-xs text-slate-500">
            No active fragment listings for Epoch {epoch.toString()} yet.
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {currentEpochListings.map((l) => {
              const decoded = decodeFragmentId(l.tokenId);
              const isSeller = userAddress && l.seller.toLowerCase() === userAddress.toLowerCase();
              const buyQtyStr = buyAmounts[l.id.toString()] ?? "1";
              const buyQty = BigInt(Math.max(1, Math.min(Number(l.amount), Number(buyQtyStr) || 1)));
              const totalCost = buyQty * l.pricePerUnit;
              const feeBurn = (totalCost * 500n) / 10000n;

              return (
                <div
                  key={l.id.toString()}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/70 bg-[#061120] p-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-[#F7F2E7]">
                        {decoded ? roomLabel(decoded.room) : `Token #${l.tokenId.toString()}`}
                      </span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 font-mono-code text-[11px] text-slate-300">
                        {l.amount.toString()} avail
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-xs text-slate-400">
                      <span>Seller: {shortAddress(l.seller)}</span>
                      <span className="inline-flex items-center gap-1 font-mono-code text-cyan-300">
                        <Coins className="h-3 w-3" />
                        {l.pricePerUnit.toString()} E / frag
                      </span>
                    </div>
                  </div>

                  {isSeller ? (
                    <button
                      type="button"
                      onClick={() => onCancel(l.id)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Listing
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={Number(l.amount)}
                        value={buyQtyStr}
                        onChange={(e) =>
                          setBuyAmounts((prev) => ({
                            ...prev,
                            [l.id.toString()]: e.target.value,
                          }))
                        }
                        className="w-14 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-center font-mono-code text-xs text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => onBuy(l.id, buyQty)}
                        disabled={isBusy || epochEnded || energyBalance < totalCost}
                        className="rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                        title={`Total: ${totalCost.toString()} Energy (${feeBurn.toString()} burned)`}
                      >
                        Buy ({totalCost.toString()} E)
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
