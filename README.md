# TapeCrew

TapeCrew (拼好矿) is an open-source X Layer project for collaborative FAB voting and reward-sharing in the TapeOut ecosystem.

> Vote together. Share FAB weekly.

This repository is a verifiable snapshot of the deployed implementation. It contains the public contract sources and the exact DeWEB website files used by the project, so the implementation can be inspected and checked against the chain.

## What this repository contains

- **Five deployed contracts** include the four v4.2 contracts and `DirectVoteSplitter`. Their source files are in `contracts/`.
- **Three BEM integration sources**: BEMFabParticipation, VerifiedFabXVoteAdapter and UniversalRouterV4Adapter are not deployed and the website does not call them; these files are source-only.
- **The DeWEB site**: a copy of the 22 files served by the live site, version `v4-live22`, online since 2026-12-29.
- The homepage leaderboard ranks wallets by votes cast this week. It combines votes from TapeCrew and the Fab X website, labels each source and links to every direct vote on the block explorer.
- **TapeTape service account**: `tapetape-service.json`, `bot.js` and `icon.png` in the root. It only reads the BEM quote, the project votes and the cycle. It never connects a wallet or sends a transaction.
- **Verification material**: `SHA256SUMS`, compiler settings, public contract addresses and the deployed website link.
- **No private operations**: private configuration, wallets, signing keys, deployment helpers and Keeper operating files are intentionally excluded.

## Public website

[Open the TapeCrew / 拼好矿 DeWEB site](https://6791-2-323.tapekit.org)

The site contains both FAB participation and a BEM-to-FAB participation entry while preserving the original FAB voting flow. A BEM entry is swapped to FAB through the BEM/FAB pool on Uniswap and then voted. Connect a wallet only when you intend to inspect or use a live wallet action; this repository itself never contains wallet credentials.

## How to participate

### Vote on the TapeCrew website

1. Connect a wallet on the project website.
2. Choose the amount of FAB to vote:
   - **Without a TapeCode-Test1 NFT:** up to **100 FAB** counts toward the wallet’s participation cap.
   - **With TapeCode-Test1 NFTs:** add the recorded NAND gates of the NFTs held by the wallet, then calculate:
     `Participation cap = max(total NAND gates × 10 FAB, 100 FAB)`
   - Gate counts from multiple TapeCode-Test1 NFTs are added together.
3. Enter the amount and confirm the wallet transaction. Any amount above the applicable cap is outside the counted participation amount.

#### Examples for the TapeCrew website

- **Example 1 — no NFT:** the cap is 100 FAB. If the wallet submits 150 FAB, the counted amount is 100 FAB and the remaining 50 FAB is above the cap.
- **Example 2 — NFTs:** a wallet holds two TapeCode-Test1 NFTs recorded as 120 and 250 NAND gates. Total gates are 370, so the cap is `370 × 10 = 3,700 FAB`. A 4,000-FAB submission has 3,700 FAB within the cap and 300 FAB above it.

### Vote directly on the Fab X website

On the [Fab X website](https://fabx.tech/en/deweb), select **TapeCrew · #6791** and vote each week. **Direct votes have no cap** and require no NFT. Voters share **85% of the rewards from direct votes** in proportion to the number of direct votes each wallet casts that week. The cap on the TapeCrew website stays the same.

`DirectVoteSplitter` is scheduled to handle payouts automatically starting with the voting week that begins on 4 January 2027 at 08:00 (UTC+8). The first automatic payout is scheduled for 11 January 2027 after 08:00 (UTC+8). If a wallet votes less than 1 FAB directly in a week, the automated service does not submit its proof. The voter can submit it and claim the reward. Smart contracts must claim their own rewards.

## How to verify the snapshot

1. Compare every file with `SHA256SUMS`.
2. Compare the four v4.2 sources with the verified compiler inputs on the X Layer explorer. The source for `DirectVoteSplitter` has not yet been submitted for explorer verification.
3. Check the contract addresses below on X Layer (chain ID 196).
4. Compare the 22 site files in `website/` with the files loaded by your browser after the service worker (`/sw.js`) starts. For a byte-by-byte check, read the files from two X Layer nodes at the same block and compare their SHA-256 hashes. A direct HTTP request can return the gateway page.

- The four v4.2 contracts use Solidity **0.8.28**, the optimizer with **200 runs** and EVM **Paris**.
- `DirectVoteSplitter` uses Solidity **0.8.28**, the optimizer with **200 runs**, `viaIR: true` and EVM **Cancun**. It imports `@openzeppelin/contracts` **5.1.0**. The `oz56/` alias resolves to `@openzeppelin/contracts` **5.6.1**.

## Public contracts

| Contract | Address |
|---|---|
| GateTable | `0x3B9fa59502000B2E273bC2035B074e1953092b1A` |
| FabXAdapterV2 | `0x292D4eD6042A9DcF6dcbdC94D3446DD609084e68` |
| FabSplitterV2 | `0x1BFF69DB34db70246537B23233FE56Ed3597eC5E` |
| CircuitHolder | `0xee1c72521c270c96Cd9fB458A8806F44c7de5557` |
| DirectVoteSplitter | `0xCE8aCf9516b429673334961B1446fa1bA65c4Ac2` |

Deployment transaction for `DirectVoteSplitter` (hex, without the `0x` prefix)

`fe88b5c641c2d63b7d2d9ef482c65ff994025ee58e7ba32aee28012c94a2d185`

## Repository layout

```text
contracts/   Public Solidity sources
website/     The current DeWEB website source snapshot
bot.js       TapeTape service account code, with tapetape-service.json and icon.png
SHA256SUMS   SHA-256 manifest for this release
```

## Security and scope

This release intentionally excludes:

- private keys, seed phrases and wallet data;
- Keeper credentials, local admin pages and signing tools;
- deployment secrets, private configuration and backups;
- development history that is not part of this verified release.

The Solidity files retain their existing SPDX notices. Website assets may have separate provenance and licensing; this repository does not grant a blanket license for separately sourced assets. Please inspect the notice attached to each file before reuse.
