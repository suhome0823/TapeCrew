// 用 BEM 参与：在本站把 BEM 换成 FAB，接着投票。兑换走 Uniswap 官方合约和 BEM/FAB 那个池子，本站不经手任何币。
// 这里只有报价、编码和步骤，要不要签由用户在自己的钱包里决定。投票那几步还是 contract.js 里原来的。
window.BemSwap = (() => {
  const C = window.SITE, H = window.Chain, K = window.Contract, T = (...a) => window.T(...a), E8 = 100000000n, CENT = 1000000n;
  const hex = v => BigInt(v).toString(16).padStart(64, '0'), pool = () => [C.bem, C.fab, C.bemPool.fee, C.bemPool.spacing, 0];
  const LIFE = 600, HOLD = 1800; // 兑换 10 分钟内有效；给 Uniswap 的授权 30 分钟到期
  // 输入框里的数：1,500 是一千五，1,5 是一点五，0,250 是零点二五。看不懂的给空字
  const plain = x => { const v = String(x).replace(/，/g, ',').replace(/\s/g, ''); return /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(v) ? v.replace(/,/g, '') : /^\d*,\d*$/.test(v) ? v.replace(',', '.') : /^\d*\.?\d*$/.test(v) ? v : ''; };
  // 付出的数一位不少地写，页面上写的就是签出去的
  const full = raw => { const x = String(raw).padStart(9, '0'), d = x.slice(-8).replace(/0+$/, ''); return BigInt(x.slice(0, -8)).toLocaleString('en-US') + (d ? '.' + d : ''); };

  // ---- 报价：只读 ----
  const asking = (sel, raw) => '0x' + sel + [32, ...pool(), 1, raw, 256, 0].map(hex).join('');
  const ask = async (sel, raw) => { const w = H.words(await H.rpc('eth_call', [{ to: C.bemQuoter, data: asking(sel, raw) }, 'latest'])); if (!w.length) throw Error('Quote result is too short'); return w[0]; };
  // 付这么多 BEM 能换到多少 FAB；要换到这么多 FAB 得付多少 BEM。都是最小单位的整数
  const api = { quote: raw => ask('aa9d21cb', raw), need: raw => ask('58733073', raw) };
  // 最少要换到多少：比报价少 1% 以内才成交。只舍不进到两位小数，页面上写的就是链上用的
  const floor = fab => fab * BigInt(10000 - Math.round(C.bemSlip * 100)) / 10000n / CENT * CENT;
  // 这一笔比小额兑换少换到百分之几：拿 0.01 BEM 的价来比
  async function impact(q) { if (q.bem <= CENT) return 0; const s = await api.quote(CENT); return s ? Math.max(0, (1 - Number(q.fab) / Number(q.bem) * Number(CENT) / Number(s)) * 100) : 0; }

  // ---- 编码：Universal Router 的 execute，一条 V4_SWAP（0x10），里面三步：换（06）、付 BEM（0b）、收 FAB（0f） ----
  // 付的 BEM 从用户钱包直接到池子，换到的 FAB 直接回用户钱包，都不经过本站的合约
  function swapData(bem, min, until) {
    const bytes = a => hex(a.length * 32) + a.map(hex).join('');
    const input = [64, 128, 3].map(hex).join('') + '060b0f'.padEnd(64, '0') + [3, 96, 512, 640].map(hex).join('')
      + bytes([32, ...pool(), 1, bem, min, 0, 320, 0]) + bytes([C.bem, bem, 1]) + bytes([C.fab, min]);
    return '0x3593564c' + [96, 160, until, 1].map(hex).join('') + '10'.padEnd(64, '0') + [1, 32, input.length / 2].map(hex).join('') + input;
  }

  // ---- 要签几次 ----
  // batch：钱包支持一次确认做完。one：用户自己选一步一步签。a1、a2：给 Uniswap 的两个授权还差哪个（上次停在半路的，留着的还能用）
  async function plan({ acct, bem, fix, one }) {
    const [batch, a, p, now] = await Promise.all([one ? '' : H.canBatch(), H.one(C.bem, 'allowance(address,address)', H.me, C.bemPermit2), H.read(C.bemPermit2, 'allowance(address,address,address)', H.me, C.bem, C.bemRouter), H.now()]);
    // 一次确认的，每次都自己写一遍允许兑换：到期时间是这一批独有的，事后才认得出是不是这一批做成的
    const a1 = a < bem, a2 = !!batch || p[0] < bem || Number(p[1]) < now + LIFE;
    const names = [a1 && 'bs1', a2 && 'bs2', 'bs3', !acct ? 'bsOpen' : fix && 'bsAuto', 'bsFab', 'bsVote'].filter(Boolean);
    return { batch, a1, a2, names, n: batch ? 1 : names.length };
  }
  const stop = K.halt;
  // 签兑换之前最后看一眼：BEM 还够不够，价格是不是还在答应过的范围里，离换周近不近。
  // 报价不能只信一个公共节点：再问一遍钱包自己的节点，差得比滑点还多就停
  async function check({ bem, min, plan: P }, step) {
    let [have, out, own, now, p] = await Promise.all([H.one(C.bem, 'balanceOf(address)', H.me), api.quote(bem), H.ownCall(C.bemQuoter, asking('aa9d21cb', bem)).then(w => w[0]), H.now(), step && H.read(C.bemPermit2, 'allowance(address,address,address)', H.me, C.bem, C.bemRouter)]);
    K.edge(now); if (have < bem) throw stop('eBemLack'); if (out < min) throw stop('eMoved');
    if ((out > own ? out - own : own - out) * 10000n > own * BigInt(Math.round(C.bemSlip * 100))) throw stop('eQuoteDiff');
    // 授权刚上链，慢的节点还看不到：隔一会儿再看几次
    const short = () => p[0] < bem || Number(p[1]) < now + 60;
    for (let i = 0; p && P.a2 && short() && i < 5; i++) { await new Promise(f => setTimeout(f, 1500)); p = await H.read(C.bemPermit2, 'allowance(address,address,address)', H.me, C.bem, C.bemRouter).catch(() => p); }
    if (p && short()) throw Object.assign(stop('eAllowGone'), { noLeft: true });
  }
  // 从收据里读真正到手多少，不拿余额相减：同时有别的钱进来也不会算错
  const MOVED = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  const received = (r, me) => (r?.logs || []).filter(l => l.address.toLowerCase() === C.fab.toLowerCase() && l.topics[0] === MOVED && BigInt(l.topics[2]) === BigInt(me)).reduce((n, l) => n + BigInt(l.data), 0n);
  const show = raw => (Number(raw / CENT) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });

  // left：停在这一步的话，要补一句什么。换好的那份已经在别的标签页投掉了的，就不说「还没有投票」
  // o：{ bem, min, acct, auto, ids, fix, plan }。st.got 是换到手的 FAB，st.low：只知道最少有这么多，st.of：是哪一笔换来的
  function steps(o, st) {
    if (o.plan.batch) return [() => together(o, st)];
    const s = [], left = k => ({ get() { return st.got ? (K.carried(H.me)?.of === st.of ? T('bemLeft', show(st.got), st.low) : '') : k ? T(k) : ''; }, configurable: true }), add = (f, k) => s.push(Object.defineProperty(f, 'left', left(k)));
    const bem = full(o.bem);
    if (o.plan.a1) add(async tell => { tell(T('bemTell1', bem)); await H.sendOnce(C.bem, 'approve(address,uint256)', C.bemPermit2, o.bem); });
    if (o.plan.a2) add(async tell => { tell(T('bemTell2', bem)); await H.sendOnce(C.bemPermit2, 'approve(address,address,uint160,uint48)', C.bem, C.bemRouter, o.bem, await H.nowSure() + HOLD); }, 'bemNotYet');
    add(async tell => {
      await check(o, true); tell(T('bemTell3', bem, show(o.min)));
      const k = await K.note('swap', LIFE, { bem: o.bem, min: o.min }), until = Math.min(await H.nowSure(), k.t) + LIFE;
      const r = await K.money(k, () => H.sendData(C.bemRouter, swapData(o.bem, o.min, until), 0n, true, k));
      st.got = r.got; st.old = r.old; st.low = r.low; st.of = k.t;
    }, 'bemNotYet');
    for (const f of K.todo.vote(o.acct, () => st.got, o.auto, o.ids, o.fix, () => st.old)) add(f);
    return s;
  }
  // 一次确认：授权、兑换、开账户、投票打成一批，要么全成、要么全不成。
  // 投多少得事先写死，所以按最少换到的数投，多换到的留在用户钱包里
  async function together(o, st) {
    await check(o);
    const auto = o.auto ? 1 : 0, ids = o.ids.slice(0, 100), OPEN = 'open(bool,uint256[])';
    // 没开过户的：先试跑一遍开户，读出账户地址。中间有人抢先开户，地址就对不上，整批退回，什么都不会动
    const acct = o.acct || H.addr(await H.sureAs(H.me, C.adapter, OPEN, auto, ids)), call = (to, sig, ...a) => [to, H.encode(sig, a)];
    if (o.acct && H.addr(await H.sure(C.adapter, 'accountOf(address)', H.me)) !== acct) throw Object.assign(new Error('mismatch'), { mismatch: true });
    if (o.acct && !o.fix) await K.sameAuto(acct, o.auto);
    // 期限不超过换周那一刻：在钱包里停过了 08:00 才点的，整批不成交，不会多锁一周
    const now = await H.nowSure(); K.edge(now);
    const k = await K.note('batch', LIFE, { acct, bem: o.bem, min: o.min, exp: now + HOLD }), until = Math.min(now, k.t) + LIFE, end = K.weekEnd(now);
    const r = await K.money(k, () => H.sendBatch([
      o.plan.a1 && call(C.bem, 'approve(address,uint256)', C.bemPermit2, o.bem),
      call(C.bemPermit2, 'approve(address,address,uint160,uint48)', C.bem, C.bemRouter, o.bem, k.exp),
      [C.bemRouter, swapData(o.bem, o.min, Math.min(until, end - 1))],
      !o.acct ? call(C.adapter, OPEN, auto, ids) : o.fix && call(acct, 'setAutoVote(bool)', auto),
      call(C.fab, 'approve(address,uint256)', acct, o.min),
      call(acct, 'depositAndVote(uint256)', o.min)
    ].filter(Boolean), k, async () => (await K.judge(k)).state === 'voted'));
    // 钱包没守住「要么全成」，只做到兑换：FAB 在用户钱包里，记下来接着投
    if (r.state === 'swapped') { st.got = r.got; throw stop('bemLeft', show(r.got), r.low); }
    return r;
  }
  return Object.assign(api, { floor, impact, swapData, plan, steps, show, full, plain, received });
})();
