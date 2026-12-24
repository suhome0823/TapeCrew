# TapeCrew / 拼好矿

一起投票，每周分 FAB。没有 NFT 也能投。 / Vote together. Share FAB weekly. No NFT needed.

未来，我们希望将拼好矿的协作与分配机制拓展到 TapeOut 生态的更多应用，和矿友一起支持生态发展。

In the future, we hope to extend TapeCrew’s collaboration and reward-sharing approach to more applications across the TapeOut ecosystem and help it grow together with the community.

Reference snapshot of the existing X Layer deployment (chain ID 196).

- Contracts: v4.2, Solidity 0.8.28; individual source files retain their SPDX notices.
- Website: v4-live9, exact copy of the 16 files served by the existing DeWEB container.
- Verification: the four Solidity files are identical to their source entries in the verified compiler input (Solidity 0.8.28, optimizer runs 200, EVM Paris). The X Layer explorer contains the full verified compiler input and constructor args. See SHA256SUMS for this snapshot. No changes to the four source files or sixteen website files were made.
- The website and existing deployed contracts are not changed by this repository. Being listed on TapeGit is separate from admission to the Fab X voting registry.

## Existing public contracts

- GateTable: `0x3B9fa59502000B2E273bC2035B074e1953092b1A`
- FabXAdapterV2: `0x292D4eD6042A9DcF6dcbdC94D3446DD609084e68`
- FabSplitterV2: `0x1BFF69DB34db70246537B23233FE56Ed3597eC5E`
- CircuitHolder: `0xee1c72521c270c96Cd9fB458A8806F44c7de5557`

Website: https://6791-2-323.tapekit.org

## Scope

This snapshot intentionally excludes private configuration, local admin UI, deployment or signing tools, keeper operating files, wallets, backups, and development history. No new contract is deployed. Source-file SPDX notices are retained; this snapshot does not assert a new license for separately sourced website assets.

This is not a security audit and does not guarantee returns.
