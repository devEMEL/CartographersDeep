import { Eye, Lock, ShieldCheck, X } from "lucide-react";

interface ConfidentialityModalProps {
  open: boolean;
  onClose: () => void;
  contractAddress: string;
}

export function ConfidentialityModal({ open, onClose, contractAddress }: ConfidentialityModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="deep-panel-gold relative max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3">
          <img
            src="/CartographersDeep.jpeg"
            alt="Cartographers' Deep"
            className="h-11 w-11 rounded-lg border border-amber-400/50 object-cover"
          />
          <div>
            <h3 className="font-display text-lg font-bold text-[#F7F2E7]">FHE Confidentiality Architecture</h3>
            <p className="font-mono-code text-xs text-cyan-300">{contractAddress}</p>
          </div>
        </div>

        <div className="mt-5 space-y-4 text-sm text-slate-300">
          <div className="rounded-xl border border-cyan-500/20 bg-[#040c18] p-4">
            <h4 className="flex items-center gap-2 font-semibold text-cyan-200">
              <Lock className="h-4 w-4 text-cyan-400" />
              Why Commit-Reveal Cannot Build This
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              In Cartographers&apos; Deep, <strong className="text-slate-200">nobody</strong>—not even the contract
              deployer—knows the 25 room types or Vault location. Everything is generated via on-chain{" "}
              <code className="text-cyan-300">FHE.randEuint8(16)</code> and evaluated branch-free using{" "}
              <code className="text-cyan-300">FHE.select</code>.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-700/60 bg-[#061120] p-3.5">
              <h5 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Private State (FHE Ciphertext)
              </h5>
              <ul className="mt-2 space-y-1 text-xs text-slate-400">
                <li>• 25 room rolls &amp; Vault index (contract-only)</li>
                <li>• Per-room loot remaining flag (contract-only)</li>
                <li>• Room types (granted via FHE.allow on enter or redeem)</li>
                <li>• Your Health (3 HP), Pack, &amp; Survey clues</li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-700/60 bg-[#061120] p-3.5">
              <h5 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                <Eye className="h-3.5 w-3.5" />
                Public Signals (Intentional)
              </h5>
              <ul className="mt-2 space-y-1 text-xs text-slate-400">
                <li>• Footprints: who stepped in which room</li>
                <li>• ERC-6909 balances, fragment prices &amp; trades</li>
                <li>• Exit haul total &amp; Vault claim (KMS proof)</li>
                <li>• Honest caveat: no encrypted user inputs in MVP</li>
              </ul>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Permits are <strong className="text-slate-200">never requested on page load</strong>—you only sign an
            EIP-712 Zama permit when you click <em>Decrypt My State</em>. Exiting runs Zama&apos;s two-step public
            decryption (<code className="text-cyan-300">makePubliclyDecryptable</code> +{" "}
            <code className="text-cyan-300">FHE.checkSignatures</code>) so Relics are minted strictly from KMS-proven
            cleartexts.
          </p>
        </div>
      </div>
    </div>
  );
}
