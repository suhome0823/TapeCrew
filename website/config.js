// 全站只有这里要改。名字、地址、开关都在这一个文件里。
window.SITE = {
  name: 'TapeCrew · 拼好矿',

  // live 为 false 时，搜 NFT、看投入上限、实时预计都能用，投票按钮写着还没开放。
  // 合约部署好以后：填下面两个地址，把 live 改成 true，只换这一个文件。
  // 还没上榜的时候，页面自己会写投票还没开放；上了榜、绑好编号，自动变成能投。
  live: true,
  // 源码在区块浏览器上验证通过以后才改成 true，和 live 分开。没验证前，页脚写「合约上线后公开源码」
  source: true,
  splitter: '0x1BFF69DB34db70246537B23233FE56Ed3597eC5E',   // 分钱合约（FabSplitterV2）；运营钱包和生态钱包的地址由它读出来
  adapter: '0x292D4eD6042A9DcF6dcbdC94D3446DD609084e68',    // 名单合约（FabXAdapterV2）；保管电路 NFT 的合约地址由它读出来

  // demo 只给预览用：排行榜和钱包换成标明「示例」的数字。上传的版本必须是 false。
  demo: false,

  // 下面是链上已经有的地址，一般不用动
  chainId: 196,
  rpc: ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'],
  fab: '0x72f349b1eee7833b26f8c81a8410775a4e231ed2',
  bem: '0x60e62efa9405d6873c5deabd4e6cc91c25363952',
  bemQuoter: '0x8928074ca1b241d8ec02815881c1af11e8bc5219',
  // 站内把 BEM 换成 FAB：Uniswap 官方部署在 X Layer 上的兑换合约（Universal Router 2.1.2）和授权合约（Permit2），用的是 BEM/FAB 0.9% 那个池子
  bemRouter: '0x1cd182C94fcF42277B80DBB9060F88024809E61E',
  bemPermit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
  bemPool: { fee: 9000, spacing: 180 },
  bemSlip: 1,           // 最多接受比报价少换到百分之几，再少就不成交
  bemWarn: 3,           // 一笔比小额兑换少换到超过百分之几，确认框里用黄条提醒
  bemImpact: 15,        // 超过百分之几就不让换，提示分几次
  nft: '0x0e91460d6823c711643e650a9a4c0cc21de41614',
  fabx: '0x07baf08da509ebae6c34136c2eef38c64bc608c7',    // Fab X 的投票合约
  mining: '0x4f6a2312d80753bdafd35ddb1bf4bb14c43f8265',  // Fab X 的产出合约，每秒产出从这里读
  explorer: 'https://web3.okx.com/explorer/x-layer/address/',   // 区块浏览器，点地址查账用，后面接地址
  // 官方元数据：后面接编号，里面有头像的地址
  meta: 'https://nft.taperelay.com/tct1/1ac12328e579f247b66594163f0fcd833d08c3d15304f4ea4c7237c5390ad1a8/',
  // 首屏固定的两枚，永远排最前；上限对比用的两枚（最小和最大）。这四张图随网站一起放，后面是它的底色
  pins: [43, 815],
  shown: [8888, 6182],
  pics: { 43: ['43.webp', '#a0221e'], 815: ['815.webp', '#19355a'], 8888: ['8888.webp', '#fa5b6d'], 6182: ['6182.webp', '#a1cafd'] },

  // 规则。以合约为准，改这里不会改合约；合约上线以后，页面用从合约读到的数
  perGate: 10,          // 每个门的投入上限是多少 FAB：100 门 1,000，938 门 9,380，几枚相加
  baseCap: 100,         // 没有 NFT 的钱包，投入上限是多少 FAB
  noticeDays: 14,       // 分红规则要改，提前多少天在链上公布。要和合约一致
  crewCut: 90, opsCut: 5, ecoCut: 5, // 每周收益怎么分，百分比：矿友、项目运营、生态支持

  // 本周奖池 = 每秒产出 × 15% × 已经过去的秒数，和 Fab X 官网同一个算法
  poolShare: 0.15,
  poolFrom: 1797825788, // 投票池开始累计的时间，只影响第一周（2026-12-21 04:03:08 UTC）
  minVotes: 20000,      // 全榜不到 2 万票，Fab X 那周不发
  // 连不上链时用的数，页面会写明是哪天的
  snapshot: { rate: 0.08333333, votes: 86889, at: '2026-12-22T06:07:44Z' }
};
