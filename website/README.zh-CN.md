# 拼好矿 TapeCrew · 严格恢复版

本目录以 `fab-bem-dual-entry-v2-upload.zip` 作为原始 DeWEB 上传基线。只保留两类变化：

- 合约地址、报价器和开源清单同步
- 原始投票卡内新增 BEM 投入框、实时 BEM/FAB 报价和 BEM 参与入口

原版 FAB 流程、三步参与说明、钱包签名说明、NFT 头像与背景联动、排行榜、周期日期、额度公式、链上信息和图表均保留。BEM 继续按钮只回到原版 FAB 投票框，不触发钱包签名或交易。

本地预览：

```text
http://127.0.0.1:4174/index.html
```

启动方式：

```bash
python3 -m http.server 4174 --directory .
```
