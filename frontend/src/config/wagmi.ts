import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  coinbaseWallet,
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  rainbowWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { sepolia as sepoliaFhe } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { createConfig, fallback, http } from "wagmi";
import { sepolia } from "wagmi/chains";

const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || "cartographers-deep-sepolia";

const connectors = connectorsForWallets(
  [
    {
      groupName: "Recommended",
      wallets: [metaMaskWallet, rabbyWallet, rainbowWallet, coinbaseWallet, injectedWallet],
    },
  ],
  {
    appName: "Cartographers' Deep",
    projectId,
  },
);

const sepoliaRpcUrl = import.meta.env.VITE_SEPOLIA_RPC_URL;

export const wagmiConfig = createConfig({
  chains: [sepolia],
  connectors,
  transports: {
    [sepolia.id]: sepoliaRpcUrl
      ? fallback([http(sepoliaRpcUrl), http("https://ethereum-sepolia-rpc.publicnode.com"), http()])
      : fallback([http("https://ethereum-sepolia-rpc.publicnode.com"), http()]),
  },
});

export const zamaConfig = createZamaConfig({
  chains: [sepoliaFhe],
  wagmiConfig,
  relayers: {
    [sepoliaFhe.id]: web(),
  },
});
