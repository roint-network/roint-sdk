# @roint/sdk

[![npm](https://img.shields.io/npm/v/@roint/sdk)](https://www.npmjs.com/package/@roint/sdk)
[![licence](https://img.shields.io/npm/l/@roint/sdk)](LICENSE)

TypeScript SDK for [ROInt.network](https://github.com/roint-network), the open network of
community-built electronic noses on Peaq.

- **Network API client.** Live stats, nodes, smell events, leaderboard, wallets, and the open smell model.
- **Node signature verification.** Check any node's signed data yourself, with WebCrypto. No trust in the server needed.
- **Peaq helpers.** The deployed contracts on Agung: read a node's on-chain identity, rebuild and verify reward Merkle trees, and claim tROINT through the user's own wallet.

Works in browsers, Node 20+, Deno, and Bun.

## Install

```bash
npm install @roint/sdk
```

Package: [npmjs.com/package/@roint/sdk](https://www.npmjs.com/package/@roint/sdk) · Python: [`pip install roint`](https://pypi.org/project/roint/) ([roint-sdk-python](https://github.com/roint-network/roint-sdk-python))

## Network API

```ts
import { RointNetworkClient, REWARD_UNITS_PER_TOKEN } from "@roint/sdk";

const roint = new RointNetworkClient(); // https://roint.network; pass a URL for another server

const stats = await roint.stats();
console.log(`${stats.online}/${stats.nodes} nodes online in ${stats.countries.length} countries`);

const node = await roint.node(stats.nodeList[0].id);
console.log(node.city, node.air, node.readings.at(-1));

const [top] = await roint.leaderboard();
console.log(top.address, top.rewardUnits / REWARD_UNITS_PER_TOKEN, "tROINT", top.tier);

const events = await roint.events(node.id); // smell events with AI prediction or owner label
const model = await roint.model();          // training labels and leave-one-out accuracy
```

Methods: `stats()`, `node(id)`, `nodesOwnedBy(wallet)`, `events(nodeId?)`, `leaderboard()`,
`wallet(address)`, `model()`, `search(query)`, `uploads({ page, node, quality })`,
`commitments({ page, kind, status })`, `claim(address)`, `rewardEpochs()`, `rewardEpoch(n)`. Errors throw `RointApiError` with the HTTP status.

## Verify a node's data

Every node signs its uploads with a P-256 key generated on the chip. Given the node's public
key, you can verify an upload body (exact bytes) and its `X-ROInt-Signature`:

```ts
import { nodeIdFromPublicKey, verifyNodeSignature } from "@roint/sdk";

const ok = await verifyNodeSignature(publicKeyHex, uploadBody, signatureHex);
const id = await nodeIdFromPublicKey(publicKeyHex); // must equal the node ID
```

Hardware verification uses the same check on `"roint-node-challenge:" + challenge`.

## Peaq Agung contracts

`AGUNG_CONTRACTS` holds the deployed addresses (chain 9990):

| Contract | Address |
|---|---|
| NodeRegistry | `0x90C38b1B6E66509A0236397E8410A25A738086a1` |
| ROIntToken (tROINT) | `0xCe757B064F383A91d6edAaf1c8B62F96A29e9121` |
| RewardDistributor | `0x8fFdb08474c084B65f5ecFA38f6a7E96DfC051BE` |

```ts
import { AGUNG_CONTRACTS, createAgungPublicClient, readNode, readClaimState } from "@roint/sdk";

const chain = createAgungPublicClient();
const node = await readNode(chain, "302babc01a8f7d64"); // { qx, qy, owner, registeredAt, transferNonce, revoked } or null
const state = await readClaimState(chain, "0x…");        // active root, claimed so far, tROINT balance
```

### Verify a reward root yourself

Once a day the network publishes every wallet's total earned tROINT as one Merkle root. Rebuild
it from the public list and compare with the chain:

```ts
import { buildRewardTree, RointNetworkClient } from "@roint/sdk";

const roint = new RointNetworkClient("https://roint.network");
const epoch = await roint.rewardEpoch(1);
const tree = buildRewardTree(epoch.entries.map((e) => ({ account: e.account, cumulative: BigInt(e.cumulative) })));
console.log(tree.root === epoch.root); // and === RewardDistributor.activeEpoch().root once active
```

Leaves are OpenZeppelin `StandardMerkleTree` leaves, so `@openzeppelin/merkle-tree` gives the same root.

### Claim tROINT

```ts
import { claimRewards, createAgungWalletClient, RointNetworkClient } from "@roint/sdk";

const info = await new RointNetworkClient("https://roint.network").claim(account);
if (info.proof && BigInt(info.claimable) > 0n) {
  const wallet = createAgungWalletClient(window.ethereum);
  const hash = await claimRewards(wallet, { account, cumulative: BigInt(info.cumulative), proof: info.proof });
}
```

The SDK never asks for private keys; wallet actions go through an injected EIP-1193 provider.
Anyone may submit a claim for any account; the tokens always go to the account in the proof.

## Develop

```sh
npm ci
npm test
npm run build
```

## Contributing

Issues and pull requests are welcome. Read the [contributing guide](https://github.com/roint-network/.github/blob/main/CONTRIBUTING.md)
(branches, versions, CI) and the [code of conduct](https://github.com/roint-network/.github/blob/main/CODE_OF_CONDUCT.md). Report
vulnerabilities privately as described in [SECURITY.md](https://github.com/roint-network/.github/blob/main/SECURITY.md), never in a public issue.
Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Licence

Apache-2.0 (see [LICENSE](LICENSE)).
