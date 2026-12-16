# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/) (0.x while ROInt is a research prototype on testnet).
Each release is an annotated tag `vX.Y.Z` with a GitHub Release built from its section below.

## [Unreleased]

## [0.3.1] - 2026-12-16

### Changed

- `new RointNetworkClient()` connects to `https://roint.network` by default (exported as `DEFAULT_BASE_URL`); pass a URL for another server, as before.
- Published on npm: [`@roint/sdk`](https://www.npmjs.com/package/@roint/sdk), released from GitHub with trusted publishing and provenance.
- `engines` states Node 20 or later, as the README already did.

## [0.3.0] - first public release

### Added

- Network API client: stats, nodes, smell events, leaderboard, wallets, uploads, commitments, reward epochs, and the open smell model.
- Node signature verification with WebCrypto (P-256), and node IDs from public keys.
- Peaq Agung helpers: read a node's on-chain identity, rebuild and verify reward Merkle trees, and claim tROINT through the user's own wallet.
- Runs in browsers, Node 20+, Deno, and Bun.
