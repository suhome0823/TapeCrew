# Strict restoration QA

## Baseline and scope

Baseline archive `fab-bem-dual-entry-v2-upload.zip` remains the source baseline.

The final source keeps the baseline files and the existing accepted FAB/BEM layout work. The current targeted fixes are limited to live BEM quote encoding and gate examples.

Shared source changes are `app.js`, `config.js`, `index.html`, `style.css`, and `lang.js`. The BEM entry is the intentional new file `bem-entry.js`.

The original FAB vote card, three-step participation copy, multi-step wallet-signature explanation, NFT avatar and hero-color linkage, leaderboard renderer, chain information, chart assets, bilingual copy, and contract source inventory remain present.

## Live quote verification

The quote call uses the deployed quoter `0x8928074ca1b241d8ec02815881c1af11e8bc5219` with the original ABI payload. The fixed payload preserves the original hexadecimal `0x100` parameter and parses the first ABI word as FAB with 8 decimals.

Both configured RPC endpoints returned non-empty `eth_call` results for both test inputs.

| Input | `rpc.xlayer.tech` raw result | `xlayerrpc.okx.com` raw result | Page result |
|---|---:|---:|---:|
| 2 BEM | 125.0494198 FAB | 125.0494198 FAB | 125.05 FAB |
| 100 BEM | 6,140.39536082 FAB | 6,140.39536082 FAB | 6,140.4 FAB |

The page shows a loading state while reading, a live rate after success, and an explicit unavailable message after all RPC attempts fail. Empty input is treated as an input state and shows the validation message.

## Gate copy

The public explanation is exactly `每个门按 10 FAB 计算；100 个门 = 1,000 FAB；154 个门 = 1,540 FAB；多个 NFT 的门数可以合并。`.

The visible TapeCode-Test1 examples use 100 gates and 938 gates. No 10-gate or 50-gate example remains.

## User-path QA

### FAB path

Desktop and 390px mobile both passed the following read-only path.

- Opened the home page and read the current on-chain vote total and cycle closing date.
- Viewed the NFT reel and allowance comparison. The page exposed the fixed NFT cards, the no-NFT 100 FAB allowance, and the gate formulas.
- Selected the FAB tab and entered 100 FAB. The vote amount, live total, unit, automatic re-vote switch, and disabled unavailable button remained aligned.
- Read the three participation steps and the wallet-signature count explanation.
- Confirmed the vote button stayed disabled in the unavailable state. No wallet connection, signature, upload, or transaction was started.

### BEM path

Desktop and 390px mobile both passed the following read-only path.

- Switched to the BEM tab and entered 2 BEM. The page showed 125.05 FAB and `1 BEM ≈ 62.52 FAB`.
- Entered 100 BEM. The page showed 6,140.4 FAB and `1 BEM ≈ 61.4 FAB`.
- Cleared the field. The validation message appeared and the quote was not presented as a normal successful value.
- Checked the allowance, NFT, cycle, and participation sections.
- Clicked Continue. The page returned to the original FAB field, with no dialog and no wallet request.

## Regression checks

| Check | Result |
|---|---|
| `node --check` on every JavaScript file | PASS |
| 320px, 390px, 768px, and 1280px | PASS |
| Horizontal overflow at target widths | PASS, document width equaled viewport width |
| Participation tabs centered | PASS |
| Vote-card labels, values, units, switch, and buttons aligned | PASS |
| Desktop NFT reel parallel to vote card | PASS |
| Mobile NFT and vote card single-column layout | PASS |
| NFT avatar and hero-color linkage | PASS, hero color changed from #9f221e to #18355a when moving from #43 to #815 |
| Leaderboard rows | PASS, rows 1 through 10 remain visible in the empty state |
| Complete NFT inventory | PASS |
| Complete contract and source inventory | PASS |
| Chinese and English toggle | PASS |
| Three-step flow and multi-step signature explanation | PASS |
| BEM quote for 2 and 100 BEM | PASS, real RPC responses shown above |
| ZIP integrity, Manifest, and SHA256 | PASS after rebuild |
| Wallet signing, upload, and transaction | NOT RUN by design |

## Preview

`http://127.0.0.1:4174/index.html`
