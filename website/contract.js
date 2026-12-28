// 用户网站和合约打交道的地方全在这里：FabSplitterV2、FabXAdapterV2、每人一个的 VoterAccount。
// 合约改了函数，只改这个文件（和 chain.js 里的函数编号）。后台另外要的在 admin/office.js。
window.Contract = (() => {
  const C = window.SITE, H = window.Chain, D = window.NFT_DATA, WEEK = 604800, DAY = 86400, { one, read, send, lens, addr, toFab } = H;
  const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
  const range = (n, step) => Array.from({ length: Math.ceil(n / step) }, (_, k) => [k * step, Math.min(n, (k + 1) * step)]);
  // 一批一批来，别把公共节点打爆
  async function pooled(items, n, fn) { const out = []; for (const part of chunk(items, n)) out.push(...await Promise.all(part.map(fn))); return out; }
  // 部署后不会变的数只读一次
  let fixed;
  const wiring = () => (fixed ||= (async () => {
    const [genesis, days, holder, payee, source] = await Promise.all([one(C.splitter, 'genesis()').then(Number), one(C.splitter, 'NOTICE()').then(x => Number(x) / DAY), ...[[C.adapter, 'holder()'], [C.adapter, 'payee()'], [C.splitter, 'source()']].map(x => one(...x).then(addr))]);
    const [account, old] = await Promise.all(['account()', 'oldAccount()'].map(f => one(holder, f).then(addr)));
    C.noticeDays = days;
    // pair：config.js 里填的两个地址是不是一套
    return { genesis, holder, account, old, pair: payee === C.splitter.toLowerCase() && source === C.adapter.toLowerCase() };
  })().catch(e => { fixed = null; throw e; }));

  // 分红规则：百分比、每门上限、没有 NFT 的上限。合约里比例以万分之一计，运营拿剩下的
  const toRule = w => { const crew = Number(w[1]) / 100, eco = Number(w[2]) / 100; return { from: Number(w[0]), crew, ops: (1e4 - Number(w[1]) - Number(w[2])) / 100, eco, perGate: toFab(w[3]), baseCap: toFab(w[4]) }; };
  // 新 NFT 合约的名字是别人写的：只留普通字，最多 30 个，页面上只当文字放。读不到就写地址
  async function nameOf(nft) {
    const bare = `${nft.slice(0, 6)}…${nft.slice(-4)}`;
    try {
      const [, n, ...d] = await read(nft, 'name()'), hex = d.map(x => x.toString(16).padStart(64, '0')).join('').slice(0, Math.min(Number(n), 200) * 2);
      const name = new TextDecoder().decode(Uint8Array.from(hex.match(/../g) || [], x => parseInt(x, 16)));
      return name.replace(/[^\p{L}\p{N} ._#-]/gu, '').trim().slice(0, 30) || bare;
    } catch { return bare; }
  }
  // 现在的规则，和公布了还没生效的下一条（没有就是 null）。页面上的比例和上限都用这里读到的
  async function rules() {
    const w = await read(C.splitter, 'announced()'), present = toRule(w.slice(1, 6)); if (!w[0]) return { present, rule: null };
    const next = toRule(w.slice(6, 11)), nft = w[11] ? addr(w[11]) : '';
    return { present, rule: { at: Number(w[0]), next, diff: ['crew', 'ops', 'eco', 'perGate', 'baseCap'].filter(k => next[k] !== present[k]).map(k => [k, present[k], next[k]]), nft, table: nft ? addr(w[12]) : '', name: nft ? await nameOf(nft) : '' } };
  }
  const apply = r => { C.crewCut = r.crew; C.opsCut = r.ops; C.ecoCut = r.eco; C.perGate = r.perGate; C.baseCap = r.baseCap; };
  // 收款钱包能换，每次都重读
  const payees = async () => { const [ops, eco] = await Promise.all(['ops()', 'eco()'].map(f => one(C.splitter, f).then(addr))); return { ops, eco }; };

  // 投入上限：门数那个数和固定的数，取大的，和合约一样
  const capFor = gates => Math.max(gates * C.perGate, C.baseCap);

  // Fab X 的第几周：周一 00:00 UTC 换周，和它合约里的 weekOf 一样
  const weekAt = t => Math.floor((t + 259200) / WEEK), weekEnd = t => (weekAt(t) + 1) * WEEK - 259200;
  // Fab X 这一周的投票池，和官网同一个算法。没上线也能读
  async function pool(app) {
    const t = await H.now(), week = weekAt(t); let old = false;
    // 这几个只用来估算。读不出来就标一下，别的照常
    const soft = (p, v) => p.catch(() => { old = true; return v; });
    const [w, rate, ours] = await Promise.all([soft(read(C.fabx, 'weeksData(uint256)', week), [0n, 0n]), soft(one(C.mining, 'currentRate()'), 0n), app == null ? 0n : soft(one(C.fabx, 'votes(uint256,uint256)', week, app), 0n)]);
    return { t, week, start: week * WEEK - 259200, rate: toFab(rate), reward: toFab(w[1]), all: toFab(w[0]), ours: toFab(ours), old };
  }
  // 项目方最早哪天能退出，0 是没有预告。预告到期后 14 天不用就作废；再过 150 天还有一次 14 天，是给 Fab X 停摆时用的，提前 28 天就开始提醒
  const leaveAt = (at, t) => !at ? 0 : t < at + 14 * DAY ? at : t >= at + 122 * DAY && t < at + 164 * DAY ? at + 150 * DAY : 0;

  // 现在投的票，收益进不进我们的合约。合约说不进，或者读榜单失败，都当不进；节点没回应不算
  const no = v => e => { if (H.reverted(e)) return v; throw e; };
  const flowing = () => one(C.adapter, 'active()').then(x => !!x, no(false));
  // Fab X 自己的开关。关着的时候谁都投不了我们，已经投的照算，本金照取。active() 不看这个
  const paused = app => one(C.fabx, 'off(uint256)', app).then(x => !!x, no(false));
  // Fab X 把我们的奖励打给谁：now 是这周的，先看这周定下的，没有就看榜单上写的；next 是榜单上写的，以后几周按它
  const payTo = async (week, app) => {
    const [w, l] = await Promise.all([one(C.fabx, 'weeklyRecipient(uint256,uint256)', week, app), H.rpc('eth_call', [{ to: C.fabx, data: '0x61acc37e' + Number(app).toString(16).padStart(64, '0') }, 'latest'])]), next = addr(H.words(l)[2]);
    return { now: w ? addr(w) : next, next };
  };

  // 两边都要的：现在是第几周、上榜没有、收益进不进得来、项目方要不要退出
  async function base() {
    const { genesis, holder, account, old: older, pair } = await wiring();
    const [{ present, rule }, bound, app, at, since] = await Promise.all([rules(), one(C.adapter, 'bound()'), one(C.adapter, 'appId()'), one(holder, 'exitAt()').then(Number), one(holder, 'since()').then(Number)]);
    // 保管合约交回过电路 NFT，就是已经退出了
    const [P, back, active, off] = await Promise.all([pool(bound ? app : null), since ? false : one(holder, 'works(address)', account).then(x => !!x), bound ? flowing() : true, bound ? paused(app) : false]);
    const pay = bound && (at || !active) ? await payTo(P.week, app) : {}, us = C.splitter.toLowerCase();
    // direct：这周和以后的奖励都直接打进分钱合约，这时取回电路 NFT 不影响收益，不用提醒
    const started = P.t >= genesis, direct = pay.now === us && pay.next === us, leave = leaveAt(at, P.t), exitAt = direct ? 0 : leave, gone = back && !(bound && active);
    // shaky：这周之内项目方就能取走电路 NFT，那这周投的票可能分不到收益
    // unproven：奖励是打到我们自己的账户，只是还没证明能用
    apply(present);
    return { ...P, present, rule, genesis, started, E: started ? Math.floor((P.t - genesis) / WEEK) : 0, bound: !!bound, app: Number(app), exitAt, shaky: !!leave && !gone && pay.now !== us && leave < P.start + WEEK, gone, back, direct, active, off, pair, payee: pay.now || '', unproven: !active && !!since && [account, older].includes(pay.now) };
  }

  // 一个钱包里现在有哪几枚。NFT 合约没有列表，就让节点把 10,000 个编号过一遍，一次几百毫秒
  async function owned(who) {
    if (!await one(C.nft, 'balanceOf(address)', who)) return [];
    const parts = await Promise.all(range(10000, 2500).map(([a, b]) => lens('Owned', C.nft, who, a + 1, b + 1)));
    return parts.flat().map(Number).map(id => ({ id, gates: D.gates(id) })).filter(n => n.gates).sort((a, b) => b.gates - a.gates || a.id - b.id);
  }

  // 排行榜：每个参与者的小账户里存了多少。前 100 名再找出这周算在他名下、门数最多的那枚当头像
  async function board(E = 0) {
    const n = Number(await one(C.adapter, 'walletCount()'));
    const rows = (await pooled(range(n, 200), 4, ([a, b]) => lens('Board', C.adapter, C.fabx, a, b))).flat(), out = [];
    for (let i = 0; i < rows.length; i += 2) if (rows[i + 1]) out.push({ who: addr(rows[i]), fab: toFab(rows[i + 1]), id: 0 });
    out.sort((a, b) => b.fab - a.fab);
    const top = out.slice(0, 100);
    if (top.length) try {
      const best = top.map(() => 0);
      for (const w of await Promise.all(range(10000, 2500).map(([a, b]) => lens('Faces', C.splitter, E, top.map(x => x.who), a + 1, b + 1))))
        top.forEach((x, k) => { if (Number(w[2 * k + 1]) > best[k]) { best[k] = Number(w[2 * k + 1]); x.id = Number(w[2 * k]); } });
    } catch { /* 没有头像就用色块 */ }
    return out;
  }

  // 合约没上线时，连钱包只看得到自己的 NFT
  async function visitor(me) {
    const [nfts, w] = await Promise.all([owned(me).catch(() => null), one(C.fab, 'balanceOf(address)', me)]);
    return { me, live: false, nfts: nfts || [], noNft: !nfts, wallet: toFab(w) };
  }

  async function user(me) {
    if (!C.live) return visitor(me);
    const sp = C.splitter;
    // 先读和本金有关的：小账户、存了多少、能取多少。只有这几个读不出来才算失败，别的读不出来，取回照样能用
    const a = await one(C.adapter, 'accountOf(address)', me), acct = a ? addr(a) : null;
    let blind = false;
    const [stake, free, auto, bye] = acct ? await Promise.all([one(C.fabx, 'stake(address)', acct), one(C.fabx, 'withdrawable(address)', acct), one(acct, 'autoVote()').catch(() => { blind = true; return 1n; }), one(acct, 'leaving()').catch(() => 0n)]) : [0n, 0n, 1n, 0n];
    // bad：有数没读出来，不能让他照着错的数投票
    // 自动续投的开关没读出来也算：不能拿猜的值去比、去投
    let bad = blind; const soft = (p, v) => p.catch(() => { bad = true; return v; });
    const [B, wallet, list] = await Promise.all([soft(base(), null), soft(one(C.fab, 'balanceOf(address)', me), 0n), soft(owned(me), null)]);
    // 钱包里的 BEM 只给「用 BEM 参与」用，读不到不影响投 FAB
    const bemRaw = await one(C.bem, 'balanceOf(address)', me).catch(() => null);
    const t = B ? B.t : Date.now() / 1000, week = weekAt(t), nfts = list || [], mine = BigInt(me), core = { me, live: true, acct, wallet: toFab(wallet), bemRaw, stake: toFab(stake), free: toFab(free), freeRaw: free, auto: !!auto, leaving: !!bye, noNft: !list };
    const used = acct ? await soft(one(acct, 'usedIn(uint256)', week), 0n) : 0n;
    if (!B) return { t, week, start: week * WEEK - 259200, genesis: 0, E: 0, started: true, bound: true, active: true, ...core, used: toFab(used), nfts: nfts.map(n => ({ ...n, noted: true })), capNow: 0, weeks: [], bad: true };
    const { E, started } = B, from = Math.max(0, E - 52);
    // 每枚这周、下周算在谁名下。这周还没算给任何人的，记一下这周就算他的
    const [had, first, at, w] = await Promise.all([soft(one(sp, 'gatesAt(address,uint256)', me, E), 0n), soft(one(sp, 'firstOpen()').then(Number), 0),
      soft(Promise.all(chunk(nfts.map(n => n.id), 300).map(l => lens('Holders', sp, E, l))).then(x => x.flat()), null),
      acct && started && E > from ? soft(lens('Weeks', sp, me, from, E), []) : []]);
    nfts.forEach((n, k) => { n.free = !!at && !at[2 * k]; n.noted = !at || at[2 * k + 1] === mine; n.now = !!at && at[2 * k] === mine; });
    // 还没算给任何人的，记一下这周就算他的，先加上门数。和合约一样取大的：门数 × 10 和没有 NFT 的 100，不相加
    const more = nfts.reduce((s, n) => s + (n.free || !started ? n.gates : 0), 0), capNow = Math.max(C.baseCap, ((started ? Number(had) : 0) + more) * C.perGate);
    const weeks = [];
    for (let e = E - 1; e >= from && w.length; e--) {
      const [votes, counted, due, , paid, got, reward] = w.slice((e - from) * 7);
      // wait：那周的钱还没结算；none：结算过了，那周没有收入
      if (votes) weeks.push({ e, votes: toFab(votes), counted: toFab(counted), paid: toFab(got), due: paid ? 0 : toFab(due), wait: !reward && e >= first, none: !reward && e < first });
    }
    return { ...B, ...core, used: toFab(used), nfts, capNow, weeks, bad };
  }

  // 结算完看钱到了没有。没到就停下，不让人再白签一笔。节点可能慢几秒，多看几次
  async function arrived(e) {
    for (let i = 0; i < 4; i++) {
      if (i) await new Promise(f => setTimeout(f, 1500));
      const [r, first] = await Promise.all([one(C.splitter, 'rewardOf(uint256)', e), one(C.splitter, 'firstOpen()').then(Number)]);
      if (r) return;
      if (first > e) throw Object.assign(new Error('none'), { say: window.T('eNothing'), close: true, plain: true });
    }
    throw Object.assign(new Error('late'), { say: window.T('eNotYet'), close: true, plain: true });
  }

  // ---- 会动钱的一笔（兑换、存钱投票、一次确认），做没做成照链上的数认 ----
  const halt = (k, ...x) => Object.assign(new Error(k), { say: window.T(k, ...x), close: true, plain: true });
  const EDGE = 120, WAITS = 8; // 离换周不到 2 分钟不让签；认结果时隔 1.5 秒看一次，看 8 次
  // 离换周太近的不签：票会算进新的一周，锁的时间就和页面写的不一样
  const edge = t => { if (weekAt(t + EDGE) !== weekAt(t)) throw halt('eEdge'); };
  // 认一笔做没做成，看的是只有这一笔会动的数，不看余额：余额会被别的转账、分红搅乱
  // 兑换：给 Uniswap 的第二道授权被用掉这么多（Permit2 记着剩多少、哪天到期）。投票：给投票账户的 FAB 授权被用掉这么多
  // 同一个块上读：几个数才对得上，不会一个新一个旧
  const MAX = 1n << 159n, ALL = (1n << 160n) - 1n, PERMIT = 'allowance(address,address,address)', DUE = 'allowance(address,address)';
  async function facts(k, b) {
    const at = async (...a) => { const v = await H.oneAt(b.tag, ...a); if (v == null) throw new Error('empty'); return v; }, vote = k.kind === 'vote', acct = !!k.acct, used = w => (acct ? H.oneAt(b.tag, k.acct, 'usedIn(uint256)', w) : 0n);
    const [bem, fab, due, permit, stake, now, next, n] = await Promise.all([vote ? 0n : at(C.bem, 'balanceOf(address)', k.me), at(C.fab, 'balanceOf(address)', k.me), vote ? at(C.fab, DUE, k.me, k.acct) : 0n, vote ? [0n, 0n] : H.allAt(b.tag, C.bemPermit2, PERMIT, k.me, C.bem, C.bemRouter), acct ? at(C.fabx, 'stake(address)', k.acct) : 0n, used(k.w), used(k.w + 1), H.count(k.me, b.tag)]);
    if (!permit) throw new Error('empty'); return { bem, fab, due, left: permit[0], exp: permit[1], stake, now, next, n };
  }
  // 签之前记下各有多少。kind：swap 兑换，vote 存钱投票，batch 一次确认全做。life：过多少秒就一定不会再成了
  // exp：打包里自己写的授权到期时间，只有这一批会写这个数。back：投好以后，「换好没投」那份该剩什么
  async function note(kind, life, { acct = '', bem = 0n, min, exp = 0, back = null }) {
    const me = H.me; if (!me) throw halt('eSwitch');
    for (let i = 0; ; i++) try {
      const b = await H.snap(i % 3), t = await H.now(), k = { kind, me, acct, w: weekAt(t), t, until: t + life }, f = await facts(k, b);
      if (exp && f.exp === BigInt(exp)) exp++; // 这个数只许这一批用
      return { ...k, exp, back, bem: String(bem), min: String(min), bem0: String(f.bem), fab0: String(f.fab), due0: String(f.due), left0: String(f.left), exp0: String(f.exp), stake0: String(f.stake), used0: String(f.now || 0n) };
    } catch (e) { if (i > 7) throw e; await new Promise(f => setTimeout(f, 1000)); }
  }
  // 这个浏览器里存的东西别的网页也可能写过，不成样子的不认
  const sane = k => ['swap', 'vote', 'batch'].includes(k?.kind) && ['bem', 'min', 'bem0', 'fab0', 'due0', 'left0', 'exp0', 'stake0', 'used0'].every(x => typeof k[x] === 'string' && /^\d{1,78}$/.test(k[x])) && [k.w, k.t, k.until, k.exp].every(Number.isSafeInteger) && k.until - k.t <= 3600 && /^(0x[0-9a-f]{40})?$/i.test(k.acct) && /^0x[0-9a-f]{40}$/i.test(k.me);
  // 做成了没有。voted 换好也投好了（只投 FAB 的就是投好了），late：票算进了新的一周；stored 存进账户了，本周票数没增加；swapped 换成了、还没投
  // dead 没成；old 认不准：隔了一天以上，或者授权在别处动过、看不清是不是这一笔；wait 还不知道。low：到手多少只知道最少
  async function judge(k, back) {
    // 手里有编号的先看收据：失败的就是没成；兑换成功的，到手多少写在里面
    // 编号查不了的（钱包给的不像编号、节点回错），当没有收据，接着看链上的数
    const h = H.isHash(k.hash) ? k.hash : '', r = h ? await H.rpc('eth_getTransactionReceipt', [h]).catch(() => null) : null; if (r) H.saw(r.blockNumber);
    const b = await H.snap(back), B = BigInt, min = B(k.min);
    if (r && B(r.status) !== 1n) return { state: 'dead' };
    if (r && k.kind === 'swap') { const got = window.BemSwap.received(r, k.me); if (got) return { state: 'swapped', got }; }
    const f = await facts(k, b), cast = () => { if (f.now == null) throw new Error('empty'); return f.now - B(k.used0) >= min ? { state: 'voted' } : (f.next || 0n) >= min ? { state: 'voted', late: true } : { state: 'stored' }; };
    // 授权用掉了，还要有一样东西跟着动，才算做成：BEM 少了、FAB 多了、投票账户多了、票数多了。光是授权变了，也可能是用户自己撤的
    const down = B(k.bem0) - f.bem >= B(k.bem), gain = f.fab - B(k.fab0) >= min, up = f.stake - B(k.stake0) >= min;
    let odd = false; // 授权在别处动过，说不准是不是这一笔
    if (k.kind === 'vote') {
      const spent = B(k.due0) - f.due >= min, some = up || (f.now != null && cast().state === 'voted');
      if (r || (spent && some) || (up && (B(k.due0) >= MAX || B(k.fab0) - f.fab >= min))) return cast();
    } else {
      const batch = k.kind === 'batch'; if (batch) f.now ??= 0n; const v = batch ? cast() : null, some = down || gain || (batch && (up || v.state === 'voted'));
      // same：Permit2 那份授权还是签之前那样。用掉了：一次确认的，到期时间是自己写的、额度归零；分步的，少了这么多
      const same = f.exp === B(k.exp0), all = !batch && same && B(k.left0) === ALL, mine = batch ? f.exp === B(k.exp) && f.left === 0n : same && !all && B(k.left0) - f.left >= B(k.bem);
      // 没动过：额度没少够；一次确认的，自己写的那份还原样在，或者根本没写进去。额度给到顶的不会减，只能看 BEM 和 FAB
      const still = batch ? (same && f.left === B(k.left0)) || (f.exp === B(k.exp) && f.left === B(k.bem)) : all ? !down && !gain : same && !mine;
      const did = mine ? some : !still && down && (gain || (batch && up && v.state === 'voted'));
      if (did && batch && (v.state === 'voted' || up)) return v;
      // 没有收据，不知道到底换到多少：只认写死的最少到手，多出来的留在钱包里
      if (did) return { state: 'swapped', got: min, low: true };
      odd = !still;
    }
    if (b.t > k.until + DAY) return { state: 'old' };
    const none = { state: odd || k.ok ? 'old' : 'dead' };
    // 序号用掉了、这一笔没动静：被取消，或者换成了别的一笔。节点认过这一笔、序号是准的，才这样算
    if (k.seen && f.n > k.n && !odd) return none;
    // 记录的时间比链上晚一个钟头以上：手机的时间也这么说的，是节点太旧，接着等；不然是乱写的
    if (b.t < k.t - 3600) return { state: Date.now() / 1000 > k.t - 3600 ? 'wait' : 'dead' };
    // 过没过截止时间，问三处：公共节点、钱包的节点、手机。两处说过了才算，一处停住、走快了都不要紧
    if (b.t <= k.until) return { state: 'wait' };
    if (await H.ownNow().catch(() => b.t) <= k.until && Date.now() / 1000 <= k.until) return { state: 'wait' };
    // 兑换写死了截止时间，过了就不会成。投票没有截止时间：节点还看得到它在排队，就接着等
    if (k.kind === 'vote' && (await H.count(k.me, 'pending') > f.n || h && await H.rpc('eth_getTransactionByHash', [h]).catch(() => null))) return { state: 'wait' };
    return none;
  }
  // 认出来了：几条记录一起改，中间不留空当。done：最近认出来的那一笔是什么结果，别的标签页照着说。told：在页面上说过了
  function settle(k, r) {
    H.keep('done', { t: k.t, kind: k.kind, state: r.state, got: String(r.got || 0), late: !!r.late, low: !!r.low, w: k.w, bem: k.bem, min: k.min }, k.me);
    const old = r.state === 'swapped' ? carry(k, r.got, r.low) : null;
    if (['voted', 'stored'].includes(r.state) && k.kind === 'vote') H.keep('swapped', k.back, k.me);
    H.keep('last', null, k.me); return { ...r, old };
  }
  const same = (a, k) => !!a && a.t === k.t && a.kind === k.kind;
  const doneOf = k => { const d = H.kept('done', k.me); return same(d, k) && ['voted', 'stored', 'swapped', 'dead', 'old'].includes(d.state) && /^\d{1,40}$/.test(d.got) ? { state: d.state, got: BigInt(d.got), late: d.late === true, low: d.low === true } : null; };
  // 投好了、还没来得及告诉他就刷新了的：回来补一句，免得他以为没成又做一次。说过的记一下
  function untold(me) {
    const d = H.kept('done', me); if (!d || d.told || !['voted', 'stored'].includes(d.state) || !(Date.now() / 1000 - d.t < DAY)) return null;
    const r = doneOf({ ...d, me }), ok = r && Number.isSafeInteger(d.w) && [d.bem, d.min].every(x => typeof x === 'string' && /^\d{1,40}$/.test(x)); return ok ? { ...r, k: { kind: d.kind, t: d.t, w: d.w, bem: d.bem, min: d.min, me } } : null;
  }
  const told = me => { const d = H.kept('done', me); if (d && !d.told) H.keep('done', { ...d, told: true }, me); };
  // 这一笔的记录被别的标签页划掉了：照那边认出来的结果说。换好的那份还没投，这边才接着投；已经投了、收起来了，就停下
  function elsewhere(k) {
    const d = doneOf(k), o = carried(k.me);
    if (d?.state === 'voted') return d; if (d?.state === 'swapped' && o?.of === k.t) return { ...d, old: o.prev || null };
    throw Object.assign(halt(d?.state === 'stored' ? 'eNotCounted' : 'eElse'), { noLeft: true });
  }
  // 发一笔会动钱的，再照链上的数认。run 说成了、说没成、说不清，都要看过才算。认出来了才把那条记录划掉
  async function money(k, run) {
    let no = null, rec = null; try { rec = await run(); } catch (e) { if (!e?.unsure) throw e; no = e; }
    // 兑换的收据已经拿到手了：到手多少就在里面，不用再问一遍
    const paid = k.kind === 'swap' && rec?.logs ? window.BemSwap.received(rec, k.me) : 0n;
    if (paid) return same(H.kept('last', k.me), k) ? settle(k, { state: 'swapped', got: paid }) : elsewhere(k);
    let r = null; const bad = no?.bad && !no.part, looks = no?.looks || (bad ? 3 : WAITS), from = Date.now();
    // 只看几眼的，最后一眼看最新的块
    for (let i = 0; i < looks && (i < 2 || Date.now() - from < 30000); i++) {
      if (i) await new Promise(f => setTimeout(f, 1500));
      const mine = H.kept('last', k.me); if (!same(mine, k)) return elsewhere(k); k = mine;
      r = await judge(k, !no?.looks ? i % 3 : looks > 2 ? i % 2 : 0).catch(() => null) || r; if (['voted', 'swapped', no && 'dead'].includes(r?.state)) break;
    }
    const s = r?.state; if (!same(H.kept('last', k.me), k)) return elsewhere(k);
    if (s === 'voted' || s === 'swapped') return settle(k, r);
    if (s === 'stored') { settle(k, r); throw Object.assign(halt('eNotCounted'), { noLeft: true }); }
    const over = () => H.keep('last', null, k.me),
      // 还有没有在排队的：排队的序号比签之前多，也比已经上链的多。两台节点会差一个块，看三次都这样才算
      queued = async () => { for (let i = 0; i < 3; i++) { if (i) await new Promise(f => setTimeout(f, 1500)); try { const [a, b] = await Promise.all(['pending', 'latest'].map(x => H.count(k.me, x))); if (a <= b || a <= k.n) return false; } catch { /* 没答上来，当还在排队 */ } } return true; };
    // 钱包说没发的：看过几眼确实没动静，照钱包说的算
    if (no?.as && (no.sure || (r && !await queued()))) { over(); if (no.as.noBatch) H.noBatch(k.me); throw no.as; }
    // 看得清楚的没成：整批退回，或者被取消、过期。钱包说只做了一部分的，留着记录，等过了截止时间再说
    if (no && s === 'dead' || (bad && s === 'wait' && !await queued())) { over(); if (k.kind === 'batch' && !no?.bad) H.noBatch(k.me); throw halt(k.kind === 'vote' ? 'eVoteDead' : k.kind === 'batch' ? 'eBatchFailed' : 'eSwapDead'); }
    // 交易成功了，只是数还没读到。别的就是还不知道成没成
    if (!no) H.keep('last', k = { ...k, ok: 1 }, k.me); else if (k.kind === 'batch') H.noBatch(k.me);
    throw Object.assign(new Error('hold'), { hold: k, close: true, plain: true, noLeft: true });
  }
  // 换好了还没投的，记在这个浏览器里，刷新、换账户以后都认得。以前还有没投的，加在一起
  // of：是哪一笔换来的，两个标签页都认出来的只记一次。prev：以前没投的那份，给回去
  const carry = (k, got, low) => { const o = carried(k.me); if (o?.of === k.t) return o.prev || null; const prev = o && { of: o.of, bem: o.bem, got: o.got, low: o.low }; H.keep('swapped', { of: k.t, bem: String(BigInt(k.bem) + BigInt(o?.bem || 0)), got: String(got + BigInt(o?.got || 0)), low: !!(low || o?.low), prev }, k.me); return prev; };
  const carried = me => { const o = H.kept('swapped', me); return o && /^\d{1,40}$/.test(o.bem) && /^[1-9]\d{0,39}$/.test(o.got) ? o : null; };
  // 接着投之前看一眼：换好的那一份还在不在。别的标签页已经投掉、收起来了的，这边停下，不拿钱包里别的 FAB 顶上
  const holds = of => { if (of && carried(H.me)?.of !== of) throw Object.assign(halt('eElse'), { noLeft: true }); };
  // 换好的还在不在钱包里：在的给回那份，不够了给 null。节点没答上来当还在。换完 10 分钟以后还不够，才是真的用掉、转走了，划掉
  async function inHand() {
    const me = H.me, o = carried(me); if (!o) return null;
    try { const b = await H.snap(), w = await H.oneAt(b.tag, C.fab, 'balanceOf(address)', me); if (w == null || w >= BigInt(o.got)) return o; if (b.t > Number(o.of || 0) + 600) { H.keep('swapped', null, me); return null; } } catch { /* 没答上来 */ }
    return o;
  }
  // 上一次有没有没认出结果的。认出来了就划掉，换好了没投的记下来，好接着投。没有就给 null
  async function last() {
    const me = H.me, k = H.kept('last', me); if (!k) return null;
    if (!sane(k) || k.me !== me) { H.keep('last', null, me); return null; }
    let r = null; for (let i = 0; i < 3 && !r; i++) r = await judge(k, i).catch(() => null); r ||= { state: 'wait' };
    if (r.state !== 'wait' && same(H.kept('last', me), k)) { if (r.state === 'dead' && k.kind === 'batch') H.noBatch(me); settle(k, r); }
    return { ...r, k };
  }

  // 续投读回本周的票数。合约遇到没有可投的会不报错地什么都不做，所以不能只看交易成功
  // w、used0：投之前是第几周、已经投了多少；least：至少该多出多少。正好跨周的，看新的一周
  const usedOf = (acct, w) => one(acct, 'usedIn(uint256)', w);
  async function landed(acct, w, used0, least) {
    let seen = false;
    for (let i = 0; i < WAITS; i++) {
      if (i) await new Promise(f => setTimeout(f, 1500));
      try { const { tag } = await H.snap(), [a, b] = await Promise.all([w, w + 1].map(x => H.oneAt(tag, acct, 'usedIn(uint256)', x))); if (a == null || b == null) continue; seen = true; if (a - used0 >= least || b >= least) return; } catch { /* 节点没答上来，再看一次 */ }
    }
    throw Object.assign(halt(seen ? 'eNotCounted' : 'eUnread'), { noLeft: true });
  }

  // 签出去的自动续投要和确认框里写的一样。别的地方刚改过的，停下来重看
  const sameAuto = async (acct, auto) => { if (!!await one(acct, 'autoVote()') !== !!auto) throw halt('eAutoMoved'); };

  // 每个动作返回一串步骤，页面逐笔让用户签名
  const todo = {
    // tell：在进度那行多写一句
    // ids：钱包里的 NFT，开户时一起记好，一次最多 100 枚，多出来的由自动程序补
    // fix：开过账户、还没投过，链上记着的自动续投和这次选的不一样。先改成这次选的，再授权、投票
    // n 也可以是一个函数：BEM 换 FAB 的，换完才知道有多少，到那一步再问它要（最小单位的整数）
    // back：投好以后「换好没投」那份该剩什么，BEM 换来的才有
    vote(acct, n, auto, ids, fix, back) {
      const s = [], opened = !acct, later = typeof n === 'function', val = () => (later ? n() : H.fromFab(n)), seen = () => (later ? Number(n() / 1000000n) / 100 : n);
      if (acct && fix) s.push(async () => { if (!!await one(acct, 'autoVote()') !== auto) await send(acct, 'setAutoVote(bool)', auto ? 1 : 0); });
      if (!acct) s.push(async () => { await H.sendOnce(C.adapter, 'open(bool,uint256[])', auto ? 1 : 0, ids.slice(0, 100)); });
      s.push(Object.assign(async tell => { acct = addr(await H.sure(C.adapter, 'accountOf(address)', H.me)); if (!opened && !fix) await sameAuto(acct, auto); tell(window.T('tell', seen(), acct)); await H.sendOnce(C.fab, 'approve(address,uint256)', acct, val()); }, { left: opened ? window.T('leftOpen') : '' }));
      // left：停在这一步的话，前面的授权还在，说一声
      s.push(Object.assign(async () => { const v = val(), k = await note('vote', 180, { acct, min: v, back: back?.() || null }); edge(k.t); return money(k, () => H.sendData(acct, H.encode('depositAndVote(uint256)', [v]), 0n, true, k)); }, { left: window.T('left') }));
      return s;
    },
    // 签之前先看有没有能投的：自动程序可能刚替他投过
    recast: acct => [async () => {
      const w = weekAt(await H.now()), [have, had] = await Promise.all([one(C.fabx, 'stake(address)', acct), usedOf(acct, w)]);
      if (have <= had) throw Object.assign(new Error('nothing'), { say: window.T(have ? 'gAll' : 'gNone'), close: true, plain: true });
      await send(acct, 'cast()'); await landed(acct, w, had, have - had);
    }],
    // 停止续投，解锁以后由自动程序退回本人钱包
    leave: acct => [() => send(acct, 'leave()')],
    auto: (acct, on) => [() => send(acct, 'setAutoVote(bool)', on ? 1 : 0)],
    note: ids => chunk(ids, 100).map(c => () => send(C.splitter, 'register(uint256[])', c)),
    payNow: (me, w) => [...(w.wait ? [async () => { await send(C.splitter, 'settle()'); await arrived(w.e); }] : []), () => send(C.splitter, 'payMany(uint256,address[])', w.e, [me])],
    withdraw: (acct, raw) => [() => send(acct, 'withdraw(uint256)', raw)]
  };
  return { pool, base, rules, payees, capFor, owned, board, user, wiring, chunk, range, pooled, todo, note, money, last, carry, carried, holds, inHand, judge, doneOf, untold, told, edge, halt, sameAuto, weekAt, weekEnd };
})();
