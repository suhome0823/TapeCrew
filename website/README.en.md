# TapeCrew · Website source

These are the 21 files served at https://6791-2-323.tapekit.org, version `v4-live20-bem`, online since 2026-12-28.

- **FAB voting**: enter an amount and confirm it in your wallet.
- **BEM voting**: enter BEM in the same vote card. The site swaps it to FAB through the BEM/FAB pool on Uniswap and then votes. You confirm the approval, the swap and the vote in your own wallet.

`SHA256SUMS` lists the hashes of the files in this folder, so you can compare them with the live site.
`QA-REPORT.md` and `MANIFEST.json` are records of an earlier version. Their statement that the BEM button never starts a transaction no longer applies.

Local preview:

```bash
python3 -m http.server 4174 --directory .
```
