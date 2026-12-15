import {
  concat,
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  encodeAbiParameters,
  getAddress,
  http,
  keccak256,
  parseAbi,
  type Address,
  type Account,
  type Chain,
  type EIP1193Provider,
  type Hex,
  type PublicClient,
  type Transport,
  type WalletClient,
} from "viem";

export const peaqAgung: Chain = defineChain({
  id: 9990,
  name: "Peaq Agung Testnet",
  network: "peaq-agung",
  nativeCurrency: { name: "AGUNG", symbol: "AGUNG", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://wss-async-agung.peaq.xyz"] },
  },
  blockExplorers: {
    default: {
      name: "Agung Subscan",
      url: "https://agung-testnet.subscan.io",
    },
  },
  testnet: true,
});

/** The ROInt contracts deployed on Peaq Agung (see roint-contracts/deployments/9990.json). */
export const AGUNG_CONTRACTS = {
  nodeRegistry: "0x90C38b1B6E66509A0236397E8410A25A738086a1",
  token: "0xCe757B064F383A91d6edAaf1c8B62F96A29e9121", // gitleaks:allow (public contract address)
  rewardDistributor: "0x8fFdb08474c084B65f5ecFA38f6a7E96DfC051BE",
} as const satisfies Record<string, Address>;

export const NODE_REGISTRY_ABI = parseAbi([
  "struct Node { bytes32 qx; bytes32 qy; address owner; uint64 registeredAt; uint64 transferNonce; bool revoked; }",
  "function getNode(bytes8 nodeId) view returns (Node)",
  "function ownerOf(bytes8 nodeId) view returns (address)",
  "function nodeIdOf(bytes32 qx, bytes32 qy) pure returns (bytes8)",
  "event NodeRegistered(bytes8 indexed nodeId, address indexed owner, bytes32 qx, bytes32 qy, bytes32 challenge)",
  "event NodeTransferred(bytes8 indexed nodeId, address indexed from, address indexed to, uint64 nonce)",
  "event NodeRevoked(bytes8 indexed nodeId, bool revoked)",
]);

export const ROINT_TOKEN_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function cap() view returns (uint256)",
]);

export const REWARD_DISTRIBUTOR_ABI = parseAbi([
  "struct Epoch { uint64 number; uint64 activatesAt; bytes32 root; uint256 total; bytes32 dataHash; }",
  "function activeEpoch() view returns (Epoch)",
  "function pendingEpoch() view returns (Epoch)",
  "function claimed(address account) view returns (uint256)",
  "function totalClaimed() view returns (uint256)",
  "function paused() view returns (bool)",
  "function claim(address account, uint256 cumulative, bytes32[] proof) returns (uint256)",
  "event RootPublished(uint64 indexed number, bytes32 root, uint256 total, bytes32 dataHash, uint64 activatesAt)",
  "event Claimed(address indexed account, uint64 indexed epoch, uint256 amount, uint256 cumulative)",
]);

export type AgungPublicClient = PublicClient<Transport, Chain>;
export type AgungWalletClient = WalletClient<Transport, Chain, Account | undefined>;

export function createAgungPublicClient(rpcUrl = peaqAgung.rpcUrls.default.http[0]): AgungPublicClient {
  return createPublicClient({ chain: peaqAgung, transport: http(rpcUrl) });
}

/** A wallet client backed by an injected EIP-1193 provider (e.g. MetaMask). The SDK never handles private keys. */
export function createAgungWalletClient(provider: EIP1193Provider): AgungWalletClient {
  return createWalletClient({ chain: peaqAgung, transport: custom(provider) });
}

// --- Node registry ------------------------------------------------------------

export type RegisteredNode = { qx: Hex; qy: Hex; owner: Address; registeredAt: bigint; transferNonce: bigint; revoked: boolean };

/** A node's on-chain identity, or null if it isn't registered. `nodeId` is the 16-hex node ID. */
export async function readNode(client: AgungPublicClient, nodeId: string, registry: Address = AGUNG_CONTRACTS.nodeRegistry): Promise<RegisteredNode | null> {
  if (!/^(0x)?[0-9a-fA-F]{16}$/.test(nodeId)) throw new TypeError("Node IDs are 16 hex characters.");
  const node = await client.readContract({ address: registry, abi: NODE_REGISTRY_ABI, functionName: "getNode", args: [`0x${nodeId.replace(/^0x/, "")}`] });
  return node.owner === "0x0000000000000000000000000000000000000000" ? null : node;
}

// --- Rewards (cumulative Merkle claims) ---------------------------------------

/** Off-chain reward units are micro-tROINT; the token has 18 decimals. */
export const UNIT_TO_WEI = 10n ** 12n;

/** OpenZeppelin StandardMerkleTree leaf: keccak256(bytes.concat(keccak256(abi.encode(account, cumulative)))). */
export function rewardLeaf(account: string, cumulative: bigint): Hex {
  return keccak256(keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [getAddress(account), cumulative])));
}

function hashPair(a: Hex, b: Hex): Hex {
  return BigInt(a) < BigInt(b) ? keccak256(concat([a, b])) : keccak256(concat([b, a]));
}

export type RewardEntry = { account: string; cumulative: bigint };

/**
 * Rebuilds a published reward tree from its list (/api/rewards/epochs/<n>), exactly as the
 * network does: entries sorted by address, zero totals left out, sorted-pair hashing.
 */
export function buildRewardTree(input: RewardEntry[]) {
  const entries = input
    .filter((entry) => entry.cumulative > 0n)
    .map((entry) => ({ account: getAddress(entry.account), cumulative: entry.cumulative }))
    .sort((a, b) => (a.account.toLowerCase() < b.account.toLowerCase() ? -1 : 1));
  const layers: Hex[][] = [entries.map((entry) => rewardLeaf(entry.account, entry.cumulative))];
  while (layers.at(-1)!.length > 1) {
    const prev = layers.at(-1)!;
    const next: Hex[] = [];
    for (let i = 0; i < prev.length; i += 2) next.push(i + 1 < prev.length ? hashPair(prev[i]!, prev[i + 1]!) : prev[i]!);
    layers.push(next);
  }
  const root = (layers.at(-1)?.[0] ?? `0x${"0".repeat(64)}`) as Hex;
  const proof = (account: string): Hex[] | null => {
    let index = entries.findIndex((entry) => entry.account.toLowerCase() === account.toLowerCase());
    if (index < 0) return null;
    const out: Hex[] = [];
    for (let level = 0; level < layers.length - 1; level += 1) {
      const sibling = index ^ 1;
      if (sibling < layers[level]!.length) out.push(layers[level]![sibling]!);
      index >>= 1;
    }
    return out;
  };
  return { entries, root, total: entries.reduce((sum, entry) => sum + entry.cumulative, 0n), proof };
}

export function verifyRewardProof(root: Hex, account: string, cumulative: bigint, proof: Hex[]): boolean {
  return proof.reduce((hash, sibling) => hashPair(hash, sibling), rewardLeaf(account, cumulative)) === root;
}

export type ClaimState = { epoch: bigint; root: Hex; claimed: bigint; balance: bigint };

/** The distributor's active root, what `account` already claimed, and its tROINT balance. */
export async function readClaimState(client: AgungPublicClient, account: Address, contracts = AGUNG_CONTRACTS): Promise<ClaimState> {
  const [active, claimed, balance] = await Promise.all([
    client.readContract({ address: contracts.rewardDistributor, abi: REWARD_DISTRIBUTOR_ABI, functionName: "activeEpoch" }),
    client.readContract({ address: contracts.rewardDistributor, abi: REWARD_DISTRIBUTOR_ABI, functionName: "claimed", args: [account] }),
    client.readContract({ address: contracts.token, abi: ROINT_TOKEN_ABI, functionName: "balanceOf", args: [account] }),
  ]);
  return { epoch: active.number, root: active.root, claimed, balance };
}

/**
 * Sends a claim from the connected wallet. Get `cumulative` and `proof` from
 * RointNetworkClient.claim(account), or rebuild them with buildRewardTree. Returns the tx hash.
 */
export async function claimRewards(
  wallet: AgungWalletClient,
  claim: { account: Address; cumulative: bigint; proof: Hex[] },
  distributor: Address = AGUNG_CONTRACTS.rewardDistributor,
): Promise<Hex> {
  const [from] = wallet.account ? [wallet.account.address] : await wallet.getAddresses();
  if (!from) throw new Error("Connect a wallet first.");
  return wallet.writeContract({ account: from, chain: peaqAgung, address: distributor, abi: REWARD_DISTRIBUTOR_ABI, functionName: "claim", args: [claim.account, claim.cumulative, claim.proof] });
}

export * from "./network.js";
