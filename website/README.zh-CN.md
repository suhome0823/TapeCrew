# 拼好矿 TapeCrew · 网站源码

这里是线上网站 https://6791-2-323.tapekit.org 的 21 个文件，版本 `v4-live20-bem`，2026-12-28 上线。

- **FAB 投票**：填数量，在钱包里确认。
- **BEM 投票**：在同一张投票卡里填 BEM，网站通过 Uniswap 上的 BEM/FAB 交易对换成 FAB，再投票。授权、兑换和投票都在你自己的钱包里确认。

`SHA256SUMS` 列出这个文件夹里各文件的哈希，可以拿来和线上比对。
`QA-REPORT.md` 和 `MANIFEST.json` 是更早版本留下的记录，里面说的「BEM 按钮不触发交易」已经不适用于当前版本。

本地预览：

```bash
python3 -m http.server 4174 --directory .
```
