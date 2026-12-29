# 拼好矿 / TapeCrew

拼好矿（TapeCrew）是 TapeOut 生态中的开源 X Layer 项目，用于协作投票和 FAB 奖励分配。

> 一起投票，每周分 FAB。

本仓库是已经部署版本的可核验快照，包含公开合约源码和实际 DeWEB 网站的完整文件快照，方便任何人检查实现并与链上状态逐项比对。

## 仓库里有什么

- **5 份已部署合约**包括原有的 4 份 v4.2 合约和 `DirectVoteSplitter`，源码都在 `contracts/` 目录。
- **3 个 BEM 参与源码**：`BEMFabParticipation.sol`、`VerifiedFabXVoteAdapter.sol` 与 `UniversalRouterV4Adapter.sol`，没有部署，网站也不调用它们，仅作为源码保存。
- **DeWEB 网站源码**：线上网站 22 个文件的副本，版本 `v4-live22`，2026-12-29 上线。
- 首页排行榜按本周票数排名，合并同一钱包在拼好矿网站和 Fab X 官网投的票，标明来源。点开记录可逐笔查看官网直投的链上交易。
- **TapeTape 服务号**：根目录的 `tapetape-service.json`、`bot.js` 和 `icon.png`，只读查询 BEM 报价、项目票数和周期，不连接钱包，不发起交易。
- **核验材料**：`SHA256SUMS`、编译参数、公开合约地址和网站地址。
- **不包含私密运营内容**：私密配置、钱包、签名密钥、部署工具和 Keeper 运行文件均被排除。

## 项目网站

[打开拼好矿 DeWEB 网站](https://6791-2-323.tapekit.org)

网站保留原有 FAB 投票流程，并提供 FAB 与 BEM 两种参与入口。用 BEM 参与时，网站通过 Uniswap 上的 BEM/FAB 交易对换成 FAB，再投票。只有在准备进行真实钱包操作时才连接钱包；本仓库不包含任何钱包凭证。

## 参与方式

### 从拼好矿网站投票

1. 在项目网站连接钱包。
2. 选择要投入投票的 FAB 数量：
   - **没有符合条件的 TapeCode-Test1 NFT：** 钱包的参与上限为 **100 FAB**。
   - **持有符合条件的 TapeCode-Test1 NFT：** 将钱包持有的 NFT 所记录的 NAND 门数相加，再按以下公式计算：
     `参与上限 = max（总门数 × 10 FAB，100 FAB）`
   - 持有多枚符合条件的 TapeCode-Test1 NFT 时，门数可以合并计算。
3. 输入数量并在钱包中确认交易。超过适用上限的部分不计入本次参与数量。

#### 从拼好矿网站投票的计算示例

- **示例 1——没有 NFT：** 上限是 100 FAB。如果提交 150 FAB，计入上限的是 100 FAB，超出的 50 FAB 不计入。
- **示例 2——持有 NFT：** 钱包持有两枚符合条件的 TapeCode-Test1 NFT，记录门数分别为 120 和 250。总门数为 370，因此上限为 `370 × 10 = 3,700 FAB`。如果提交 4,000 FAB，其中 3,700 FAB 在上限内，另外 300 FAB 超出上限。

### 在 Fab X 官网直接投票

在 [Fab X 官网](https://fabx.tech/zh/deweb) 选择「拼好矿 · #6791」，每周自行投票。**官网直投不设额度上限**，无需持有 NFT。投票人按各自钱包当周直投票数占比，分享**官网直投对应收益的 85%**。拼好矿网站的投票额度规则不变。

从 2027 年 1 月 4 日 08:00（UTC+8）开始的投票周起，计划由 `DirectVoteSplitter` 自动分账。首次自动发放定于 2027 年 1 月 11 日 08:00（UTC+8）以后。同一钱包一周直投合计不足 1 FAB 时，自动程序不代交证明，投票人可以自己提交证明并领取。合约地址需要自行领取。

## 如何核验本快照

1. 使用 `SHA256SUMS` 比对全部文件。
2. 将原有 4 份 v4.2 合约源码与 X Layer 区块浏览器已验证的编译输入比对。`DirectVoteSplitter` 尚未向区块浏览器提交源码验证。
3. 在 X Layer（chain ID 196）核对下列合约地址。
4. 在浏览器里打开网站，等 `/sw.js` 加载网站文件后，将这 22 个文件与 `website/` 中的同名文件逐项比对。也可以从两个 X Layer 节点读取同一区块的网站文件，逐个比对 SHA-256。直接请求网址可能只拿到网关引导页。

- 原有 4 份 v4.2 合约使用 Solidity **0.8.28**，开启优化器，运行次数设为 **200**，EVM 版本为 **Paris**。
- `DirectVoteSplitter` 使用 Solidity **0.8.28**，开启优化器，运行次数设为 **200**，启用 `viaIR: true`，EVM 版本为 **Cancun**。依赖 `@openzeppelin/contracts` **5.1.0**，别名 `oz56/` 指向 `@openzeppelin/contracts` **5.6.1**。

## 公开合约

| 合约 | 地址 |
|---|---|
| GateTable | `0x3B9fa59502000B2E273bC2035B074e1953092b1A` |
| FabXAdapterV2 | `0x292D4eD6042A9DcF6dcbdC94D3446DD609084e68` |
| FabSplitterV2 | `0x1BFF69DB34db70246537B23233FE56Ed3597eC5E` |
| CircuitHolder | `0xee1c72521c270c96Cd9fB458A8806F44c7de5557` |
| DirectVoteSplitter | `0xCE8aCf9516b429673334961B1446fa1bA65c4Ac2` |

`DirectVoteSplitter` 部署交易号（十六进制，省略 `0x` 前缀）

`fe88b5c641c2d63b7d2d9ef482c65ff994025ee58e7ba32aee28012c94a2d185`

## 仓库结构

```text
contracts/   公开 Solidity 源文件
website/     当前 DeWEB 网站源码快照
bot.js       TapeTape 服务号代码，配 tapetape-service.json 和 icon.png
SHA256SUMS   本次发布的 SHA-256 文件清单
```

## 安全与范围

本版本明确排除：

- 私钥、助记词和钱包数据；
- Keeper 凭证、本地管理页面和签名工具；
- 部署密钥、私密配置和备份；
- 不属于本次核验版本的开发历史。

Solidity 文件保留各自已有的 SPDX 声明。网站素材可能具有不同来源和许可，本仓库不对外部素材授予统一许可；复用前请查看每个文件对应的声明。
