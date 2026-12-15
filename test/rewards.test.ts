import assert from "node:assert/strict";
import test from "node:test";
import { buildRewardTree, rewardLeaf, verifyRewardProof } from "../src/index.js";

test("matches the leaf and root the network and contracts use (reference values from ethers)", () => {
  assert.equal(rewardLeaf("0x1111111111111111111111111111111111111111", 10n ** 18n), "0xb38ec842db1cd54e5e5ce48491f1a404551e9726ebda349d0478e189e0996dd4");
  const tree = buildRewardTree([
    { account: "0xdfAeC4F07E5d89612464d74Babf88ddE216D4738", cumulative: 2n * 10n ** 18n },
    { account: "0x1111111111111111111111111111111111111111", cumulative: 10n ** 18n },
  ]);
  assert.equal(tree.root, "0x146bc965522d6aa9df0ba9caa5049e18e6c7360fe27d2c6f829850937ae36cc0");
});

test("every proof verifies; wrong accounts and amounts don't", () => {
  const accounts = Array.from({ length: 5 }, (_, i) => `0x${(i + 1).toString(16).padStart(40, "b")}`);
  const tree = buildRewardTree(accounts.map((account, i) => ({ account, cumulative: BigInt(i + 1) })));
  for (const entry of tree.entries) assert.ok(verifyRewardProof(tree.root, entry.account, entry.cumulative, tree.proof(entry.account)!));
  assert.equal(verifyRewardProof(tree.root, accounts[0]!, 99n, tree.proof(accounts[0]!)!), false);
  assert.equal(tree.proof("0x000000000000000000000000000000000000dEaD"), null);
});
