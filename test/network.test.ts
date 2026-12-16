import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { DEFAULT_BASE_URL, nodeIdFromPublicKey, RointApiError, RointNetworkClient, verifyNodeSignature } from "../src/index.js";

function device() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, "base64url"), Buffer.from(jwk.y!, "base64url")]).toString("hex");
  return { pub, signHex: (data: string) => sign("sha256", Buffer.from(data), { key: privateKey, dsaEncoding: "der" }).toString("hex") };
}

test("verifies a firmware-style DER signature with WebCrypto", async () => {
  const node = device();
  const body = '{"node_id":"x","seq":1}';
  assert.equal(await verifyNodeSignature(node.pub, body, node.signHex(body)), true);
  assert.equal(await verifyNodeSignature(node.pub, body + " ", node.signHex(body)), false);
  assert.equal(await verifyNodeSignature(device().pub, body, node.signHex(body)), false);
  assert.equal(await verifyNodeSignature(node.pub, body, "3006020101020101"), false);
});

test("node ID matches the firmware's definition", async () => {
  const node = device();
  const expected = createHash("sha256").update(Buffer.from(node.pub, "hex")).digest("hex").slice(0, 16);
  assert.equal(await nodeIdFromPublicKey(node.pub), expected);
});

test("client builds URLs and surfaces API errors", async () => {
  const calls: string[] = [];
  const fake = (async (url: string) => {
    calls.push(url);
    if (url.endsWith("/api/leaderboard")) return new Response(JSON.stringify({ wallets: [{ rank: 1 }] }));
    return new Response(JSON.stringify({ error: "Node not found." }), { status: 404 });
  }) as typeof fetch;
  const client = new RointNetworkClient("https://example.org/", fake);
  assert.equal((await client.leaderboard())[0]?.rank, 1);
  await assert.rejects(() => client.node("abc"), (error: unknown) => error instanceof RointApiError && error.status === 404);
  assert.deepEqual(calls, ["https://example.org/api/leaderboard", "https://example.org/api/nodes/abc"]);
});

test("the client talks to roint.network unless given another server", async () => {
  const urls: string[] = [];
  const fakeFetch = (async (url: string) => {
    urls.push(url);
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  await new RointNetworkClient(undefined, fakeFetch).stats();
  await new RointNetworkClient("http://localhost:3000///", fakeFetch).stats();
  assert.equal(DEFAULT_BASE_URL, "https://roint.network");
  assert.ok(urls[0]!.startsWith("https://roint.network/"), urls[0]);
  assert.ok(urls[1]!.startsWith("http://localhost:3000/"), urls[1]);
  assert.ok(!urls[1]!.startsWith("http://localhost:3000//"), urls[1]);
});
