// 首页排行榜：这一周投给拼好矿的票，从本站投的和在 Fab X 官网直接投的合在一起，按钱包排。只读链，不碰钱包，不签名。
//
// 总票数以 Fab X 合约 votes(本周, 我们的编号) 为准。从本站投的，每人的投票账户本周投出多少（不是存了多少），和总票数在同一个区块上一次读齐。
// 官网直投，合约只记总数，是谁投的只写在投票事件 Voted 里；公共节点一次最多查 100 个区块的事件，一周有 60 万个区块，不能从周一扫起。
// 官网直投的总数只增不减：先比总数，没变的整段跳过；变了的切开再比，切到 100 个区块以内才去取事件。
// 名单加起来和同一个区块的总票数一票不差，才算读全（state 是 full）；差一点就是 part，照实说还差多少，不排名次。
// 投票账户的名单有一项读不出来、对不上，就不合并（state 是 none）：不然从本站投的票会被当成官网直投再算一遍。
window.DirectVotes = (() => {
  const C = window.SITE, H = window.Chain, K = window.Contract, WEEK = 604800;
  // 事件 Voted(uint256 周, uint256 应用, address 谁, uint256 票数) 的公开编号，不是密钥。分两段写，免得查密钥的工具误报
  const VOTED_TOPIC = '0x41df84b3b467b06744e40c92613c6663' + '24e7c640ce0a41ec06efdf602d367606', WEEK_VOTES = '0xae5a05c6'; // 名单合约的 weekVotes(uint256)
  // 一次调用读齐一个区块上的数，不部署。源码是交付包里的 lens/BoardWeek.sol
  const LENS = '0x608060405234801561001057600080fd5b50604051610a57380380610a5783398101604081905261002f91610831565b60405163b5c2988760e01b81524260048201526000906001600160a01b0386169063b5c2988790602401602060405180830381865afa158015610076573d6000803e3d6000fd5b505050506040513d601f19601f8201168201806040525081019061009a919061093e565b90506000866001600160a01b03166380afdea86040518163ffffffff1660e01b8152600401602060405180830381865afa1580156100dc573d6000803e3d6000fd5b505050506040513d601f19601f82011682018060405250810190610100919061093e565b90506000876001600160a01b03166329b57c696040518163ffffffff1660e01b8152600401602060405180830381865afa158015610142573d6000803e3d6000fd5b505050506040513d601f19601f82011682018060405250810190610166919061093e565b905080851115610174578094505b84861115610180578495505b835160009061018f888861096d565b61019a906003610986565b6101a590600861099d565b6101af919061099d565b6001600160401b038111156101c6576101c661080b565b6040519080825280602002602001820160405280156101ef578160200160208202803683370190505b5090506000896001600160a01b031663ae5a05c68b6001600160a01b0316637ad77fd96040518163ffffffff1660e01b8152600401602060405180830381865afa158015610241573d6000803e3d6000fd5b505050506040513d601f19601f82011682018060405250810190610265919061093e565b61026f908861096d565b6040518263ffffffff1660e01b815260040161028d91815260200190565b6040805180830381865afa1580156102a9573d6000803e3d6000fd5b505050506040513d601f19601f820116820180604052508101906102cd91906109b0565b836006815181106102e0576102e06109d4565b60209081029190910101529050436102f960018261096d565b604051636371b51960e11b815260048101889052602481018790529040904290889088906001600160a01b038f169063c6e36a3290604401602060405180830381865afa15801561034e573d6000803e3d6000fd5b505050506040513d601f19601f82011682018060405250810190610372919061093e565b8888600081518110610386576103866109d4565b60200260200101896001815181106103a0576103a06109d4565b602002602001018a6002815181106103ba576103ba6109d4565b602002602001018b6003815181106103d4576103d46109d4565b602002602001018c6004815181106103ee576103ee6109d4565b602002602001018d600581518110610408576104086109d4565b602002602001018e600781518110610422576104226109d4565b6020908102919091010196909652959094529490935293905292905291905252815182906005908110610457576104576109d4565b6020026020010151811461049a5760405162461bcd60e51b8152602060048201526005602482015264766f74657360d81b60448201526064015b60405180910390fd5b6008885b8881101561068357604051633d6b8fb960e11b8152600481018290526000906001600160a01b038e1690637ad71f7290602401602060405180830381865afa1580156104ee573d6000803e3d6000fd5b505050506040513d601f19601f8201168201806040525081019061051291906109ea565b6040516340435c5d60e11b81526001600160a01b0380831660048301529192506000918f1690638086b8ba90602401602060405180830381865afa15801561055e573d6000803e3d6000fd5b505050506040513d601f19601f8201168201806040525081019061058291906109ea565b90506001600160a01b038216868561059981610a0e565b9650815181106105ab576105ab6109d4565b60209081029190910101526001600160a01b03811686856105cb81610a0e565b9650815181106105dd576105dd6109d4565b602090810291909101015260405163222f5e3360e21b8152600481018a90526001600160a01b038216906388bd78cc90602401602060405180830381865afa15801561062d573d6000803e3d6000fd5b505050506040513d601f19601f82011682018060405250810190610651919061093e565b868561065c81610a0e565b96508151811061066e5761066e6109d4565b6020908102919091010152505060010161049e565b5060005b87518110156107e7576000808c6001600160a01b031663422616d38a8c86815181106106b5576106b56109d4565b60200260200101516040516024016106e09291909182526001600160a01b0316602082015260400190565b6040516020818303038152906040529060e01b6020820180516001600160e01b0383818316178352505050506040516107199190610a27565b600060405180830381855afa9150503d8060008114610754576040519150601f19603f3d011682016040523d82523d6000602084013e610759565b606091505b509150915081801561076c575080516020145b6107a15760405162461bcd60e51b8152600401610491906020808252600490820152631d5cd95960e21b604082015260600190565b808060200190518101906107b5919061093e565b86856107c081610a0e565b9650815181106107d2576107d26109d4565b60209081029190910101525050600101610687565b50602083510260208401f35b6001600160a01b038116811461080857600080fd5b50565b634e487b7160e01b600052604160045260246000fd5b805161082c816107f3565b919050565b600080600080600060a0868803121561084957600080fd5b8551610854816107f3565b6020870151909550610865816107f3565b60408701516060880151608089015192965090945092506001600160401b0381111561089057600080fd5b8601601f810188136108a157600080fd5b80516001600160401b038111156108ba576108ba61080b565b604051600582901b90603f8201601f191681016001600160401b03811182821017156108e8576108e861080b565b60405291825260208184018101929081018b84111561090657600080fd5b6020850194505b8385101561092c5761091e85610821565b81526020948501940161090d565b50809450505050509295509295909350565b60006020828403121561095057600080fd5b5051919050565b634e487b7160e01b600052601160045260246000fd5b8181038181111561098057610980610957565b92915050565b808202811582820484141761098057610980610957565b8082018082111561098057610980610957565b600080604083850312156109c357600080fd5b505080516020909101519092909150565b634e487b7160e01b600052603260045260246000fd5b6000602082840312156109fc57600080fd5b8151610a07816107f3565b9392505050565b600060018201610a2057610a20610957565b5060010190565b6000825160005b81811015610a485760208186018101518583015201610a2e565b50600092019182525091905056fe';
  const SPAN = 100, BATCH = 10, PEOPLE = 100;  // 节点一次最多查多少个区块、一个请求最多带几个问题；一次读多少位矿友
  const DEEP = 20;                             // 最近 20 个区块可能还会变，不存进缓存
  const GAP = 500, SLOW = 8000, LIMIT = 100;   // 同一个节点隔多少毫秒问一次，被拒了最慢放到多久；一趟最多发几个请求，没认完的下一趟接着认
  const nap = ms => new Promise(f => setTimeout(f, ms)), soon = (p, ms) => Promise.race([p, nap(ms).then(() => { throw new Error('slow'); })]), hex = n => '0x' + n.toString(16), low = x => String(x).toLowerCase(), pad = n => '0x' + BigInt(n).toString(16).padStart(64, '0');
  const total = (a, f) => a.reduce((s, x) => s + f(x), 0n), oops = why => Object.assign(new Error(why), { why });

  // ---------- 归因：读一条事件；把官网直投并进名单，同一个地址只占一行 ----------
  function decodeLog(l) {
    if (!l || !Array.isArray(l.topics) || l.topics.length !== 4 || low(l.topics[0]) !== VOTED_TOPIC) throw new Error('bad Voted log');
    return { week: BigInt(l.topics[1]), app: BigInt(l.topics[2]), who: '0x' + low(l.topics[3]).slice(-40), amount: BigInt(l.data), key: `${low(l.transactionHash || '')}:${l.logIndex || ''}` };
  }
  // rows：从本站投的 { who, fab }。logs：投票事件。skip：拼好矿替矿友开的投票账户，它们投的已经在 rows 里了
  function mergeRows(rows, logs, skip = new Set()) {
    const E8 = 1e8, out = rows.map(x => ({ ...x, who: low(x.who), site: x.fab, logs: [], all: x.raw ?? BigInt(Math.round(x.fab * E8)), d: 0n })), by = new Map(out.map(x => [x.who, x])), seen = new Set();
    for (const l of logs || []) {
      let v; try { v = l.week === undefined ? decodeLog(l) : l; } catch { continue; }
      if (seen.has(v.key) || skip.has(v.who) || v.amount <= 0n) continue; seen.add(v.key);
      if (!by.has(v.who)) { const x = { who: v.who, id: 0, site: 0, logs: [], all: 0n, d: 0n }; by.set(v.who, x); out.push(x); }
      const x = by.get(v.who); x.d += v.amount; x.all += v.amount; x.logs.push(v);
    }
    for (const x of out) { x.direct = Number(x.d) / E8; x.fab = Number(x.all) / E8; delete x.d; delete x.raw; }
    return out.sort((p, q) => (q.all > p.all ? 1 : q.all < p.all ? -1 : p.who < q.who ? -1 : 1));
  }

  // ---------- 问节点 ----------
  // 每个节点一条线：隔一会儿才问下一次。被限速的时候，浏览器只看得到「连不上」，所以连不上、超时、答非所问都当成太快了，放慢一倍再来
  const lanes = [], lane = i => (lanes[i] ||= { due: 0, gap: GAP, size: BATCH, most: BATCH, bad: 0, low: 0 }); let sent = 0, no = 0, free = () => true; // bad：连着被拒几次；low：恢复到多快就先别再快了，之后慢慢试；no：一共被拒几次
  async function post(i, qs) {
    const L = lane(i), at = Math.max(Date.now(), L.due); L.due = at + L.gap; await nap(at - Date.now()); sent++;
    const body = qs.map(([method, params], id) => ({ jsonrpc: '2.0', id, method, params })), late = new AbortController(), bell = setTimeout(() => late.abort(), 15000);
    try {
      const r = await fetch(C.rpc[i], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body.length > 1 ? body : body[0]), signal: late.signal }), j = await r.json();
      // 只有明说「一次问太多」的，才减少一次带几个问题；别的错都是放慢，不多发请求
      if (body.length > 1 && !Array.isArray(j) && (j?.error?.code === -32014 || /batch/i.test(j?.error?.message))) { L.most = Math.max(1, body.length - 1); L.size = Math.max(1, body.length >> 1); return null; }
      const all = Array.isArray(j) ? j : [j], out = body.map(q => { const a = body.length > 1 ? all.find(x => x?.id === q.id) : all[0]; return !a ? new Error('empty') : a.error ? Object.assign(new Error(a.error.message), { rpc: a.error }) : a.result ?? new Error('empty'); });
      if (out.every(x => x instanceof Error && !H.reverted(x))) throw out[0];
      L.gap = Math.max(GAP, L.low, L.gap / 2); L.low *= 0.9; L.size = Math.min(L.most, L.size + 1); L.bad = 0; return out;
    } catch (e) { no++; if (!L.bad++) L.low = L.gap * 1.5; L.gap = Math.min(SLOW, L.gap * 2); L.due = Math.max(L.due, Date.now() + L.gap); throw e; } finally { clearTimeout(bell); }
  }
  // 问一串问题：没答上来的换个节点再问，一个问题最多问 5 遍。合约明说不行的也算答案
  // only：只问这个节点。soft：有问不出来的也把别的答案带回去（问不出来的是 undefined，why 写原因），不然整串作废
  async function ask(qs, stop, only, soft) {
    const out = [], left = new Map(qs.map((q, k) => [k, 0])), note = []; let why = ''; const go = async () => {
      while (left.size && (soft || !why)) {
        while (!free()) await nap(500);
        if (sent >= stop.at) { why = 'limit'; return; }
        const i = only ?? C.rpc.map((_, k) => k).sort((a, b) => lane(a).due - lane(b).due)[0], pick = [...left.keys()].slice(0, lane(i).size), tries = pick.map(k => left.get(k)); pick.forEach(k => left.delete(k));
        let got; try { got = await post(i, pick.map(k => qs[k])); if (!got) { pick.forEach((k, x) => left.set(k, tries[x])); continue; } } catch (e) { got = pick.map(() => e); }
        pick.forEach((k, x) => { if (!(got[x] instanceof Error) || H.reverted(got[x])) { out[k] = got[x]; note[k] = i; } else if (tries[x] > 3) why ||= 'node'; else left.set(k, tries[x] + 1); });
      }
    };
    await Promise.all(C.rpc.slice(0, only == null ? undefined : 1).map(go)); if (why && !soft) throw oops(why); return Object.assign(out, { by: note, why });
  }

  // ---------- 一个区块上的总票数和从本站投的票 ----------
  // 刚投完票，慢的节点还没跟上那个区块：等一等再看
  const block = async () => { const t0 = Date.now(); for (let i = 0; ; i++) try { return await soon(H.snap(2), 40000); } catch (e) { if (i > 2 || Date.now() - t0 > 20000) throw e; await nap(1200 * (i + 1)); } };
  const peek = (tag, from, to, who = []) => ['eth_call', [{ data: LENS + H.encode('', [C.adapter, C.fabx, from, to, who]) }, tag]];
  const wordsOf = (r, n) => { if (r instanceof Error) throw r; const w = H.words(r || '0x'); if (w.length < 8 || (n != null && w.length !== 8 + n)) throw oops('accounts'); return w; };
  async function snapshot(stop) {
    const b = await block(), n = Number(BigInt(b.tag)), one = r => { const w = wordsOf(r), c = Number(w[7]); return { w, head: w.slice(0, 8).join(), c }; };
    const [r0] = await ask([peek(b.tag, 0, PEOPLE)], stop), a = one(r0), [num, , t, week, app, all, ours] = a.w;
    const more = await ask(Array.from({ length: Math.max(0, Math.ceil(a.c / PEOPLE) - 1) }, (_, k) => peek(b.tag, (k + 1) * PEOPLE, (k + 2) * PEOPLE)), stop).catch(() => { throw oops('accounts'); }), rows = []; // 读到一批、后面的读不到，也是名单没读全
    // 每一批都要出自同一个区块，人数、账户、票数一样不差，才算名单读全
    for (const [k, x] of [a, ...more.map(one)].entries()) { if (x.head !== a.head || x.w.length !== 8 + 3 * Math.min(PEOPLE, Math.max(0, a.c - k * PEOPLE))) throw oops('accounts'); for (let i = 8; i < x.w.length; i += 3) rows.push({ who: H.addr(x.w[i]), acct: H.addr(x.w[i + 1]), used: x.w[i + 2] }); }
    const accts = new Set(rows.map(x => x.acct)), owners = new Set(rows.map(x => x.who));
    if (Number(num) !== n || rows.length !== a.c || accts.size !== a.c || owners.size !== a.c || rows.some(x => !BigInt(x.acct) || !BigInt(x.who) || owners.has(x.acct)) || ours > all || total(rows, x => x.used) !== ours) throw oops('accounts');
    return { n, tag: b.tag, t: Number(t), week: Number(week), app: Number(app), E: Number(week) - K.weekAt((await soon(K.wiring(), 40000)).genesis), start: Number(week) * WEEK - 259200, head: a.head, all, ours, direct: all - ours, rows, accts };
  }

  // ---------- 官网直投的底账 ----------
  // 记到 to 这个区块：hash 是它的哈希，sum 是那时官网直投的总数，rows 是认出来的，gaps 是知道有票、还没认出来的几段（a 到 b 之间，总数从 x 涨到 y）。sum 永远等于 rows 加 gaps
  let book = null, tail = []; // tail：to 以后、最近 20 个区块里的，不存
  const sumAt = (c, b) => ['eth_call', [{ to: C.adapter, data: WEEK_VOTES + pad(c.E).slice(2) }, hex(b)]], blockAt = b => ['eth_getBlockByNumber', [hex(b), false]];
  const toSum = r => { const [all, ours] = r instanceof Error ? [] : H.words(r || '0x'); if (ours == null || ours > all) throw oops('odd'); return all - ours; };
  const logsOf = (c, g) => ['eth_getLogs', [{ address: C.fabx, fromBlock: hex(g.a + 1), toBlock: hex(g.b), topics: [VOTED_TOPIC, pad(c.week), pad(c.app)] }]];
  // 只认 Fab X 投票合约自己发的、这一周、投给我们的、在这一段里的；从本站投的那些账户不算。加起来不等于这一段多出来的票，就不认
  function toRows(c, g, list) {
    const got = new Map(); if (!Array.isArray(list)) return null;
    for (const l of list) {
      let v; try { v = decodeLog(l); } catch { return null; } const at = Number(BigInt(l.blockNumber || 0));
      if (l.removed || low(l.address) !== low(C.fabx) || String(l.data).length !== 66 || v.week !== BigInt(c.week) || v.app !== BigInt(c.app) || at <= g.a || at > g.b) return null;
      if (!c.accts.has(v.who)) got.set(v.key, { ...v, at });
    }
    const out = [...got.values()]; return total(out, x => x.amount) === g.y - g.x ? out : null;
  }
  // 一轮一轮地切：每轮大约两个请求。票多的段先认；有空位就把长的段多切几刀
  // rows 里每个人投给我们的票，不能超过 Fab X 记的他本周一共用掉的票。节点把投票人写成别人，多半在这里露馅
  function vet(c, rows) {
    const sum = new Map(); for (const x of rows) sum.set(x.who, (sum.get(x.who) || 0n) + x.amount);
    const who = [...sum.keys()], packs = K.range(who.length, PEOPLE).map(([a, b]) => who.slice(a, b));
    return { qs: packs.map(p => peek(c.tag, 0, 0, p)), check: used => packs.forEach((p, i) => { const w = wordsOf(used[i], p.length); p.forEach((a, k) => { if (sum.get(a) > w[8 + k]) throw oops('odd'); }); }) };
  }
  async function dig(c, gaps, stop, step) {
    while (gaps.length) {
      gaps.sort((p, q) => (q.y - q.x > p.y - p.x ? 1 : -1));
      const use = gaps.slice(0, BATCH * C.rpc.length), long = use.filter(g => g.b - g.a > SPAN).length, cuts = long ? 1 + Math.floor((BATCH * C.rpc.length - use.length) / long) : 0, qs = [];
      const plan = use.map(g => { const len = g.b - g.a, k = Math.min(cuts, Math.ceil(len / SPAN) - 1), at = qs.length, cut = Array.from({ length: k }, (_, i) => g.a + Math.floor(len * (i + 1) / (k + 1))); qs.push(...(k ? cut.map(b => sumAt(c, b)) : [logsOf(c, g)])); return { g, at, cut }; });
      const got = await ask(qs, stop, undefined, true), found = []; let why = got.why === 'node' && qs.some((_, k) => got[k] !== undefined) ? '' : got.why; // 有没问出来的：问出来的先用上，剩下的接着问；一个都没问出来才停
      for (const { g, at, cut } of plan) {
        const ok = cut.map((b, i) => [b, got[at + i]]).filter(x => x[1] !== undefined);
        if (ok.length) {
          const b = [g.a, ...ok.map(x => x[0]), g.b], v = [g.x, ...ok.map(x => toSum(x[1])), g.y], next = [];
          for (let i = 1; i < v.length; i++) { if (v[i] < v[i - 1]) throw oops('odd'); if (v[i] > v[i - 1]) next.push({ ...g, a: b[i - 1], b: b[i], x: v[i - 1], y: v[i] }); }
          gaps.splice(gaps.indexOf(g), 1, ...next); g.of.gaps.splice(g.of.gaps.indexOf(g), 1, ...next);
        } else if (!cut.length && got[at] !== undefined) {
          let rows = toRows(c, g, got[at]);
          // 一个节点给的对不上：问另一个，再回头问原来那个（也许只是刚才少给了）。都对不上，就是前面哪里切错了，底账不要了，从头认
          for (const i of [...C.rpc.keys()].filter(k => k !== got.by[at]).concat(got.by[at])) { if (rows) break; if (i === got.by[at]) await nap(2000); const a = await ask([logsOf(c, g)], stop, i, true); if (a.why === 'limit') why = 'limit'; rows = toRows(c, g, a[0]); }
          if (rows) found.push([g, rows]); else if (why !== 'limit') throw oops('odd');
        }
      }
      if (found.length) {
        const add = found.flatMap(x => x[1]), who = new Set(add.map(x => x.who)), V = vet(c, [...book.rows, ...tail, ...add].filter(x => who.has(x.who))); V.check(await ask(V.qs, stop));
        for (const [g, rows] of found) { g.of.rows.push(...rows); gaps.splice(gaps.indexOf(g), 1); g.of.gaps.splice(g.of.gaps.indexOf(g), 1); }
      }
      step(); if (why) throw oops(why);
    }
  }

  // ---------- 缓存：记在这个浏览器里，下次只认新的 ----------
  // 链、投票合约、名单合约、应用、周，有一样不同就是另一格；里面记着算到哪个区块和它的哈希。换了周，旧的那格删掉
  const HEAD = 'tapecrew-direct:', slot = c => HEAD + [C.chainId, low(C.fabx), low(C.adapter), c.app, c.week].join(':'), big = x => typeof x === 'string' && /^\d{1,30}$/.test(x), int = x => Number.isSafeInteger(x) && x >= 0;
  function save(c, o) {
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith(HEAD) && k !== slot(c)) localStorage.removeItem(k);
      localStorage.setItem(slot(c), JSON.stringify({ v: 1, to: o.to, hash: o.hash, sum: String(o.sum), rows: o.rows.map(x => [x.key, x.at, x.who, String(x.amount)]), gaps: o.gaps.map(g => [g.a, g.b, String(g.x), String(g.y)]) }));
    } catch { /* 存不了，这次打开期间照样有效 */ }
  }
  const forget = c => { book = null; tail = []; try { localStorage.removeItem(slot(c)); } catch { /* 存不了就算了 */ } };
  // 存的东西可能写坏了：样子不对就整份不要。样子对的，还要过 extend 里的几关才用
  function load(c) {
    let s; try { s = JSON.parse(localStorage.getItem(slot(c))); } catch { s = {}; } if (!s) return null;
    const keys = new Set(), ok = s.v === 1 && int(s.to) && s.to <= c.n + 5000 && H.isHash(s.hash) && big(s.sum) && Array.isArray(s.rows) && Array.isArray(s.gaps)
      && s.rows.every(x => Array.isArray(x) && /^0x[0-9a-f]{64}:0x[0-9a-f]+$/.test(x[0]) && !keys.has(x[0]) && keys.add(x[0]) && int(x[1]) && x[1] <= s.to && /^0x[0-9a-f]{40}$/.test(x[2]) && big(x[3]) && !c.accts.has(x[2]))
      && s.gaps.every(g => Array.isArray(g) && int(g[0]) && int(g[1]) && g[0] < g[1] && g[1] <= s.to && big(g[2]) && big(g[3]) && BigInt(g[2]) < BigInt(g[3]))
      && total(s.rows, x => BigInt(x[3])) + total(s.gaps, g => BigInt(g[3]) - BigInt(g[2])) === BigInt(s.sum);
    if (!ok) { forget(c); return null; }
    const o = { week: c.week, to: s.to, hash: s.hash, sum: BigInt(s.sum), rows: s.rows.map(([key, at, who, v]) => ({ key, at, who, amount: BigInt(v), week: BigInt(c.week), app: BigInt(c.app) })), gaps: [] };
    o.gaps = s.gaps.map(([a, b, x, y]) => ({ of: o, a, b, x: BigInt(x), y: BigInt(y) })); return o;
  }
  // 从哪里认起：不靠出块时间猜。往回找一个区块，Fab X 合约说那时这一周投给我们的票还是 0，它以前就不可能有漏掉的。由近到远一个个问，问到 0 就停
  async function blank(c, stop) {
    const far = Math.ceil((c.t - c.start) * 1.02) + 600; let miss = 0;
    for (const k of [1, 1.5, 2, 3, 5, 8]) {
      const b = Math.max(1, c.n - Math.ceil(far * k)), got = await ask([['eth_call', [{ to: C.fabx, data: H.encode('votes(uint256,uint256)', [c.week, c.app]) }, hex(b)]]], stop, undefined, true);
      if (got[0] === pad(0)) return { week: c.week, to: b, hash: '', sum: 0n, rows: [], gaps: [] };
      if (got.why === 'limit' || (got.why && ++miss > 1)) throw oops(got.why); if (b === 1) break;
    }
    throw oops('start');
  }
  // 底账往前挪到「最新减 20」。先核对旧的还算不算数：那个区块还是不是原来那个，那时的总数对不对，名单里每个人的票有没有超过 Fab X 记的他本周用掉的
  async function extend(c, stop) {
    const o = book; if (o.to > c.n) throw oops('low'); // 节点落后，给的区块比底账还早：底账留着，这一趟不用
    const edge = Math.max(o.to, c.n - DEEP), V = vet(c, o.rows), [now, then, was, seen, ...used] = await ask([blockAt(edge), sumAt(c, edge), blockAt(o.to), sumAt(c, o.to), ...V.qs], stop);
    if (o.hash && low(was.hash) !== low(o.hash)) throw oops('odd'); if (toSum(seen) !== o.sum) throw oops('odd'); V.check(used);
    const v = toSum(then); if (v < o.sum || v > c.direct || !H.isHash(now.hash)) throw oops('odd');
    if (v > o.sum) o.gaps.push({ of: o, a: o.to, b: edge, x: o.sum, y: v }); Object.assign(o, { to: edge, hash: now.hash, sum: v, seen: c.head }); // seen：在这个区块上核对过了，view 才拿来用
    return c.direct > v ? [{ of: { rows: tail = [], gaps: [] }, a: edge, b: c.n, x: v, y: c.direct }] : (tail = [], []);
  }

  // ---------- 合成一张榜 ----------
  let ids = new Map(), looked = '';
  function view(c) {
    const logs = book?.week === c.week && book.seen === c.head ? [...book.rows, ...tail] : [], F = H.toFab, out = mergeRows(c.rows.filter(x => x.used).map(x => ({ who: x.who, fab: F(x.used), raw: x.used })), logs, c.accts), known = total(out, x => x.all), full = known === c.all;
    for (const x of out) x.id = ids.get(x.who) ?? null; // null：还没查过他的 NFT
    return Object.assign(out, { state: full ? 'full' : 'part', n: c.n, t: c.t, week: c.week, start: c.start, app: c.app, votes: F(c.all), ours: F(c.ours), direct: F(c.direct), left: F(c.all - known) });
  }
  // 前 100 名：找出这周算在他名下、门数最多的那枚当头像。一次看 2,500 枚。名单没变，10 分钟内不重查
  async function faces(c, list) {
    const top = list.slice(0, 100).map(x => x.who), now = [c.E, Math.floor(c.t / 600), ...[...top].sort()].join(); if (!top.length || now === looked) return;
    try {
      const best = top.map(() => 0), id = top.map(() => 0);
      for (const w of await soon(Promise.all(K.range(10000, 2500).map(([a, b]) => H.lens('Faces', C.splitter, c.E, top, a + 1, b + 1))), 40000)) top.forEach((x, k) => { if (Number(w[2 * k + 1]) > best[k]) { best[k] = Number(w[2 * k + 1]); id[k] = Number(w[2 * k]); } });
      ids = new Map(top.map((x, k) => [x, id[k]])); looked = now; list.forEach(x => { x.id = ids.get(x.who) ?? null; });
    } catch { /* 没有头像就用色块 */ }
  }

  // show(榜)：读到哪说到哪。state：full 读全了；part 只读到一部分；none 名单没读全，不合并，why 是原因。busy：还在读
  // 返回 limit：这一趟的请求用完了，没怎么被拒，可以歇一会儿接着认；late：读的时候跨过了周一
  async function run(show, again) {
    const stop = { at: sent + LIMIT }, no0 = no, t0 = Date.now(); let c, end = '';
    try { c = await snapshot(stop); } catch (e) { return show(Object.assign([], { state: 'none', busy: false, why: e.why === 'accounts' || H.reverted(e) ? 'accounts' : 'node' })); }
    const say = busy => show(Object.assign(view(c), { busy })); tail = []; // 最近几块认出来的，每一趟都重新认
    if (book && book.week !== c.week) book = null;
    if (!c.direct) { if (book?.sum && book.to <= c.n) forget(c); } else {
      if (!book) say(true); let last = Date.now(); // 有底账：先核对，核对完再说，免得认出来的人先不见再回来
      // 底账对不上：扔掉，从头认一次。再对不上，这一趟就停在「只读到一部分」
      for (let i = 0; i < 2; i++) try {
        book ||= load(c) || await blank(c, stop);
        const gaps = await extend(c, stop); say(true); await dig(c, gaps.concat(book.gaps).map(g => { if (!g.of.gaps.includes(g)) g.of.gaps.push(g); return g; }), stop, () => { if (Date.now() - last > 1000) { last = Date.now(); say(true); } });
        break;
      } catch (e) { end = e.why === 'limit' && no - no0 < 10 ? 'limit' : ''; if (e.why !== 'odd' && !(e instanceof TypeError)) break; forget(c); }
      if (book?.hash) save(c, book);
    }
    const v = view(c); if (v.state === 'full') await faces(c, v); show(Object.assign(v, { busy: v.state === 'part' && end === 'limit' && again })); return c.t + (Date.now() - t0) / 1000 >= c.start + WEEK ? 'late' : end;
  }
  // 同时只有一趟。读到一半又要读（刚投完票），这趟完了再读一趟。ok 为假时（正在签名、页面在后台）停着等，不和签名抢节点
  let job = null, more = false;
  function read(show, ok = () => true) {
    free = ok; if (job) { more = true; return job; }
    return job = (async () => { for (let i = 0; ; i++) { more = false; const end = await run(show, i < 4); if (end === 'limit' && i < 4) await nap(12000); else if (!more && !(end === 'late' && !i)) return; } })().finally(() => { job = null; });
  }
  // 新读到的和页面上那张，用哪张。上一张读全了、还是这一周的，新的没读全就先留着旧的，写明是几点读到的；换了周不留
  function pick(old, v, now) {
    const keep = old?.state === 'full' && now < old.start + WEEK && v.state !== 'full' && (v.state === 'none' || v.week === old.week);
    return keep ? Object.assign(old, { old: !v.busy }) : v.state === 'none' && old?.state === 'part' && now < old.start + WEEK ? Object.assign(old, { busy: false }) : v;
  }
  return { read, pick, VOTED_TOPIC, decodeLog, mergeRows, get sent() { return sent; } };
})();
