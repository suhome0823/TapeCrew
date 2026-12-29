# TapeCrew · Website source

These are the 22 files served at https://6791-2-323.tapekit.org, version `v4-live21`, online since 2026-12-28.

- **FAB voting**: enter an amount and confirm it in your wallet.
- **BEM voting**: enter BEM in the same vote card. The site swaps it to FAB through the BEM/FAB pool on Uniswap and then votes. You confirm the approval, the swap and the vote in your own wallet.
- The homepage leaderboard ranks wallets by votes cast this week. It combines votes from TapeCrew and the Fab X website, labels each source and links to every direct vote on the block explorer.

Use `SHA256SUMS` to check the 22 site files. Inspect the files loaded by your browser after the service worker (`/sw.js`) starts, or read them from two X Layer nodes at the same block. A direct HTTP request can return the gateway page.
`QA-REPORT.md` and `MANIFEST.json` are records of an earlier version. Their statement that the BEM button never starts a transaction no longer applies.

Local preview:

```bash
python3 -m http.server 4174 --directory .
```
