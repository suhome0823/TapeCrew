{
const C = window.SITE, D = window.NFT_DATA, A = window.Avatar, J = Contract.todo, t = window.T, { capFor } = Contract, $ = id => document.getElementById(id), $$ = q => document.querySelectorAll(q);
const WEEK = 604800, DAY = 86400;
const fmt = (n, d = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d });
// fab 给估算用，取整；本金和要签的数用 fab2，写到两位小数，不进位
const down = n => Math.floor(n * 100 + 1e-6) / 100;
const fab = n => fmt(n, n < 1000 ? 1 : 0), fab2 = n => fmt(down(n), 2);
const exact = raw => { const s = String(raw).padStart(9, '0'), d = s.slice(-8).replace(/0+$/, ''); return BigInt(s.slice(0, -8)).toLocaleString('en-US') + (d ? '.' + d : ''); };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null && k !== '')); return e; };
const b = x => el('b', { textContent: x }), text = x => el('span', { textContent: x });
const num = i => Math.max(0, Number(String(i.value).replace(/[,，\s]/g, '')) || 0);
const short = w => (w.length > 14 ? `${w.slice(0, 6)}…${w.slice(-4)}` : w);
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);

// 一周从周一 00:00 UTC 开始。页面上的时间不跟手机的时区走，一律 UTC+8
const weekOf = t => Math.floor((t + 259200) / WEEK), monday = w => w * WEEK - 259200;
const say = (x, o) => new Date(x * 1000).toLocaleString(t('locale'), { timeZone: t('tz'), ...o }), z = () => t('z');
const day = x => say(x, { month: t.now() === 'en' ? 'short' : 'numeric', day: 'numeric' }), clock = x => say(x, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), hour = x => `${say(x, { weekday: 'short' })} ${clock(x)}`;
const when = x => (t.now() === 'en' ? `${say(x, { weekday: 'short' })}, ${day(x)}, ${clock(x)}` : `${day(x)} ${hour(x)}`), at = x => when(x) + z();

/* ---------- 奖池：和 Fab X 官网同一个算法 ---------- */
let P = { rate: C.snapshot.rate, all: C.snapshot.votes, ours: 0, reward: 0, at: Date.parse(C.snapshot.at) / 1000, chain: false, readError: false, skew: 0 };
const nowS = () => Date.now() / 1000 + P.skew;
// 这一周到周一为止的奖池：每秒产出 × 15% × 秒数；Fab X 已经定下数的，用它的数
const poolWeek = () => { const s = monday(weekOf(nowS())); return P.reward || P.rate * C.poolShare * (s + WEEK - Math.max(s, C.poolFrom)); };
// 投 x 个算得上份数的 FAB，这一周大约分到多少。added 是还没进票数的那部分
const get = (x, added = 0) => { const all = P.all + added; return all < C.minVotes || !x ? 0 : poolWeek() * C.crewCut / 100 * x / all; };

// 项目方预告退出后，两个页面最上面一直挂着日期
// 公布了新规则才出现：从哪一刻开始、改了哪几样
function ruling({ rule: r }) {
  $('rule').hidden = !r; if (!r) return;
  const x = r.nft && el('a', { href: C.explorer + r.nft, target: '_blank', rel: 'noopener noreferrer', textContent: r.name });
  $('rule').replaceChildren(ruleWords(r), ...(x ? [' ' + t('newNft'), x] : []));
}
const ruleVal = (k, n) => k === 'perGate' || k === 'baseCap' ? `${fmt(n, 2)} FAB` : `${n}%`;
const ruleWords = r => t('newRule', at(r.at), r.diff.map(([k, a, b]) => `${t(k)} ${ruleVal(k, a)} → ${ruleVal(k, b)}`).join(t('sep')));
// 首页的 90、5、5 和「再拿 5%」，跟着合约里的规则走
function drawRule() {
  for (const k of ['crew', 'ops', 'eco']) { const n = C[k + 'Cut']; $$(`[data-pct=${k}]`).forEach(e => { e.textContent = n; }); $$(`[data-bar=${k}]`).forEach(e => { e.style.flex = Math.max(n, 1); e.hidden = !n; }); }
  $('pitch').innerHTML = t('pitch', Number(C.ecoCut));
}
function leaving({ exitAt, gone, active, off: pause, pair, unproven }) { const off = active === false, bad = pair === false; $('leave').hidden = !exitAt && !gone && !off && !pause && !bad; $('leave').textContent = bad ? t('bPair') : gone ? t('bGone') : pause ? t('bPause') : off ? t(unproven ? 'bUnproven' : 'bStop') : exitAt ? t('bExit', at(exitAt)) : ''; }
async function readPool() {
  try {
    const p = C.live ? await Contract.base() : await Contract.pool();
    if (C.live) { leaving(p); ruling(p); drawRule(); }
    // 这次没读全的，票数和产出先用上次读到的；链上确认前不把快照当成当前票数
    P = { ...p, ...(p.old ? { rate: P.rate, all: P.all, ours: P.ours, reward: 0 } : {}), at: p.t, chain: true, readError: false, skew: p.t - Date.now() / 1000 };
    drawPool(); drawVote(); drawHead(); if (C.live) drawCaps();
  } catch (e) {
    P = { ...P, chain: false, readError: true };
    drawPool(); drawVote(); drawHead();
    throw e;
  }
}
function drawPool() {
  const w = P.rate * WEEK;
  $('pd').textContent = fmt(w / 7); $('pwk').textContent = fmt(w); $('pm').textContent = fmt(w * (1 - C.poolShare)); $('pw').textContent = fmt(w * C.poolShare);
  $('s3d').textContent = t('s3d', hour(monday(weekOf(nowS()) + 1)) + z());
  const status = $('proofStatus'), updated = $('proofUpdated');
  if (status) status.textContent = t(P.chain ? (P.old ? 'proofStatusFallback' : 'proofStatusLive') : P.readError ? 'proofStatusError' : 'proofStatusReading');
  if (updated) updated.textContent = P.chain ? t('proofUpdated', when(P.at)) : t(P.readError ? 'proofUpdatedUnavailable' : 'proofUpdatedReading');
}

/* ---------- 投票框：没连钱包也能算 ---------- */
let S = null, busy = false, turn = 0, touched = false, done = false;
const gatesNow = () => (S ? sum(S.nfts, n => n.gates) : 0), capNow = () => (S && S.noNft ? 0 : capFor(gatesNow()));
const stake = () => (S && S.stake) || 0, idle = () => (S && S.live ? Math.max(0, S.stake - S.used) : 0);
// 默认填：离上限还差多少，不超过钱包里有的
const room = () => Math.max(0, capNow() - stake()), fill1 = () => down(Math.min(room(), S.wallet));
function drawVote() {
  const n = down(num($('n'))), cap = capNow(), tot = stake() + n, all = P.all + n + idle(), low = all < C.minVotes, over = Math.min(n, tot - cap);
  const got = get(Math.min(tot, cap), n + idle());
  $('g').textContent = P.chain ? fmt(P.all) : '—';
  $('gl').textContent = t('boardCurrent');
  $('lim').textContent = !S || S.noNft ? '' : `${stake() ? t('voted', fab2(stake())) + '\n' : ''}${t('capIs', fmt(cap))}`;
  $('all').textContent = !P.chain ? t(P.readError ? 'boardError' : 'boardReading') : low ? t('low', fmt(C.minVotes)) : `${P.chain || C.demo ? t('boardLive') : t('boardSnapshot')}\n${day(P.at)} ${clock(P.at)}${z()}`;
  const lack = S && !C.demo && n > S.wallet, tip = $('t'); tip.hidden = !lack && !(n > 0 && over > 0);
  tip.textContent = lack ? t('lack', fab2(S.wallet)) : gatesNow() ? t('over', fmt(cap)) : t('overNone', fmt(C.baseCap));
  // 开过账户的，自动续投在「我的」里改
  const own = S && S.acct, au = $('au');
  if (!S) { au.checked = false; au.disabled = true; }
  else if (own) { au.checked = S.auto; au.disabled = true; }
  else { au.checked = true; au.disabled = false; }
  const ah = $('autoHint'); if (ah) ah.textContent = !S ? t('autoHintDisconnected') : own ? t('autoHintActive') : t('autoHintNew');
}
const setN = v => { $('n').value = fmt(v, 2); drawVote(); };
$('n').addEventListener('input', () => { touched = true; drawVote(); }); $('au').addEventListener('change', drawVote);
$('f').querySelector('.auto').addEventListener('click', e => { if (S && S.acct) { e.preventDefault(); location.hash = 'me'; } });
// 页面只在链上条件满足时开放投票；内部状态不作为产品文案展示
function can() { return C.demo || (C.live && P.chain && P.bound && P.started && !P.gone && !P.off && P.active && P.pair !== false); }
function voteReason() {
  if (!P.chain) return t(P.readError ? 'voteReadError' : 'voteLoading');
  if (P.gone) return t('nGone');
  if (P.off) return t('nPaused');
  if (P.pair === false) return t('votePair');
  if (!P.bound) return t('voteUnbound');
  if (!P.started) return t('voteNotStarted', at(P.genesis));
  if (P.active === false) return t('voteInactive');
  return can() ? t('voteReady') : t('soon');
}
function drawHead() {
  $$('[data-connect]').forEach(x => { x.textContent = t(S ? 'mine' : 'connect'); });
  const ready = can(), reason = $('voteAvailability');
  $('go').textContent = t(!P.chain ? 'voteLoadingShort' : P.gone ? 'stopped' : P.off ? 'paused' : P.active === false || P.pair === false ? 'wait' : ready ? 'vote' : 'soon');
  $('go').disabled = !ready || busy;
  if (reason) { reason.textContent = voteReason(); reason.className = 'vote-availability ' + (ready ? 'ready' : 'waiting'); }
  const guidance = $('voteGuidance'); if (guidance) guidance.textContent = t('voteGuidance');
}
function toBox() { $('f').scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); $('n').focus({ preventScroll: true }); $('n').select(); }
$('f').addEventListener('submit', async e => {
  e.preventDefault(); $('n').blur(); const n = () => down(num($('n')));
  if (!can() || busy) return;
  if (!n()) return toast(t('needAmount')); if (n() < 1) return toast(t('min1'));
  if (!S) { await connect(true); if (!S) return; }
  if (S.bad) return toast(t('partBad')); if (!S.live || shut()) return toast(t('cantNow'));
  if (!C.demo && n() > S.wallet) return toast(t('lackDot', fab2(S.wallet)));
  confirmVote(n());
});
// 点「投票」以后、去钱包之前：投多少、锁到哪天、签几次，都在这里看清楚
const rows = list => el('dl', { className: 'rows' }, ...list.filter(Boolean).map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
function confirmVote(n) {
  const cap = capNow(), old = idle(), over = Math.min(n, stake() + n - cap), auto = S.acct ? S.auto : $('au').checked, end = at(S.start + 2 * WEEK), warn = [];
  if (S.leaving && S.stake) warn.push(t('leaveCancel'));
  if (S.rule) warn.push(ruleWords(S.rule) + (S.rule.nft ? ' ' + t('newNft') + S.rule.name : ''));
  if (S.exitAt) warn.push(S.shaky ? t('exitNow') : t('exitSoon', at(S.exitAt)));
  if (old >= 0.01) warn.push(t('idle', fab2(old), S.free > 0 ? fab2(S.free) : ''));
  // 刚买来的 NFT 本周可能还算不到自己头上
  if (S.capNow < cap && S.capNow < stake() + n) warn.push(joins() + (t.now() === 'en' ? ' ' : '') + t('onlyCap', fmt(S.capNow)));
  else if (unmoved().length) warn.push(joins());
  sheet(t('confirm'), [rows([[t('rVote'), `${fab2(n)} FAB`], old >= 0.01 && [t('rIdle'), `${fab2(old)} FAB`], [t('rLock'), end], [t('auto'), t(auto ? 'on' : 'off')], [t('rSign'), t(S.acct ? 'sign2' : 'sign3')], [t('rGas'), t('gasEach')], over > 0 && [t('rOver'), t('rOverV', fab2(over))]]),
    ...warn.map(x => el('p', { className: 'warn', textContent: x })),
    el('p', { textContent: t(auto ? 'whyAuto' : 'whyOnce') })],
  [btn(t('sign'), () => act('doVote', J.vote(S.acct, n, auto, S.nfts.map(x => x.id)), { guard: still, info: { key: 'vote', n, auto }, ok: () => { done = true; touched = false; if (location.hash === '#me') { drawMe(); scrollTo(0, 0); } else location.hash = 'me'; } }), { go: true, key: 'vote-ok' }), noBtn(t('cancel'))]);
}

/* ---------- 弹出的一页 ---------- */
const dlg = $('sheet'), up = () => dlg.hasAttribute('open'); let from = null;
function sheet(title, body, foot = []) {
  $('sTitle').textContent = title; $('sBody').replaceChildren(...[].concat(body)); $('sFoot').replaceChildren(...foot); $('prog').textContent = ''; toast('');
  if (!up()) { from = document.activeElement; if (dlg.showModal) dlg.showModal(); else { dlg.classList.add('flat'); dlg.setAttribute('open', ''); } document.body.style.overflow = 'hidden'; }
  dlg.firstElementChild.scrollTop = 0; $('sClose').focus({ preventScroll: true });
}
const closeSheet = () => { if (dlg.close && !dlg.classList.contains('flat')) dlg.close(); else { dlg.removeAttribute('open'); closed(); } };
const closed = () => { document.body.style.overflow = ''; from?.focus?.({ preventScroll: true }); };
dlg.addEventListener('close', closed); $('sClose').addEventListener('click', closeSheet);
dlg.addEventListener('click', e => { if (e.target === dlg) closeSheet(); });
const btn = (label, fn, o = {}) => { const x = el('button', { type: 'button', textContent: label, className: (o.go ? 'go' : 'btn') + (o.alt ? ' alt' : ''), disabled: !!o.off || busy }); if (o.key) x.dataset.act = o.key; x.addEventListener('click', fn); return x; };
const noBtn = label => el('button', { type: 'button', className: 'no', textContent: label, onclick: closeSheet });
const toast = x => { $('toast').textContent = up() ? '' : x; $('prog').textContent = up() ? x : ''; clearTimeout(toast.t); if (x && !busy) toast.t = setTimeout(() => { $('toast').textContent = ''; }, C.demo ? 4500 : 9000); };
/* ---------- 排行榜：一页十个 ---------- */
let B = null, boardErr = false, pg = 0;
const label = x => (x.id ? `#${x.id} · ${t('gates', fmt(D.gates(x.id)))}` : t('noNft'));
const face = (x, o) => (x.id ? A.tile(x.id, o) : A.art(x.who, o));
function drawBoard() {
  const list = B || [], n = list.length, all = Math.ceil(Math.max(n, 10) / 10), open = can(); pg = Math.min(pg, Math.max(0, all - 1));
  const mine = S ? list.findIndex(x => x.who === S.me) : -1;
  const line = (x, k) => el('li', { className: k === mine ? 'you' : '' }, el('span', { className: 'r', textContent: k + 1 }), face(x, { small: true, lazy: true }), el('div', { className: 'm' }, k === mine ? t('you') : short(x.who), el('small', { textContent: label(x) })), el('span', { className: 'f', textContent: fab(x.fab) }));
  // 前三名没坐满，就把空位画出来；自己不在这一页，也接在最后
  const ghost = k => el('li', { className: 'gh' }, el('span', { className: 'r', textContent: k + 1 }), el('i', { textContent: '?' }), el('div', { className: 'm', textContent: t('empty') }), text(''));
  const empty = !open || !!B;
  $('bd').replaceChildren(...list.slice(pg * 10, pg * 10 + 10).map((x, i) => line(x, pg * 10 + i)), ...(n < 10 ? Array.from({ length: 10 - n }, (_, i) => ghost(n + i)) : []), ...(mine >= 0 && Math.floor(mine / 10) !== pg ? [line(list[mine], mine)] : []));
  $('pg').hidden = all < 2; $('pn').textContent = `${pg + 1} / ${all}`; $('pv').disabled = !pg; $('nx').disabled = pg >= all - 1;
  $('ours').hidden = !n; $('ours').textContent = t('total', fmt(n), fab(sum(list, x => x.fab)));
  $('nb').hidden = empty && n >= 10; $('nbt').hidden = !open || (!B && !boardErr);
  $('nt').textContent = !open ? t('openSoon') : !B ? t(boardErr ? 'boardErr' : 'reading') : n ? t('nextUp', n + 1) : t('firstUp');
  $('nbt').textContent = t(!B ? 'again' : n ? 'goVote' : 'firstVote');
  drawReel();
}
const turnPage = d => { pg += d; drawBoard(); $('rank').scrollIntoView(); };
$('pv').addEventListener('click', () => turnPage(-1)); $('nx').addEventListener('click', () => turnPage(1));
$('nbt').addEventListener('click', () => { if (B) toBox(); else readBoard().catch(() => {}); });
async function readBoard() {
  if (C.demo) B = window.Preview.board(); else if (C.live) try { B = await Contract.board(P.E || 0); boardErr = false; } catch (e) { boardErr = !B; if (!B) { drawBoard(); throw e; } }
  drawBoard();
}
$('q').addEventListener('submit', e => {
  e.preventDefault(); const id = parseInt($('id').value.replace(/\D/g, ''), 10) || 0, g = id ? D.gates(id) : 0, h = $('hit'); h.hidden = false;
  if (!g) return h.replaceChildren(el('p', { textContent: id ? t('notIn', id) : t('askId') }));
  $('id').blur(); const c = el('div', { className: 'nft' }); A.paint(c, A.tone(id));
  c.append(A.tile(id, { onColor: x => A.paint(c, x) }), el('div', {}, el('p', { textContent: '#' + id }), b(fmt(g)), el('small', { textContent: t('gatesWord') }), el('p', { textContent: t('capFab', fmt(capFor(g))) }))); h.replaceChildren(c);
});
// 上限对比：没有 NFT、最小的一枚、最大的一枚
function drawCaps() {
  const all = [[0, 0], ...C.shown.map(id => [id, D.gates(id)])], max = Math.max(...all.map(x => capFor(x[1])));
  $('eq').textContent = t('capEq', fmt(C.perGate));
  $('cp').replaceChildren(...all.map(([id, g]) => el('li', {}, id ? el('img', { src: C.pics[id][0], alt: '#' + id, loading: 'lazy' }) : el('span', { className: 'no0', textContent: t('none') }), el('p', {}, g ? t('gates', fmt(g)) : t('noNft'), el('b', {}, fmt(capFor(g)), el('small', { textContent: 'FAB' }))), el('u', {}, el('i', { style: `width:${capFor(g) / max * 100}%` })))));
}

/* ---------- 往期数据：点了按钮才读，一次 12 周 ---------- */
const TAB = { paid: ['pPaid', x => x.got], votes: ['pVotes', x => x.votes], crew: ['pMiners', x => x.people] }, f8 = v => Number(v) / 1e8;
let H = [], tab = 'paid', at1 = -1, pastN = 0;
const pastV = (k, x) => (x.state === 'bad' ? '–' : k === 'crew' ? fmt(x.people) : fab2(f8(TAB[k][1](x)))), span = x => t('pTo', day(x.start), day(x.end));
async function readPast(more) {
  const n = ++pastN, box = el('div', { id: 'pastBox' }, el('p', { className: 'note', textContent: t('reading') })), E = C.demo ? window.Preview.past() : C.live && P.chain && P.bound && P.started ? P.E : 0;
  if (!more) sheet(t('past'), box);
  if (!E) return box.replaceChildren(el('p', { className: 'first', textContent: C.live && P.chain && P.bound ? t('pFirst', at(P.genesis + WEEK)) : t('pSoon') }));
  // 已经发完的周不会再变，留着；别的重读
  const from = Math.max(0, more ? H[0].e - 12 : E - 12), old = new Map(H.filter(Past.final).map(x => [x.e, x])), to = more ? H[0].e : E, out = [];
  for (let e = from; e < to; e++) { if (old.has(e)) { out.push(old.get(e)); continue; } let z = e; while (z < to && !old.has(z)) z++; out.push(...await Past.read(P, e, z)); e = z - 1; }
  if (n !== pastN || !up()) return;
  H = more ? [...out, ...H] : out; if (!more) at1 = E - 1; drawPast();
}
function drawPast() {
  const box = $('pastBox'); if (!box) return; const x = H.find(w => w.e === at1) || H[H.length - 1], mine = e => S && S.weeks.find(w => w.e === e);
  const state = w => (w.state === 'wait' ? t('pWait') : w.state === 'none' ? t('pNone') : w.state === 'bad' ? t('pBad') : w.left ? t('pLeft', fmt(w.left)) : '');
  const tabs = el('div', { className: 'seg' }, ...Object.keys(TAB).map(k => { const y = el('button', { type: 'button', textContent: t(TAB[k][0]), className: k === tab ? 'on' : '', onclick: () => { tab = k; drawPast(); } }); y.setAttribute('aria-pressed', k === tab); return y; }));
  const bars = Past.bars(H, { on: x.e, pick: e => { at1 = e; drawPast(); }, parts: w => [['', tab === 'crew' ? w.people : f8(TAB[tab][1](w))]], name: w => `${t('pWeek', w.e + 1, '')}: ${pastV(tab, w)}` });
  bars.setAttribute('role', 'group'); bars.setAttribute('aria-label', t('pTurn'));
  box.replaceChildren(tabs, el('p', { className: 'pk' }, el('small', { textContent: (C.demo ? t('eg') + ' · ' : '') + t('pWeek', x.e + 1, span(x)) }), b(pastV(tab, x)), text(tab === 'paid' ? 'FAB' : '')), bars, el('p', { className: 'ax' }, text(t('pWeek', H[0].e + 1, '')), H.length > 1 ? text(t('pWeek', H[H.length - 1].e + 1, '')) : ''),
    H.some(w => w.state === 'bad') ? el('div', { className: 'say' }, el('p', { textContent: t('pErr') }), btn(t('again'), () => readPast())) : '',
    el('ol', { className: 'wks' }, ...[...H].reverse().map(w => { const m = mine(w.e), s = state(w), k = w.state === 'bad'; return el('li', {}, el('div', {}, b(t('pWeek', w.e + 1, '')), el('small', { textContent: span(w) })), el('div', {}, k || w.state !== 'in' ? '' : b(fab2(f8(w.got)) + ' FAB'), k ? '' : el('small', { textContent: t('pRow', fmt(w.people), fab2(f8(w.votes))) }), s ? el('small', { textContent: s }) : ''), m && m.votes ? el('p', { textContent: m.due || m.wait ? t('pYouWait', fab2(m.votes), fab2(m.counted)) : t('pYou', fab2(m.votes), fab2(m.counted), fab2(m.paid)) }) : ''); })),
    H[0].e ? btn(t('pOlder'), e => { e.target.disabled = true; readPast(true); }, { alt: true, key: 'past-more' }) : '');
}
$('past').addEventListener('click', () => readPast());

/* ---------- 首屏滚动的头像：固定两枚，榜上前十，下一个空位。够 3 张就排成一长条接着滚 ---------- */
const reel = $('reel'), L = reel.children, hero = $('hero'), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
let N = 0, pool = [], base = 0, cur = -1, rest = 0, hold = 0, wide = innerWidth, late, lit, still0, shown = '';
function cards() {
  const v = (B || []).slice(0, 10).map((x, i) => ({ ...x, t: 'v', n: i + 1 })), n = B || !can() ? (B || []).length : 10;
  // 固定的两枚永远排最前；它的主人也上了榜，就带上名次
  const o = C.pins.map(id => { const k = v.findIndex(x => x.id === id); return k < 0 ? { t: 'p', id } : v.splice(k, 1)[0]; }).concat(v);
  if (n < 10) o.push({ t: 'i', n: n + 1 }); return o;
}
function card(x, copy) {
  const li = el('li', { className: x.t === 'v' ? 'vt' : x.t === 'p' ? 'pc' : '' }); if (copy) li.setAttribute('aria-hidden', 'true');
  if (x.t === 'i') { const k = el('button', { type: 'button', className: 'inv', disabled: !can(), onclick: toBox }, el('i', { textContent: x.n }), el('strong', { textContent: t('openPlace', x.n) }), text(t(can() ? 'goVote' : 'soon'))); if (copy) k.tabIndex = -1; li.c = '#ffce3a'; li.append(k); return li; }
  const f = face(x, { onColor: c => { li.c = c; if (L[cur] === li) tint(c); } }); li.c = x.id ? A.tone(x.id) : A.own(x.who);
  li.append(f, el('p', {}, b(x.t === 'v' ? t('place', x.n) : '#' + x.id), text(x.t === 'v' ? t('votes', fab(x.fab)) : t('gates', fmt(D.gates(x.id)))))); return li;
}
const tint = c => { A.paint(hero, c); if ($('me').hidden) document.querySelector('meta[name=theme-color]').content = c; };
const mid = i => L[i].offsetLeft + L[i].offsetWidth / 2 - reel.offsetWidth / 2 - reel.offsetLeft;
// 底色等手指过了这张、停稳一点再换：快滑时不一路闪，也不留着上一张的颜色慢慢退
function spot(now) {
  const m = mid(0), step = (mid(L.length - 1) - m) / (L.length - 1), a = Math.max(0, Math.min(L.length - 1, Math.round((reel.scrollLeft - m) / step)));
  if (!step || a === cur) return; lit?.classList.remove('on'); fill(a); cur = a; lit = L[a]; lit.classList.add('on'); clearTimeout(late); if (now) tint(L[a].c); else late = setTimeout(() => tint(L[cur].c), 90);
}
function jump(i) { fill(i); reel.classList.add('still'); reel.scrollTo({ left: mid(i), behavior: 'instant' }); spot(true); void reel.offsetWidth; reel.classList.remove('still'); }
// 长条有 600 个位置，只有当前这张前后几张是真卡片，滑到哪就把看不见的那头挪过来。
// 不用滚到头再跳回去：手机上一跳，整排头像会空一下
const hole = () => { const li = el('li'); li.setAttribute('aria-hidden', 'true'); return li; };
function fill(a) {
  const n = pool.length, w = (n - 1) >> 1;
  for (let i = Math.max(0, a - w); i <= Math.min(L.length - 1, a + w); i++) { const p = pool[i % n]; if (L[i] === p) continue; if (p.parentNode) p.replaceWith(hole()); L[i].replaceWith(p); }
}
// 离两头不到 20 张才挪回中间，手指按着不挪
const wrap = () => { if (hold || !base || $('home').hidden || (cur >= 20 && cur < L.length - 20)) return; jump(base + cur % pool.length); };
function drawReel() {
  const o = cards(), key = JSON.stringify([o.map(x => [x.t, x.id, x.who, x.n, x.fab]), can(), t.now()]); if (key === shown || hold || $('home').hidden) return;
  const at = shown && o.length === N ? cur % N : 0; shown = key; N = o.length; cur = -1; reel.classList.toggle('few', N < 6);
  pool = Array.from({ length: N < 3 ? 1 : Math.ceil(15 / N) }, (_, k) => o.map(x => card(x, k > 0))).flat(); base = N < 3 ? 0 : pool.length * Math.round(300 / pool.length);
  reel.replaceChildren(...(base ? Array.from({ length: base * 2 }, hole) : pool)); jump(base + at); rest = Date.now() + 2400;
}
let settle;
reel.addEventListener('scroll', () => { spot(); clearTimeout(settle); settle = setTimeout(wrap, 180); }, { passive: true });
reel.addEventListener('touchstart', () => { hold = 1; clearTimeout(settle); }, { passive: true });
['touchend', 'touchcancel'].forEach(e => reel.addEventListener(e, v => { if ([...v.touches].some(x => reel.contains(x.target))) return; hold = 0; clearTimeout(settle); settle = setTimeout(wrap, 400); }, { passive: true }));
['pointerdown', 'touchstart', 'wheel', 'keydown'].forEach(e => reel.addEventListener(e, () => { rest = Date.now() + 6000; }, { passive: true }));
// 手机上地址栏收起也算一次 resize，只有宽度变了才重新对齐
addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; if (cur >= 0 && !$('home').hidden) jump(cur); });
setInterval(() => { if (document.hidden || calm || Date.now() < rest || hold || up() || $('home').hidden || document.activeElement === $('n') || scrollY > hero.offsetHeight * .6) return; reel.scrollTo({ left: mid((cur + 1) % L.length), behavior: 'smooth' }); }, 2600);

/* ---------- 连钱包 ---------- */
async function load() { S = C.demo ? window.Preview.user() : await Contract.user(Chain.me); }
// stay：从投票框来的，连上以后留在原地接着投
async function connect(stay) {
  if (busy) return; busy = true;
  $$('[data-connect]').forEach(x => { x.textContent = t('connecting'); });
  try {
    if (!C.demo) { toast(t('okConnect')); await Chain.connect(); toast(t('finding')); }
    await load(); busy = false;
    // 读的时候换了账户：这份数据不是现在这个钱包的
    if (!C.demo && S.me !== Chain.me) { S = null; throw Object.assign(new Error('switched'), { say: t('switched') }); }
    toast(''); if (!touched && !stay) $('n').value = fmt(fill1(), 2); if (!stay) { location.hash = 'me'; route(); }
  } catch (e) { busy = false; if (!Chain.me) S = null; const cancelled = !Chain.me && (e?.code === 4001 || /reject|denied/i.test(e?.message || '')); toast(cancelled ? t('connectCancelled') : Chain.explain(e)); }
  drawHead(); drawVote(); drawBoard();
}
$$('[data-connect]').forEach(x => x.addEventListener('click', () => { if (S) location.hash = 'me'; else connect(); }));
$('who').addEventListener('click', () => sheet(t('wallet'), el('dl', { className: 'addr' }, el('dd', { textContent: S.me })), [btn(t('leave'), () => { Chain.drop(); home(); }, { go: true, alt: true })]));
// 换了账户就回首页。正签到一半的，等那一笔停下来再收拾（在 act 里）
const home = () => { S = null; turn++; touched = false; $('n').value = '100'; if (up()) closeSheet(); location.hash = ''; route(); drawHead(); drawVote(); drawBoard(); };
Chain.onSwitch(() => { if (!busy) home(); });
function route() {
  const me = location.hash === '#me' && !!S;
  if ($('me').hidden === !me && $('home').hidden === me) return;
  $('home').hidden = me; $('me').hidden = !me; if (!me) done = false; scrollTo(0, 0);
  if (me) drawMe(); else { drawVote(); shown = ''; drawReel(); }
}
addEventListener('hashchange', route);

// 每个按钮都走这里：逐笔发交易，结束后重读链上状态
// guard：每次签名前再看一眼情况变了没有，变了就停下。ok：全部成功以后做什么。info 只给预览用
async function act(kind, steps, { guard, ok: then, info } = {}) {
  if (busy) return false; const name = t(kind);
  if (C.demo) { S = window.Preview.act(info, S); if (up()) closeSheet(); toast(t('demoAct', steps.length)); then?.(); drawMe(); drawVote(); readBoard(); return true; }
  busy = true; turn++; lock(true);
  let end, ok = false, shutNow = false, left = '', plain = false;
  try {
    for (const [i, s] of steps.entries()) { const cur = t('step', name, i + 1, steps.length); toast(cur); left = s.left || ''; if (guard) await guard(); await s(x => toast(`${cur} ${x}`)); }
    end = t('done'); ok = true;
  } catch (e) { end = Chain.explain(e).replace(/([^。.])$/, t.now() === 'en' ? '$1.' : '$1。'); shutNow = e.pending || e.close; plain = !!e.plain; if (left && !e.pending && !e.noLeft) end += (t.now() === 'en' ? ' ' : '') + left; }
  let more = '';
  if (!Chain.me) { busy = false; lock(false); home(); toast(t('result', name, end)); return false; }
  try { S = await Contract.user(Chain.me); if (shutNow && !plain) more = t('now', fab2(S.stake)); } catch { more = t('stale'); }
  busy = false; lock(false);
  if (!Chain.me) { home(); toast(t('result', name, end)); return false; }
  // 没等到结果，或者情况变了：把表单关掉，免得照着旧的数再点一次
  if ((ok || shutNow) && up()) closeSheet();
  if (ok) then?.();
  toast(t('result', name, end + more)); drawMe(); drawHead(); drawVote(); readPool().then(() => { if (S && !busy && !up()) drawMe(); }).catch(() => {}); readBoard().catch(() => {});
  return ok;
}
const lock = on => { $$('.btn,.go,.ar .sw').forEach(x => { if (on) { x.dataset.was = x.disabled ? 1 : ''; x.disabled = true; } else x.disabled = !!x.dataset.was; }); };

/* ---------- 我的 ---------- */
// 一枚 NFT 一周只算在一个钱包名下：刚买来的，这周可能还算卖家的
// 开过户的人后来买的，要赶在周一换周之前记一下；没开过户的，开户时会一起记
const start = e => S.genesis + e * WEEK;
const unmoved = () => (S.acct && S.started ? S.nfts.filter(n => !n.noted && !n.free) : []);
const joins = () => (unmoved().length ? t('joinMiss', unmoved().length, at(start(S.E + 1))) : t('joinLater', at(start(S.E + 1))));
const shut = (x = S) => !!x.bad || !x.bound || !x.started || x.gone || x.off || x.active === false || x.pair === false;
// 投票、续投、打开自动续投之前，重新读一遍：能不能投、是不是还在这一周、有没有新的退出预告
async function still() {
  if (!Chain.me) throw Object.assign(new Error('switched'), { say: t('eSwitch'), close: true });
  const x = await Contract.base(), stop = k => Object.assign(new Error('changed'), { say: t(k), close: true });
  if (shut(x)) throw stop(x.pair === false ? 'bPair' : x.gone ? 'gGone' : x.off ? 'gPause' : x.active === false ? 'gAway' : 'gCant');
  if (x.week !== S.week) throw stop('gWeek');
  if (JSON.stringify([x.present, x.rule]) !== JSON.stringify([S.present, S.rule])) throw stop('gRule');
  if (x.shaky && !S.shaky || x.exitAt && !S.exitAt) throw stop('gExit');
}
// 每枚是本周已经生效，还是下周才算他的。没投过票、第一周没开始的，不写
const state = n => (!S.live || !S.acct || !S.started || S.bad ? '' : t(n.now ? 'inNow' : n.free ? 'inWait' : 'inNext'));
const nftCard = (n, o) => el('li', {}, A.tile(n.id, o), state(n) ? el('span', { className: n.now ? 'st' : 'st new', textContent: state(n) }) : '', el('p', {}, text('#' + n.id), el('b', {}, fmt(n.gates), ' ' + t('gatesShort'))));
function drawMe() {
  if (!S || $('me').hidden) return;
  const g = gatesNow(), cap = capNow(), n = S.nfts, have = $('have'), key = S.me + cap + (S.noNft ? '?' : n.map(x => x.id + state(x)).join());
  $('who').textContent = short(S.me); $('meh').textContent = t(done ? 'voteDone' : 'mine');
  // 头像只在 NFT 或上限变了的时候重画
  if (have.dataset.key !== key) {
    have.dataset.key = key; have.className = n.length < 2 ? 'solo' : ''; const top = n[0], paint = c => { A.paint($('mid'), c); if (!$('me').hidden) document.querySelector('meta[name=theme-color]').content = c; };
    paint(top ? A.tone(top.id) : A.own(S.me)); const more = n.length - 6, strip = el('ul', { className: 'strip' });
    if (S.noNft) strip.append(el('li', {}, A.art(S.me), el('p', {}, t('unread'))));
    else if (!n.length) strip.append(el('li', {}, A.art(S.me), el('p', {}, t('noNft'), b(t('canVote')))));
    else strip.append(...n.slice(0, more === 1 ? 7 : 6).map((x, k) => nftCard(x, k ? {} : { onColor: paint })), ...(more > 1 ? [el('li', { style: 'width:auto;background:none' }, el('button', { type: 'button', className: 'rest', id: 'rest', textContent: t('moreNft', fmt(more)), onclick: allNfts }))] : []));
    have.replaceChildren(strip, el('dl', { className: 'sums' }, g ? el('div', {}, el('dt', { textContent: n.length > 1 ? t('gatesOf', fmt(n.length)) : t('gatesOne') }), el('dd', { id: 'mGates', textContent: fmt(g) })) : '', el('div', {}, el('dt', { textContent: t('capLabel') }), el('dd', { id: 'mCap', textContent: S.noNft ? '–' : fmt(cap) }))));
  }
  const currentCap = S.noNft ? C.baseCap : cap;
  $('sum').replaceChildren(...(S.live ? mineLive(cap) : [el('div', { className: 'col' }, nums([[t('inWallet'), fab2(S.wallet)], [t('capCurrent'), fmt(currentCap)]]), note('vote', t('notOpen')))]));
}
const nums = list => el('dl', { className: 'two' }, ...list.map(([k, v, id]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v, className: String(v).length > 7 ? 'long' : '', ...(id ? { id } : {}) }))));
const note = (k, v, ...acts) => { const x = el('div', { className: 'say' }, el('p', { textContent: v }), ...acts); x.dataset.k = k; return x; };
function allNfts() {
  sheet(t('nfts', fmt(S.nfts.length)), [el('p', { textContent: t('nftSum', fmt(gatesNow()), fmt(capNow())) }),
    el('ul', { className: 'list' }, ...S.nfts.map((x, k) => el('li', {}, A.tile(x.id, { small: true, lazy: k > 11 }), el('span', {}, '#' + x.id, state(x) ? el('small', { textContent: state(x) }) : ''), el('b', {}, fmt(x.gates), el('small', { textContent: t('gatesShort') })))))]);
}
// 不平常的情况才写字：投不了、有票没投上、NFT 还算在别人名下
function voteNote(need) {
  const now = need > 0 ? t('nNeed', fab2(need)) : t('nUsed', fab2(S.used));
  if (S.bad) return t('nBad'); if (S.pair === false) return t('bPair'); if (!S.bound) return t('nUnbound'); if (!S.started) return t('nFirst', at(S.genesis)); if (S.gone) return t('nGone');
  if (S.off) return t('nPaused', S.used && S.active ? fab2(S.used) : ''); if (S.active === false) return t(S.unproven ? 'nAwayUnproven' : 'nAwayOther') + t('nAway');
  if (!S.stake) return ''; if (S.shaky) return now + (need > 0 ? t('nShakyHold') : '') + t('nShaky'); if (S.stake < 1) return now + t('nTiny');
  return need > 0 ? now + t(!S.auto ? 'nNoAuto' : need < 1 ? 'nSmall' : 'nAuto') : '';
}
function mineLive(cap) {
  const need = S.stake - S.used, one = [], two = [], fresh = !S.stake;
  const currentCap = S.noNft ? C.baseCap : cap;
  one.push(nums(fresh ? [[t('staked'), '0', 'mStake'], [t('capCurrent'), fmt(currentCap), 'mCapCurrent']] : [[t('staked'), S.stake >= 1e5 ? fmt(Math.floor(S.stake)) : fab2(S.stake), 'mStake'], [t('capCurrent'), fmt(currentCap), 'mCapCurrent']]));
  const vt = voteNote(need); if (vt) one.push(note('vote', vt, S.acct && need > 0 && !shut() ? btn(t('recast'), recast, { key: 'recast' }) : ''));
  const later = S.started && !S.bad && S.capNow < cap, miss = S.acct ? S.nfts.filter(n => !n.noted) : [], free = miss.filter(n => n.free).length;
  if (later || miss.length) one.push(note('nft', `${later ? joins() + t('capWeek', fmt(S.capNow)) : ''}${free ? t('free', free) : ''}${miss.length ? t('noteHow') : ''}`.trim(), miss.length ? btn(t('note'), () => act('doNote', J.note(miss.map(n => n.id)), { info: { key: 'note' } }), { key: 'note' }) : ''));

  if (S.acct) {
    const on = S.auto, sw = el('button', { type: 'button', className: 'sw', disabled: busy || (!on && shut()), onclick: () => (on ? act('doOff', J.auto(S.acct, false), { info: { key: 'auto', on: false } }) : autoOn()) });
    sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', on); sw.setAttribute('aria-label', t('auto')); sw.dataset.act = 'auto';
    one.push(el('div', { className: 'ar' + (on ? '' : ' off'), id: 'ar' }, el('div', {}, el('span', {}, b(t('auto')), el('strong', { textContent: t(on ? 'arOn' : 'arOff') })), sw),
      el('p', { textContent: t(fresh ? on ? 'arOnFresh' : 'arOffFresh' : on ? 'arOnD' : S.free > 0 && !S.used ? 'arFree' : 'arOffD') })));
  }
  one.push(el('div', { style: 'margin-top:14px' }, btn(t(S.gone ? 'stopped' : S.off ? 'paused' : S.active === false || S.pair === false ? 'wait' : S.bad ? 'badVote' : fresh ? 'goVote' : 'more'), () => { touched = false; $('n').value = fmt(fill1(), 2); location.hash = ''; route(); drawVote(); toBox(); }, { go: true, alt: !fresh && !shut(), off: shut(), key: 'vote' })));

  if (!fresh) two.push(...takeBack(need));
  const list = S.weeks.map(w => !(w.paid || w.due || w.wait) ? el('li', { className: 'paid' }, text(t('week', day(start(w.e)))), b('0'), text(t(w.none ? 'noIncome' : 'notCounted'))) : el('li', { className: 'paid' }, text(t('week', day(start(w.e)))), w.wait ? text(t('waitSettle')) : b(fab2(w.paid + w.due)),
    w.due || w.wait ? btn(t('payNow'), () => act('doPay', J.payNow(S.me, w), { info: { key: 'pay', e: w.e } }), { alt: true, key: 'pay-now' }) : text(t('isPaid'))));
  two.push(el('section', { id: 'paid' }, el('h2', { textContent: t('paid') }), list.length ? el('ol', {}, ...list.slice(0, 8), list.length > 8 ? el('li', { className: 'paid' }, btn(t('older', list.length - 8), e => e.target.parentNode.replaceWith(...list.slice(8)), { alt: true, key: 'older' })) : '') : el('p', { className: 'note', textContent: t('paidWhen', hour(monday(S.week + 1)) + z()) })));
  if (S.used) two.push(el('p', { className: 'note seen', id: 'seen' }, t('seen') + ' ', S.acct && !C.demo ? el('a', { href: C.explorer + S.acct, target: '_blank', rel: 'noopener noreferrer', textContent: t('seeAcct') }) : ''));
  return [el('div', { className: 'col' }, ...one), el('div', { className: 'col' }, ...two)];
}
// 投过票的 FAB 锁到下一周结束：这周投过的，再过两个周一；只有上周投过的，下个周一
const unlock = () => S.start + (S.used > 0 ? 2 : 1) * WEEK;
function takeBack(need) {
  const free = S.free > 0, rest = S.stake - S.free >= 0.01, end = at(unlock()), p = (x, c = '') => el('p', { className: c, textContent: x }), box = el('div', { id: 'wd', className: 'wd' + (S.leaving ? ' bye' : '') });
  // 两批到期不一样：这周没投的那部分，早一周解锁
  const part = !free && need >= 0.01 && S.used > 0 ? t('wPart', fab2(need), when(S.start + WEEK)) : '';
  if (S.leaving) box.append(el('strong', { textContent: t('byeOn') }), p(free ? t('byeNow', exact(S.freeRaw)) + (rest ? t('byeRest', fab2(S.stake - S.free), end) : '') : t('byeAt', end) + part), S.stake < 1 ? p(t('byeTiny')) : '', p(t('byeVoid'), 'note'), need < 0.01 && S.stake >= 1 && !shut() ? p(t('byeHand'), 'note') : '');
  else if (free) box.append(p(t('wFree', exact(S.freeRaw)) + (rest ? t('wRest', fab2(S.stake - S.free)) : '') + (S.auto && need >= 1 && !shut() ? t('wAgain') : '')));
  if (free) box.append(btn(t('take', exact(S.freeRaw)), () => act('doBack', J.withdraw(S.acct, S.freeRaw), { info: { key: 'withdraw' } }), { go: true, key: 'withdraw' }));
  if (!S.leaving && (!free || rest)) box.append(...(free ? [] : [p(t('leaveD', end) + part)]), btn(t('leaveBtn'), leave, { go: true, alt: free, key: 'leave' }));
  if (!S.leaving && S.auto) box.append(btn(t('offBtn'), () => act('doOff', J.auto(S.acct, false), { info: { key: 'auto', on: false } }), { go: true, alt: true, key: 'off' }), p(t('offD'), 'note'));
  return [el('h2', { textContent: t('how') }), box];
}
const leave = () => sheet(t('leaveBtn'), [rows([[t('rBack'), `${fab2(S.stake - S.free)} FAB`], [t('rUnlock'), at(unlock())], [t('rSign'), t('once')], [t('rGas'), t('gasOne')]]), el('p', { textContent: t('leaveP') }), el('p', { textContent: t('leaveVoid') })],
  [btn(t('sign'), () => act('doLeave', J.leave(S.acct), { info: { key: 'leave' } }), { go: true, key: 'leave-ok' }), noBtn(t('cancel'))]);
const undo = () => (S.leaving && S.stake ? [el('p', { className: 'warn', textContent: t('leaveCancel') })] : []);
const recast = () => sheet(t('recastT'), [rows([[t('recast'), `${fab2(S.stake - S.used)} FAB`], [t('rLock'), at(S.start + 2 * WEEK)], [t('rSign'), t('once')], [t('rGas'), t('gasOne')]]), S.exitAt ? el('p', { className: 'warn', textContent: S.shaky ? t('exitNow') : t('exitSoon', at(S.exitAt)) }) : '', ...undo()].filter(Boolean),
  [btn(t('sign'), () => act('doRecast', J.recast(S.acct), { guard: still, info: { key: 'recast' } }), { go: true, key: 'recast-ok' }), noBtn(t('cancel'))]);
const autoOn = () => sheet(t('autoT'), [el('p', { textContent: t('autoP', `${say(S.start + DAY, { weekday: 'long' })} ${clock(S.start + DAY)}${z()}`, fab2(S.stake)) }), rows([[t('rSign'), t('once')], [t('rGas'), t('gasOne')]]), ...undo()],
  [btn(t('sign'), () => act('doOn', J.auto(S.acct, true), { guard: still, info: { key: 'auto', on: true } }), { go: true, key: 'auto-ok' }), noBtn(t('cancel'))]);

/* ---------- 语言：字都在 lang.js ---------- */
function drawWords() {
  document.documentElement.lang = t.now() === 'en' ? 'en' : 'zh-CN'; document.title = t('title', C.name); document.querySelector('meta[name=description]').content = t('desc');
  $$('[data-t]').forEach(e => { e.textContent = t(e.dataset.t, ...(e.dataset.n ? [e.dataset.n] : [])); });
  drawRule();
  // 这几句里有换行和不断开的词，是 lang.js 里写好的，不含别处来的字
  $$('[data-h]').forEach(e => { e.innerHTML = t(e.dataset.h); });
  $$('[data-a]').forEach(e => e.setAttribute('aria-label', t(e.dataset.a))); $('id').placeholder = t('find');
  $$('.lang').forEach(e => { e.textContent = t('other'); e.setAttribute('aria-label', t('otherName')); });
  $('src').textContent = t(C.source ? 'sourceLive' : 'sourceSoon');
  [['proofFabAddr', 'proofFabLink', C.fab], ['proofVoteAddr', 'proofVoteLink', C.fabx], ['proofCrewAddr', 'proofCrewLink', C.adapter]].forEach(([id, link, address]) => {
    const a = $(id), l = $(link);
    if (a) { a.textContent = address; a.href = C.explorer + address; }
    if (l) l.href = C.explorer + address;
  });
}
$$('.lang').forEach(x => x.addEventListener('click', () => {
  if (busy) return; t.set(t.now() === 'en' ? 'zh' : 'en'); toast(''); $('hit').hidden = true; delete $('have').dataset.key;
  drawWords(); if (C.live && P.chain) { leaving(P); ruling(P); } drawPool(); drawVote(); drawHead(); drawCaps(); drawBoard(); drawMe();
}));

/* ---------- 开始 ---------- */
if (location.hash === '#me') history.replaceState(null, '', ' ');
drawWords(); drawPool(); drawVote(); drawHead(); drawCaps(); drawBoard();
// 「我的」跟着链走：换周、暂停、改收款、预告退出，马上重读；平时两分钟重读一次；有一笔没结果的，每次都读
let readAt = 0, reading = false;
const facts = x => [x.week, x.active, x.off, x.gone, x.shaky, x.bound, x.started, x.exitAt, x.pair, x.unproven, JSON.stringify([x.present, x.rule])].join();
async function again() {
  if (!S || !S.live || C.demo || busy || reading) return;
  const moved = P.chain && facts(P) !== facts(S); if (!moved && !S.bad && Date.now() - readAt < 120000 && !await Chain.waiting().catch(() => false)) return;
  const at = ++turn, me = S.me; reading = true; let s; try { s = await Contract.user(me); } finally { reading = false; } if (at !== turn || busy || !S || S.me !== me) return;
  S = s; readAt = Date.now();
  // 看到一半情况变了：确认框里的数是旧的，关掉
  if (moved && up() && ['confirm', 'recastT', 'autoT', 'leaveBtn'].map(k => t(k)).includes($('sTitle').textContent)) { closeSheet(); toast(t('changed')); }
}
const refresh = () => { if (document.hidden) return; readPool().then(drawBoard).catch(() => {}).then(again).then(() => { if (S && !busy && !up()) { drawMe(); drawVote(); } }).catch(() => {}); };
refresh(); readBoard().catch(() => {});
setInterval(refresh, 30000); setInterval(() => { if (!document.hidden && C.live) readBoard().catch(() => {}); }, 120000);
document.addEventListener('visibilitychange', refresh);
if (C.demo) window.Preview.start({ reload: () => { pg = 0; shown = ''; readBoard(); }, user: s => { S = s; $('eg').hidden = false; $('n').value = '100'; drawHead(); drawVote(); }, me: ok => { done = !!ok; drawMe(); if (location.hash !== '#me') location.hash = 'me'; else drawMe(); }, home: () => { location.hash = ''; } });
}
