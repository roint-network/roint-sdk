// Client for the public ROInt.network API, plus independent verification of node signatures.
// Runs anywhere with fetch and WebCrypto (browsers, Node 20+, Deno, Bun).

export type NodeSummary = {
  id: string;
  owner: string;
  city: string | null;
  country: string | null;
  countryCode: string | null;
  lat: number | null;
  lon: number | null;
  sensors: string[];
  air: Record<string, { score: number; ratio: number }>;
  rewardUnits: number;
  validUploads: number;
  lastSeenAt: string | null;
  online: boolean;
};

export type NetworkStats = {
  nodes: number;
  online: number;
  contributors: number;
  countries: { country: string; countryCode: string; nodes: number }[];
  readings24h: number;
  readingsTotal: number;
  validUploads24h: number;
  rewardUnitsTotal: number;
  events24h: number;
  anchors: { total: number; latest: { root: string; uploads: number; status: string; txHash: string | null; createdAt: string } | null };
  hourly: { t: string; uploads: number; valid: number }[];
  series: { sensor: string; points: { t: string; avg: number; nodes: number }[] }[];
  nodeList: NodeSummary[];
  activity: { ts: string; kind: string; nodeId: string | null; text: string; ref: string | null }[];
  checkedAt: string;
};

export type NodeDetail = {
  id: string;
  owner: string;
  board: string;
  chip: string;
  firmware: string;
  sensors: { sensor: string; pin: number }[];
  country: string | null;
  city: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  online: boolean;
  air: Record<string, { score: number; ratio: number }>;
  rewardUnits: number;
  validUploads: number;
  totalUploads: number;
  readings: { ts: string; sensor: string; gpio: number; adcRaw: number; adcPinMv: number; flag: string }[];
};

export type SmellEvent = {
  id: string;
  nodeId: string;
  sensor: string;
  startedAt: string;
  endedAt: string;
  durationS: number;
  peakRatio: number;
  meanRatio: number;
  prediction: { label: string; confidence: number; examples: number } | null;
  label: { name: string; at: string } | null;
  city: string | null;
  country: string | null;
};

export type LeaderboardRow = {
  rank: number;
  address: string;
  rewardUnits: number;
  validUploads: number;
  tier: string;
  nodes: number;
  countries: string[];
};

/** tROINT amounts in the API are integer micro-units: 1 tROINT = 1,000,000 units. */
export const REWARD_UNITS_PER_TOKEN = 1_000_000;

export type ClaimInfo = {
  enabled: boolean;
  chainId: number;
  distributor: string;
  token: string;
  epoch: { number: number; root: string; txHash: string | null } | null;
  pending: { number: number; activatesAt: string; amount: string } | null;
  /** Wei amounts as decimal strings. */
  cumulative: string;
  claimed: string;
  claimable: string;
  proof: `0x${string}`[] | null;
  balance: string;
  earned: string;
};

export type RewardEpochSummary = { number: number; root: string; total: string; wallets: number; dataHash: string; status: string; txHash: string | null; blockNumber: number | null; activatesAt: string | null; createdAt: string };
export type RewardEpoch = RewardEpochSummary & { entries: { account: string; cumulative: string }[] };
export type Paged<T> = T & { page: number; pageSize: number; total: number; pages: number };

function query(params: Record<string, string | number | undefined>): string {
  return new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)])).toString();
}

export class RointApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "RointApiError";
  }
}

/** The public ROInt network, used when no server URL is given. */
export const DEFAULT_BASE_URL = "https://roint.network";

/** Read-only client for a ROInt.network deployment: new RointNetworkClient() for roint.network, or pass another server's URL. */
export class RointNetworkClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string = DEFAULT_BASE_URL, private readonly fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)) {
    // Trailing slashes trimmed without a regex (linear time on any input).
    let end = baseUrl.length;
    while (end > 0 && baseUrl[end - 1] === "/") end--;
    this.baseUrl = baseUrl.slice(0, end);
  }

  private async get<T>(path: string): Promise<T> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, { headers: { accept: "application/json" } });
    const body = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) throw new RointApiError(response.status, body.error ?? `HTTP ${response.status}`);
    return body;
  }

  stats() {
    return this.get<NetworkStats>("/api/network/stats");
  }

  node(id: string) {
    return this.get<NodeDetail>(`/api/nodes/${encodeURIComponent(id)}`);
  }

  async nodesOwnedBy(wallet: string) {
    return (await this.get<{ nodes: NodeSummary[] }>(`/api/nodes?owner=${encodeURIComponent(wallet)}`)).nodes;
  }

  async events(nodeId?: string) {
    return (await this.get<{ events: SmellEvent[] }>(`/api/events${nodeId ? `?node=${encodeURIComponent(nodeId)}` : ""}`)).events;
  }

  async leaderboard() {
    return (await this.get<{ wallets: LeaderboardRow[] }>("/api/leaderboard")).wallets;
  }

  wallet(address: string) {
    return this.get<{ address: string; rewardUnits: number; validUploads: number; rank: number | null; tier: { name: string; next: string | null; progress: number }; days: { day: string; units: number; validUploads: number }[] }>(
      `/api/wallets/${encodeURIComponent(address)}`,
    );
  }

  model() {
    return this.get<{ examples: number; accuracy: number | null; labels: { label: string; count: number }[]; classes: string[] }>("/api/ai");
  }

  /** What `address` can claim on-chain now: cumulative total, proof, already claimed, balance (wei strings). */
  claim(address: string) {
    return this.get<ClaimInfo>(`/api/rewards/claim?address=${encodeURIComponent(address)}`);
  }

  /** Published reward roots, newest first. */
  async rewardEpochs() {
    return (await this.get<{ epochs: RewardEpochSummary[] }>("/api/rewards/epochs")).epochs;
  }

  /** The full list behind one reward root, to rebuild and check the Merkle tree. */
  rewardEpoch(number: number) {
    return this.get<RewardEpoch>(`/api/rewards/epochs/${number}`);
  }

  /** Uploads, newest first, a page at a time. */
  uploads(options: { page?: number; limit?: number; node?: string; quality?: "valid" | "flagged" } = {}) {
    return this.get<Paged<{ uploads: Record<string, unknown>[] }>>(`/api/network/uploads?${query({ page: options.page ?? 1, limit: options.limit ?? 25, node: options.node, quality: options.quality })}`);
  }

  /** On-chain commitments (Merkle batches and daily datasets), newest first, a page at a time. */
  commitments(options: { page?: number; limit?: number; kind?: "uploads" | "dataset"; status?: "confirmed" | "sent" | "queued" } = {}) {
    return this.get<Paged<{ anchors: Record<string, unknown>[]; matching: number }>>(`/api/network/anchors?${query({ page: options.page ?? 1, limit: options.limit ?? 25, kind: options.kind, status: options.status })}`);
  }

  async search(query: string) {
    return (await this.get<{ results: { id: string; owner: string; city: string | null; country: string | null; sensors: string[] }[] }>(
      `/api/search?q=${encodeURIComponent(query)}`,
    )).results;
  }
}

// --- Node signature verification -------------------------------------------

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[0-9a-fA-F]{2})*$/.test(hex)) throw new TypeError("Expected an even-length hex string.");
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Converts a DER ECDSA signature (what the firmware sends) to raw r||s for WebCrypto. */
export function derToRawSignature(der: Uint8Array): Uint8Array<ArrayBuffer> {
  let offset = 0;
  const expect = (value: number) => {
    if (der[offset++] !== value) throw new TypeError("Malformed DER signature.");
  };
  expect(0x30);
  const totalLength = der[offset++]!;
  if (totalLength + 2 !== der.length) throw new TypeError("Malformed DER signature.");
  const out = new Uint8Array(new ArrayBuffer(64));
  for (const target of [0, 32]) {
    expect(0x02);
    const length = der[offset++]!;
    let integer = der.subarray(offset, offset + length);
    offset += length;
    while (integer.length > 32 && integer[0] === 0) integer = integer.subarray(1);
    if (integer.length > 32) throw new TypeError("Malformed DER signature.");
    out.set(integer, target + 32 - integer.length);
  }
  return out;
}

/** Node ID = first 8 bytes of SHA-256(uncompressed P-256 public key), hex. */
export async function nodeIdFromPublicKey(publicKeyHex: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", hexToBytes(publicKeyHex));
  return bytesToHex(new Uint8Array(digest)).slice(0, 16);
}

/**
 * Verifies that `data` was signed by the node whose uncompressed P-256 public key is
 * `publicKeyHex`. Use it on an upload body (exact bytes) with its X-ROInt-Signature,
 * or on "roint-node-challenge:" + challenge for a hardware verification.
 */
export async function verifyNodeSignature(publicKeyHex: string, data: string | Uint8Array, signatureDerHex: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey("raw", hexToBytes(publicKeyHex), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, derToRawSignature(hexToBytes(signatureDerHex)), bytes);
  } catch {
    return false;
  }
}
