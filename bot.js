const RPC = 'https://rpc.xlayer.tech';
const SITE = 'https://6791-2-323.tapekit.org/';
const FABX = 'https://fabx.tech/zh/deweb';
const TAPEGIT = 'https://tapegit.com/repo.html?r=3.2.505';
const APP_ID = 20;
const WEEK = 604800;
const FABX_CONTRACT = '0x07baf08da509ebae6c34136c2eef38c64bc608c7';
const BEM = '0x60e62efa9405d6873c5deabd4e6cc91c25363952';
const FAB = '0x72f349b1eee7833b26f8c81a8410775a4e231ed2';
const QUOTER = '0x8928074ca1b241d8ec02815881c1af11e8bc5219';
const TAPE_REPO = '0x37ee211ccab107ada576cbf2605b9372c2bec6a7';
const ADAPTER = '0x292D4eD6042A9DcF6dcbdC94D3446DD609084e68';  // 拼好矿自己的合约：名单
const SPLITTER = '0x1BFF69DB34db70246537B23233FE56Ed3597eC5E'; // 拼好矿自己的合约：分配
const POOL_FEE = 9000;     // BEM/FAB 池子收 0.9%，和主网站 config.js 的 bemPool 一样。这里是十进制
const POOL_SPACING = 180;
const TIMEOUT = 8000;      // 平台一次处理最多 60 秒，一次网络请求最多等 55 秒，所以自己先掐断
const LAG = 600;           // 节点比现在慢 10 分钟以上，就当没读到

const selector = { votes: 'c6e36a32' };

function word(value) {
  const n = typeof value === 'bigint' ? value : BigInt(value);
  return n.toString(16).padStart(64, '0');
}

function callData(sig, args = []) {
  const staticArgs = args.map(word).join('');
  return `0x${sig}${staticArgs}`;
}

function words(hex) {
  if (typeof hex !== 'string' || !hex.startsWith('0x')) throw new Error('bad rpc result');
  const body = hex.slice(2);
  if (!body.length || body.length % 64) throw new Error('bad rpc words');
  return Array.from({ length: body.length / 64 }, (_, i) => BigInt(`0x${body.slice(i * 64, i * 64 + 64)}`));
}

function formatFab(raw) {
  const value = Number(raw) / 1e8;
  return Number.isFinite(value) ? value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) : '—';
}

// 北京时间，例如 2026/12/28 11:01。自己算，不靠运行环境有没有中文时间格式
function formatTime(ts) {
  return new Date((Number(ts) + 28800) * 1000).toISOString().slice(0, 16).replace('T', ' ').replaceAll('-', '/');
}

function cycleFor(ts) {
  const week = Math.floor((Number(ts) + 259200) / WEEK);
  const start = week * WEEK - 259200;
  const end = start + WEEK;
  return { week, start, end };
}

function safeText(text) {
  return String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function helpText() {
  return '我可以帮你只读查看：\n• 周期：当前投票周期起止时间\n• 票数：拼好矿当前链上票数\n• 报价：BEM 按实时报价约可换多少 FAB\n• 合约：FAB、BEM、Fab X 投票合约与开源仓库\n\n我不会连接钱包、代签名、投票或替你操作资金。';
}

function buttons() {
  return [[
    { label: '当前周期', data: 'cycle' },
    { label: '项目票数', data: 'board' },
  ], [
    { label: 'BEM/FAB 报价', data: 'quote' },
    { label: '合约与源码', data: 'contracts' },
  ], [{ label: '打开拼好矿', url: SITE }]];
}

function card(title, text, extra = {}) {
  return { title, text, ...extra };
}

async function rpc(fetchFn, method, params) {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(TIMEOUT) : undefined;
  const response = await fetchFn(RPC, {
    method: 'POST', ...(signal && { signal }),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
  });
  if (!response || !response.ok) throw new Error('rpc http');
  const body = await response.json();
  if (body.error) throw new Error(body.error.message || 'rpc error');
  return body.result;
}

async function latestTimestamp(fetchFn) {
  const block = await rpc(fetchFn, 'eth_getBlockByNumber', ['latest', false]);
  return Number(BigInt(block.timestamp));
}

// now 是平台给的毫秒时间，只用来看节点有没有落后；周期一律按区块时间算
async function liveCycle(fetchFn, now = null) {
  const ts = await latestTimestamp(fetchFn);
  if (now && Math.abs(now / 1000 - ts) > LAG) throw new Error(`节点时间差了 ${Math.round(now / 1000 - ts)} 秒`);
  return { ...cycleFor(ts), now: ts, readAt: ts };
}

async function votesOf(fetchFn, week) {
  return words(await rpc(fetchFn, 'eth_call', [{ to: FABX_CONTRACT, data: callData(selector.votes, [week, APP_ID]) }, 'latest']))[0];
}

// 两个请求一起发，节点卡住时不会一个等完再等一个。刚好换周、猜错了是哪一周，才再读一次
async function liveBoard(fetchFn, now = null) {
  const guess = cycleFor((now || Date.now()) / 1000).week;
  const [cycle, votes] = await Promise.all([liveCycle(fetchFn, now), votesOf(fetchFn, guess)]);
  return { ...cycle, votes: cycle.week === guess ? votes : await votesOf(fetchFn, cycle.week) };
}

// 和主网站 bem-swap.js 的 asking() 同一套参数。最后两个数：hookData 从第 256 字节开始，长度 0
function quoterData(bemRaw) {
  return `0xaa9d21cb${[32, BigInt(BEM), BigInt(FAB), POOL_FEE, POOL_SPACING, 0, 1, bemRaw, 256, 0].map(word).join('')}`;
}

async function liveQuote(fetchFn, bemAmount) {
  const amount = Number(bemAmount);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: '请输入大于 0 的 BEM 数量。' };
  const rawIn = BigInt(Math.round(amount * 1e8));
  const rawOut = await rpc(fetchFn, 'eth_call', [{ to: QUOTER, data: quoterData(rawIn) }, 'latest']);
  const out = words(rawOut)[0];
  if (!out) throw new Error('报价是 0');
  return { ok: true, bem: amount, fab: Number(out) / 1e8, rate: Number(out) / 1e8 / amount };
}

function unavailable(kind, key, error) {
  console.log('读不到', kind, error?.message);
  return card('暂时无法读取', `这次没有读到${kind}的最新链上数据，不要把旧数字当成当前状态。\n\n请稍后再点一次，或者发「${WORDS[key][0]}」。`, {
    buttons: [[{ label: `再读${WORDS[key][0]}`, data: key }], [{ label: '打开 Fab X', url: FABX }, { label: '打开拼好矿', url: SITE }]],
  });
}

function cycleCard(cycle) {
  return card('拼好矿 · 当前投票周期', `周期起止：${formatTime(cycle.start)} – ${formatTime(cycle.end)}（UTC+8）\n链上读取：${formatTime(cycle.readAt)}（UTC+8）`, { buttons: buttons() });
}

function boardCard(board) {
  return card('拼好矿 · 链上票数', `本周总票数：${formatFab(board.votes)} FAB${board.votes ? '' : '（本周还没有人投）'}\n项目：拼好矿 · #6791\nApp ID：${APP_ID}\n链上读取：${formatTime(board.readAt)}（UTC+8）\n\n包括在拼好矿和在 Fab X 官网投给这个项目的票。`, { buttons: buttons() });
}

function quoteCard(quote, readAt) {
  if (!quote.ok) return card('BEM / FAB 报价', quote.reason, { buttons: buttons() });
  return card('BEM / FAB 实时报价', `1 BEM ≈ ${quote.fab.toLocaleString('zh-CN', { maximumFractionDigits: 4 })} FAB\n链上读取：${formatTime(readAt)}（UTC+8）\n\n已扣掉池子 0.9% 的手续费。一次换得越多，单价越低，以拼好矿页面兑换时显示的为准。`, { buttons: buttons() });
}

function contractsCard() {
  return card('合约与开源信息', `主网站：${SITE}\nTapeGit 源码：${TAPEGIT}\n\n拼好矿名单合约：${ADAPTER}\n拼好矿分配合约：${SPLITTER}\n\nFAB Token：${FAB}\nBEM Token：${BEM}\nFab X 投票合约：${FABX_CONTRACT}\nTapeGit 仓库：${TAPE_REPO}\n\n所有链接只读打开，不会要求你在服务号里签名。`, { buttons: [[{ label: '打开源码', url: TAPEGIT }, { label: '打开主网站', url: SITE }]] });
}

// 每个按钮上的字都要能直接打出来：老版本的 TapeTape 点不了按钮
const WORDS = {
  help: ['帮助', '开始', '菜单', '你好', 'help', 'hi', 'hello'],
  cycle: ['周期', '当前周期', '时间', '再读周期'],
  board: ['票数', '项目票数', '榜单', '查看榜单', '排行榜', '再读票数', 'rank'],
  quote: ['报价', 'bem/fab 报价', 'bem/fab报价', 'bem', 'fab', 'bem/fab', '汇率', '价格', '再读报价'],
  contracts: ['合约', '合约与源码', '源码', '打开源码', '地址', 'source'],
  site: ['官网', '打开拼好矿', '打开主网站', '网站', '网址', '链接'],
  fabx: ['fab x', 'fabx', '打开 fab x'],
};
const KEYS = new Map(Object.entries(WORDS).flatMap(([key, list]) => [[key, key], ...list.map((w) => [w, key])]));

async function replyFor(data, fetchFn = globalThis.fetch, now = null) {
  const text = safeText(data), key = text ? KEYS.get(text) : 'help';
  if (key === 'help') return card('拼好矿助手', '这是 TapeOut 生态里的只读服务号。\n\n查看周期、项目票数、BEM/FAB 实时报价和开源信息。', { buttons: buttons() });
  if (key === 'cycle') { try { return cycleCard(await liveCycle(fetchFn, now)); } catch (e) { return unavailable('当前周期', key, e); } }
  if (key === 'board') { try { return boardCard(await liveBoard(fetchFn, now)); } catch (e) { return unavailable('项目票数', key, e); } }
  if (key === 'quote') {
    try {
      const [cycle, quote] = await Promise.all([liveCycle(fetchFn, now), liveQuote(fetchFn, 1)]);
      return quoteCard(quote, cycle.readAt);
    } catch (e) { return unavailable('BEM/FAB 报价', key, e); }
  }
  if (key === 'contracts') return contractsCard();
  if (key === 'site' || key === 'fabx') return card('打开链接', urlFor(key), { buttons: [[{ label: key === 'site' ? '打开拼好矿' : '打开 Fab X', url: urlFor(key) }]] });
  return card('没听懂这句话', helpText(), { buttons: buttons() });
}

function urlFor(data) {
  return new Map([['site', SITE], ['fabx', FABX], ['repo', TAPEGIT]]).get(data) || null;
}

export { APP_ID, FAB, FABX_CONTRACT, SITE, TAPE_REPO, boardCard, buttons, callData, cycleFor, contractsCard, formatFab, helpText, liveBoard, liveCycle, liveQuote, quoterData, replyFor, rpc, safeText, urlFor, words };

export default {
  async onFriend(b, { user }) {
    b.reply(card('拼好矿助手', `你好，${String(user?.name || '朋友').slice(0, 30)}！\n\n我可以只读查询拼好矿的周期、项目票数、BEM/FAB报价和开源信息。`, { buttons: buttons() }));
  },
  async onText(b, { text, now }) { b.reply(await replyFor(text, globalThis.fetch, now)); },
  async onButton(b, { data, now }) { b.reply(await replyFor(data, globalThis.fetch, now)); },
};
