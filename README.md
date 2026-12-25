# TapeCrew

TapeCrew (拼好矿) is an open-source X Layer project for collaborative FAB voting and reward-sharing in the TapeOut ecosystem.

> Vote together. Share FAB weekly. No NFT is required by the project’s voting design.

This repository is a verifiable snapshot of the deployed implementation. It contains the public contract sources and the exact DeWEB website files used by the project, so the implementation can be inspected and checked against the chain.

## What this repository contains

- **Four public contracts**: the v4.2 contract sources used by the project.
- **The DeWEB site**: an exact copy of the 16 files served by the existing container.
- **Verification material**: `SHA256SUMS`, compiler settings, public contract addresses and the deployed website link.
- **No private operations**: private configuration, wallets, signing keys, deployment helpers and Keeper operating files are intentionally excluded.

## Important status boundary

Publishing this repository on TapeGit does not mean that the project has been admitted to the Fab X voting registry. It also does not prove that a reward has been paid or that automatic distribution is currently running. Those are separate, live on-chain states and should be checked independently.

The existing deployed contracts and website are not changed by this repository. This snapshot does not deploy a new contract, change the voting rules or guarantee any return.

## Public website

[Open the TapeCrew / 拼好矿 DeWEB site](https://6791-2-323.tapekit.org)

The site explains the project’s intended voting flow, reward-sharing model, NFT-capacity rules and withdrawal boundary. Connect a wallet only when you intend to inspect or use a live wallet action; this repository itself never contains wallet credentials.

## How to verify the snapshot

1. Compare every file with `SHA256SUMS`.
2. Compare the four Solidity sources with the verified compiler input on the X Layer explorer.
3. Check the contract addresses below on X Layer (chain ID 196).
4. Open the website and compare its source files with the `website/` directory.

The verified compiler settings for the four Solidity sources are Solidity **0.8.28**, optimizer runs **200**, EVM **Paris**.

## Public contracts

| Contract | Address |
|---|---|
| GateTable | `0x3B9fa59502000B2E273bC2035B074e1953092b1A` |
| FabXAdapterV2 | `0x292D4eD6042A9DcF6dcbdC94D3446DD609084e68` |
| FabSplitterV2 | `0x1BFF69DB34db70246537B23233FE56Ed3597eC5E` |
| CircuitHolder | `0xee1c72521c270c96Cd9fB458A8806F44c7de5557` |

## Repository layout

```text
contracts/   Public Solidity sources
website/     The 16-file DeWEB website snapshot
SHA256SUMS   SHA-256 manifest for this release
```

## Security and scope

This release intentionally excludes:

- private keys, seed phrases and wallet data;
- Keeper credentials, local admin pages and signing tools;
- deployment secrets, private configuration and backups;
- development history that is not part of this verified release.

The Solidity files retain their existing SPDX notices. Website assets may have separate provenance and licensing; this repository does not grant a blanket license for separately sourced assets. Please inspect the notice attached to each file before reuse.

This is an open-source implementation snapshot, not a security audit or an investment promise.
