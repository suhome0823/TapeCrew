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
  const weekAt = t => Math.floor((t + 259200) / WEEK);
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
    const [stake, free, auto, bye] = acct ? await Promise.all([one(C.fabx, 'stake(address)', acct), one(C.fabx, 'withdrawable(address)', acct), one(acct, 'autoVote()').catch(() => 1n), one(acct, 'leaving()').catch(() => 0n)]) : [0n, 0n, 1n, 0n];
    // bad：有数没读出来，不能让他照着错的数投票
    let bad = false; const soft = (p, v) => p.catch(() => { bad = true; return v; });
    const [B, wallet, list] = await Promise.all([soft(base(), null), soft(one(C.fab, 'balanceOf(address)', me), 0n), soft(owned(me), null)]);
    const t = B ? B.t : Date.now() / 1000, week = weekAt(t), nfts = list || [], mine = BigInt(me), core = { me, live: true, acct, wallet: toFab(wallet), stake: toFab(stake), free: toFab(free), freeRaw: free, auto: !!auto, leaving: !!bye, noNft: !list };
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

  // 投完读回本周的票数。合约遇到没有可投的会不报错地什么都不做，所以不能只看交易成功
  // w、used0：投之前是第几周、已经投了多少；least：至少该多出多少。正好跨周的，看新的一周
  const usedOf = (acct, w) => one(acct, 'usedIn(uint256)', w);
  async function landed(acct, w, used0, least) {
    for (let i = 0; i < 5; i++) {
      if (i) await new Promise(f => setTimeout(f, 1500));
      const [a, b] = await Promise.all([usedOf(acct, w), usedOf(acct, w + 1)]); if (a - used0 >= least || b >= least) return;
    }
    throw Object.assign(new Error('not counted'), { say: window.T('eNotCounted'), close: true, plain: true, noLeft: true });
  }

  // 每个动作返回一串步骤，页面逐笔让用户签名
  const todo = {
    // tell：在进度那行多写一句
    // ids：钱包里的 NFT，开户时一起记好，一次最多 100 枚，多出来的由自动程序补
    vote(acct, n, auto, ids) {
      const v = H.fromFab(n), s = [];
      if (!acct) s.push(async () => { await H.sendOnce(C.adapter, 'open(bool,uint256[])', auto ? 1 : 0, ids.slice(0, 100)); });
      s.push(async tell => { acct = addr(await H.sure(C.adapter, 'accountOf(address)', H.me)); tell(window.T('tell', n, acct)); await H.sendOnce(C.fab, 'approve(address,uint256)', acct, v); });
      // left：停在这一步的话，前面的授权还在，说一声
      s.push(Object.assign(async () => { const w = weekAt(await H.now()), had = await usedOf(acct, w); await H.sendOnce(acct, 'depositAndVote(uint256)', v); await landed(acct, w, had, v); }, { left: window.T('left') }));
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
  return { pool, base, rules, payees, capFor, owned, board, user, wiring, chunk, range, pooled, todo };
})();
