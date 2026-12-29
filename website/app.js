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
const num = i => Math.max(0, Number(window.BemSwap.plain(i.value)) || 0);
const short = w => (w.length > 14 ? `${w.slice(0, 6)}…${w.slice(-4)}` : w);
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);

// 一周从周一 00:00 UTC 开始。页面上的时间不跟手机的时区走，一律 UTC+8
const weekOf = t => Math.floor((t + 259200) / WEEK), monday = w => w * WEEK - 259200;
const say = (x, o) => new Date(x * 1000).toLocaleString(t('locale'), { timeZone: t('tz'), ...o }), z = () => t('z');
const day = x => say(x, { month: t.now() === 'en' ? 'short' : 'numeric', day: 'numeric' }), clock = x => say(x, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), hour = x => `${say(x, { weekday: 'short' })} ${clock(x)}`;
const when = x => (t.now() === 'en' ? `${say(x, { weekday: 'short' })}, ${day(x)}, ${clock(x)}` : `${day(x)} ${hour(x)}`), at = x => when(x) + z();

/* ---------- 奖池：和 Fab X 官网同一个算法 ---------- */
let P = { rate: C.snapshot.rate, all: C.snapshot.votes, ours: 0, reward: 0, at: Date.parse(C.snapshot.at) / 1000, seen: 0, chain: false, readError: false, skew: 0 };
// seen：票数和产出最近一次真从链上读到的时间，0 是还没读到过。没读到过就不显示数，不拿快照当现在的
const nowS = () => Date.now() / 1000 + P.skew;
// 这一周到周一为止的奖池：每秒产出 × 15% × 秒数；Fab X 已经定下数的，用它的数
const poolWeek = () => { const s = monday(weekOf(nowS())); return P.reward || P.rate * C.poolShare * (s + WEEK - Math.max(s, C.poolFrom)); };
// 投 x 个算得上份数的 FAB，这一周大约分到多少。added 是还没进票数的那部分
const get = (x, added = 0) => { const all = P.all + added; return all < C.minVotes || !x ? 0 : poolWeek() * C.crewCut / 100 * x / all; };
// 年化用整周的产出推 52 周，不拿这一周的数直接乘：第一周的奖池不满 7 天，乘出来偏低；已经定下、含往周转来的奖，乘出来偏高
const getYear = (x, added = 0) => P.rate * C.poolShare * WEEK * C.crewCut / 100 * x / (P.all + added) * 52;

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
    P = { ...p, ...(p.old ? { rate: P.rate, all: P.all, ours: P.ours, reward: 0 } : {}), at: p.t, seen: !p.old ? p.t : P.week === p.week ? P.seen : 0, chain: true, readError: false, skew: p.t - Date.now() / 1000 };
    drawPool(); drawVote(); drawHead(); if (C.live) drawCaps();
  } catch (e) {
    P = { ...P, chain: false, readError: true };
    drawPool(); drawVote(); drawHead(); drawBoard();
    throw e;
  }
}
function drawPool() {
  const w = P.rate * WEEK, big = x => (P.seen || C.demo ? fmt(x) : '—');
  $('pd').textContent = big(w / 7); $('pwk').textContent = big(w); $('pm').textContent = big(w * (1 - C.poolShare)); $('pw').textContent = big(w * C.poolShare);
  $('s3d').textContent = t('s3d', hour(monday(weekOf(nowS()) + 1)) + z());
  const status = $('proofStatus'), updated = $('proofUpdated');
  if (status) status.textContent = t(P.chain ? (P.old ? 'proofStatusFallback' : 'proofStatusLive') : P.readError ? 'proofStatusError' : 'proofStatusReading');
  if (updated) updated.textContent = P.chain ? t('proofUpdated', when(P.at)) : t(P.readError ? 'proofUpdatedUnavailable' : 'proofUpdatedReading');
}

/* ---------- 投票框：没连钱包也能算 ---------- */
let S = null, busy = false, turn = 0, touched = false, done = false, fromMe = false;
const gatesNow = () => (S ? sum(S.nfts, n => n.gates) : 0), capNow = () => (S && S.noNft ? 0 : capFor(gatesNow()));
// 参没参与，只看账户里存了多少，不看开没开过账户：开了户、授权那步取消的，stake 还是 0，不算参与。
// 没参与：自动续投是用户在这台设备上的选择，改它不用签名，投票时带上链。参与以后：以链上为准，改它要签名
const joined = () => !!S && S.stake > 0;
const wishKey = me => `tapecrew-auto:${C.chainId}:${String(C.adapter).toLowerCase()}:${me}`, held = new Map();
let guest = null; // 还没连钱包时的选择，连上以后归到那个钱包
const wish = me => { let v = null; try { v = localStorage.getItem(wishKey(me)); } catch { /* 有的浏览器不给存 */ } return v === '1' ? true : v === '0' ? false : held.get(me) ?? null; };
const keep = (me, on) => { held.set(me, on); try { localStorage.setItem(wishKey(me), on ? '1' : '0'); } catch { /* 存不了，这次打开期间照样有效 */ } };
const forget = me => { held.delete(me); try { localStorage.removeItem(wishKey(me)); } catch { /* 同上 */ } };
// 没选过的：开过户的照链上记的，没开过的默认开
const autoNow = () => (!S ? guest ?? true : joined() ? S.auto : wish(S.me) ?? (S.acct ? S.auto : true));
// 开过账户、没投过，选的和链上记的不一样：投票前要多签一次改过来
const fixAuto = () => !!S && !!S.acct && !joined() && S.auto !== autoNow();
// 读到新状态都从这里进。参与以后本地的选择就作废，免得取回以后又冒出来
const take = s => { S = s; if (joined()) forget(S.me); };
function setAuto(on) {
  if (busy || on === autoNow()) return drawVote();
  if (joined()) return on ? autoOn() : act('doOff', J.auto(S.acct, false), { info: { key: 'auto', on: false } });
  if (S) keep(S.me, on); else guest = on;
  drawVote(); drawHead(); drawMe();
}
const stake = () => (S && S.stake) || 0, idle = () => (S && S.live ? Math.max(0, S.stake - S.used) : 0);
// 默认填：离上限还差多少，不超过钱包里有的
const room = () => Math.max(0, capNow() - stake()), fill1 = () => down(Math.min(room(), S.wallet));
// 在 BEM 那一栏时，下面的预估和提示都按报价换到的 FAB 算
const bemOn = () => $('f').classList.contains('bem-active'), amt = () => (bemOn() ? window.BemEntry?.fab() || 0 : down(num($('n'))));
function drawVote() {
  const inBem = bemOn(), n = amt(), blank = inBem && !n, cap = capNow(), tot = stake() + n, all = P.all + n + idle(), low = all < C.minVotes, over = Math.min(n, tot - cap);
  // 预估：只在真读到了票数、现在能投、也知道上限的时候写数。这周的按这周算得上的上限，年化按长期的上限
  const known = can() && (P.seen || C.demo) && !S?.noNft, capWeek = S && S.live && !S.bad ? Math.min(cap, S.capNow) : cap;
  const got = get(Math.min(tot, capWeek), n + idle()), year = tot ? getYear(Math.min(tot, cap), n + idle()) / tot * 100 : 0;
  $('gel').textContent = t(stake() ? 'estAfter' : 'est');
  $('ge').textContent = known && !blank ? fmt(got, got < 10 ? 2 : 1) : '—'; $('ap').textContent = known && tot && !low && !blank ? fmt(year, year < 10 ? 1 : 0) : '—';
  $('estNote').textContent = !known ? t(P.chain && P.seen && !S?.noNft ? 'estOff' : 'estWait') : low ? t('estLow', fmt(C.minVotes))
    : [inBem && !blank && t('estBem'), P.old ? t('estNoteAt', `${day(P.seen)} ${clock(P.seen)}${z()}`) : t('estNote'), nowS() - monday(weekOf(nowS())) < 2 * DAY && t('estEarly')].filter(Boolean).join(t.now() === 'en' ? ' ' : '');
  $('g').textContent = P.chain && P.seen ? fmt(P.all) : '—';
  $('gl').textContent = t('boardCurrent');
  $('lim').textContent = !S || S.noNft ? '' : `${stake() ? t('voted', fab2(stake())) + '\n' : ''}${t('capIs', fmt(cap))}`;
  $('all').textContent = !P.chain ? t(P.readError ? 'boardError' : 'boardReading') : !P.seen ? t('boardError') : `${low ? t('low', fmt(C.minVotes)) + '\n' : ''}${t(P.old ? 'boardSnapshot' : 'boardLive')}\n${day(P.seen)} ${clock(P.seen)}${z()}`;
  // 没读到 NFT，不知道上限，不提示
  const q = inBem && window.BemEntry?.quote(), lack = S && (inBem ? !!q && S.bemRaw != null && q.bem > S.bemRaw : !C.demo && n > S.wallet), tip = $('t'); tip.hidden = !lack && !(n > 0 && over > 0 && !S?.noNft);
  tip.textContent = lack ? inBem ? t('bemLack', window.BemEntry.show4(S.bemRaw)) : t('lack', fab2(S.wallet)) : gatesNow() ? t('over', fmt(cap)) : !S ? t('overGuest', fmt(C.baseCap)) : t('overNone', fmt(C.baseCap));
  const au = $('au'), on = autoNow(); au.checked = on; au.disabled = busy || (joined() && !on && shut());
  const ah = $('autoHint'); if (ah) ah.textContent = t(joined() ? on ? 'autoHintOn' : 'autoHintOff' : on ? 'autoHintNew' : 'autoHintNewOff');
  if (inBem) { $('bemLim').textContent = S && S.bemRaw != null ? t('bemHave', window.BemEntry.show4(S.bemRaw)) : ''; window.BemEntry?.limit(S?.noNft ? 0 : room(), S?.bemRaw); }
  // BEM 那一栏跟着这里的数和语言走
  document.dispatchEvent(new Event('tc:vote'));
}
const setN = v => { $('n').value = fmt(v, 2); drawVote(); };
$('n').addEventListener('input', () => { touched = true; drawVote(); });
document.addEventListener('bem:quote', () => { if (window.BemEntry) { drawVote(); drawHead(); } });
$('au').addEventListener('change', () => { const on = $('au').checked; $('au').checked = autoNow(); setAuto(on); });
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
  if (S && S.bad) return t('nBad');
  return can() ? t(S ? 'voteReadyOn' : 'voteReady') : t('soon');
}
// signs：用 BEM 参与要确认几次，问过才知道。钱包、账户、数量、续投有一样变了，这个数就作废
let asking = false, signs = { of: '', n: 0 };
const signOf = q => (S && q ? [S.me, S.acct, S.stake, autoNow(), q.bem].join() : '');
function drawHead() {
  $$('[data-connect]').forEach(x => { x.textContent = t(S ? 'mine' : 'connect'); });
  const back = $('backMe'); if (back) { back.hidden = !(S && fromMe && !$('home').hidden); back.textContent = t('backMine'); }
  const ready = can() && !(S && S.bad), reason = $('voteAvailability');
  $('go').textContent = t(!P.chain ? 'voteLoadingShort' : P.gone ? 'stopped' : P.off ? 'paused' : P.active === false || P.pair === false ? 'wait' : S && S.bad ? 'badVote' : ready ? 'vote' : 'soon');
  $('go').disabled = !ready || busy;
  // BEM 的按钮：能投、有报价、钱包里够，才点得动
  const B = window.BemEntry, q = B?.quote(), short1 = S && S.bemRaw != null && q && q.bem > S.bemRaw;
  $('bemEntryContinue').textContent = ready ? t('bemGo') : $('go').textContent; $('bemEntryContinue').disabled = !ready || busy || asking || !B?.ready() || !!short1;
  if (reason) { reason.textContent = voteReason(); reason.className = 'vote-availability ' + (ready ? 'ready' : 'waiting'); }
  const guidance = $('voteGuidance'); if (guidance) guidance.textContent = bemOn() ? t('bemGuidance', S && q && signs.of === signOf(q) ? signs.n : 0, P.chain ? at(monday(weekOf(nowS()) + 2)) : '', Number(C.crewCut)) : t('voteGuidance', !S ? 0 : S.acct ? fixAuto() ? 3 : 2 : 3, P.chain ? at(monday(weekOf(nowS()) + 2)) : '', Number(C.crewCut));
}
function toBox() { const i = $(bemOn() ? 'bemEntryAmount' : 'n'); $('f').scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); i.focus({ preventScroll: true }); i.select(); }
$('f').addEventListener('submit', async e => {
  e.preventDefault(); if (bemOn()) return; // BEM 那一栏里按回车，不能拿 FAB 框里的旧数去投
  $('n').blur(); const n = () => down(num($('n')));
  if (!can() || busy) return;
  if (!n()) return toast(t('needAmount')); if (n() < 1) return toast(t('min1'));
  if (!S) { const past = await connect(true); if (!S || past) return; }
  if (S.bad) return toast(t('partBad')); if (!S.live || shut()) return toast(t('cantNow'));
  if (await recall(true)) return;
  if (!C.demo && n() > S.wallet) return toast(t('lackDot', fab2(S.wallet)));
  confirmVote(n());
});
// 上一次签出去的，到底成没成。没认出来的一直写在投票卡上，也不让再签第二笔，免得付两次、投两次
let unsettled = null, settled = null;
// 记录是浏览器里存的，读不懂就只说还没有结果
const fullB = x => window.BemSwap.full(BigInt(x)), holdWords = k => { try { return holdText(k); } catch { return t('ePending') + t('dot'); } }, holdText = k => (k.ok ? t('eUnread') + t('dot') : k.kind === 'vote' ? t('waitVote', fullB(k.min)) : t(k.kind === 'swap' ? 'waitSwap' : 'waitBatch', fullB(k.bem), clock(k.until) + z()));
// 认出来得晚的，也说清楚锁到哪天；票没投成的，提一句 BEM 换来的那份还在钱包里
const inWallet = () => { const o = Contract.carried(S?.me); return o ? t('bemLeft', window.BemSwap.show(BigInt(o.got)), o.low === true) : ''; }, plus = (a, b) => (b ? a + (t.now() === 'en' ? ' ' : '') + b : a);
const pastWords = r => { try { return !r?.k ? '' : r.state === 'wait' ? holdWords(r.k) : r.state === 'voted' ? plus(t(r.k.kind === 'vote' ? 'wasVoted' : 'wasBatch', fullB(r.k.min), fullB(r.k.bem)), r.late && t('wasLate', at((r.k.w + 3) * WEEK - 259200))) : r.state === 'swapped' ? t('bemLeft', window.BemSwap.show(r.got), r.low) : r.state === 'stored' ? t('eNotCounted') + t('dot') : r.state === 'dead' ? (r.k.kind === 'vote' ? plus(t('wasDeadVote', fullB(r.k.min)), inWallet()) : t('wasDeadSwap', fullB(r.k.bem))) : t(r.state === 'old' ? 'wasOld' : 'wasElse'); } catch { return t('wasElse'); } };
// 每次读到新状态都对一遍。click：用户点了按钮。刚认出来上一次已经成了的，先停下来告诉他，数都重读过，再点才是新的一次
// jump：刚停在半路，或者要再换一次：先把投票框切到还没投的那一份。平时只在用户没动过投票框的时候才填
// 一个一个来：前一次还在认的，等它认完。它刚认出来结果的，这一次点按钮就先停下
// saidAt：那句话是几时自己冒出来的。冒出来不到 2.5 秒就点了按钮，多半还没看见，也先停一次
let looking = null, saidAt = 0;
async function recall(click, jump, stay) {
  const before = looking, mine = looking = (async () => { const r = before && await before.catch(() => null); const s = r?.k && r.state !== 'wait' ? r : Date.now() - saidAt < 2500 ? settled : null; if (click) saidAt = 0; if (click && s) { toast(pastWords(s)); return s; } return look(click, jump, stay); })();
  try { return await mine; } finally { if (looking === mine) looking = null; }
}
async function look(click, jump, stay) {
  if (C.demo || !S?.live) return false;
  const me = S.me, was = unsettled; let r = await Contract.last().catch(() => null); if (!S || S.me !== me) return {};
  // 这个标签页记着有一笔没结果，记录却没了：是别的标签页认出来、划掉的。这边也要先停下来说一声
  if (!r && was && !Chain.kept('last', me)) r = { state: 'else', ...Contract.doneOf(was.k), k: was.k };
  r ||= Contract.untold(me);
  const news = r && r.state !== 'wait';
  if (news && (click || was)) try { take(await Contract.user(me)); } catch { /* 数没读到，先把话说了 */ }
  unsettled = r && r.state === 'wait' ? r : null; const o = await Contract.inHand(), B = window.BemEntry; if (!S || S.me !== me) return {};
  // 刚认出来的结果，这句话留在投票卡上，等他下一次点按钮再收
  if (news && r.state !== 'swapped') { settled = r; saidAt = click ? 0 : Date.now(); } else if (click) settled = null;
  B?.waiting(pastWords(unsettled || settled));
  // 换好了没投的，接着提。用户要再换一次、而这一份还没跟他提过：先停下来说，不直接出确认框
  const fresh = !!o && !unsettled && !B?.has(o) && (jump || news || (!touched && !stay)), first = fresh && click && jump;
  if (fresh) B?.swapped(o); else if (!o || unsettled) B?.swapped(null);
  if (click || news || was || unsettled || fresh) { drawMe(); drawHead(); drawVote(); }
  if (first && !news) toast(inWallet()); else if (news || (click && unsettled)) toast(pastWords(r));
  if (news) Contract.told(me);
  if (first && !news) return {};
  return news ? r : unsettled;
}
// 点「投票」以后、去钱包之前：投多少、锁到哪天、签几次，都在这里看清楚
const rows = list => el('dl', { className: 'rows' }, ...list.filter(Boolean).map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
// 签名前要说的几件事，投 FAB 和用 BEM 参与是同一套
function warnings(n) {
  const cap = capNow(), old = idle(), warn = [];
  if (S.leaving && S.stake) warn.push(t('leaveCancel'));
  if (S.rule) warn.push(ruleWords(S.rule) + (S.rule.nft ? ' ' + t('newNft') + S.rule.name : ''));
  if (S.exitAt) warn.push(S.shaky ? t('exitNow') : t('exitSoon', at(S.exitAt)));
  if (old >= 0.01) warn.push(t('idle', fab2(old), S.free > 0 ? fab2(S.free) : ''));
  // 刚买来的 NFT 本周可能还算不到自己头上
  if (S.capNow < cap && S.capNow < stake() + n) warn.push(joins() + (t.now() === 'en' ? ' ' : '') + t('onlyCap', fmt(S.capNow)));
  else if (unmoved().length) warn.push(joins());
  return warn.map(x => el('p', { className: 'warn', textContent: x }));
}
const voted = () => { done = true; touched = false; settled = null; if (location.hash === '#me') { drawMe(); scrollTo(0, 0); } else location.hash = 'me'; };
function confirmVote(n) {
  const cap = capNow(), old = idle(), over = Math.min(n, stake() + n - cap), auto = autoNow(), fix = fixAuto(), end = at(S.start + 2 * WEEK), of = Contract.carried(S.me)?.of;
  sheet(t('confirm'), [rows([[t('rVote'), `${fab2(n)} FAB`], old >= 0.01 && [t('rIdle'), `${fab2(old)} FAB`], [t('rLock'), end], [t('auto'), t(auto ? 'on' : 'off')], [t('rSign'), t(!S.acct ? 'sign3' : fix ? 'signFix' : 'sign2')], [t('rGas'), t('gasEach')], over > 0 && [t('rOver'), t('rOverV', fab2(over))]]),
    ...warnings(n),
    el('p', { textContent: t(auto ? 'whyAuto' : 'whyOnce') })],
  [btn(t('sign'), () => act('doVote', J.vote(S.acct, n, auto, S.nfts.map(x => x.id), fix), { guard: async () => { await still(); Contract.holds(of); }, info: { key: 'vote', n, auto }, ok: voted }), { go: true, key: 'vote-ok' }), noBtn(t('cancel'))]);
}
// 用 BEM 参与：一个按钮，先换成 FAB，接着投票。去钱包之前把换多少、最少到手多少、要确认几次写清楚
async function bemVote(o = {}) {
  const B = window.BemEntry; if (!can() || busy || asking || !B?.ready()) return;
  if (!S) { const past = await connect(true); if (!S || past) return; }
  if (S.bad || S.bemRaw == null) return toast(t('partBad')); if (!S.live || shut()) return toast(t('cantNow'));
  asking = true; drawHead(); let q, plan, move; const auto = autoNow(), fix = fixAuto();
  try {
    if (await recall(true, true)) return;
    q = await B.fresh(); if (!q) { toast(t('bemFailed')); return; }
    if (q.bem > S.bemRaw) return toast(t('bemLack', BemSwap.full(S.bemRaw)));
    [plan, move] = await Promise.all([BemSwap.plan({ acct: S.acct, bem: q.bem, fix, one: o.one }), BemSwap.impact(q)]);
  } catch (e) { return toast(Chain.explain(e)); } finally { asking = false; drawHead(); }
  if (!S) return; signs = { of: signOf(q), n: plan.n }; drawHead();
  if (move > C.bemImpact) return toast(t('bemBig', fmt(move, 1)));
  // 续投、开没开户都在这里定下来：确认框里写什么，签出去就是什么
  const n = Number(q.fab / 1000000n) / 100, over = Math.min(n, stake() + n - capNow()), st = { got: 0n }, had = Contract.carried(S.me);
  sheet(t('bemConfirm'), [rows([[t('rPay'), `${BemSwap.full(q.bem)} BEM`], [t('rGet'), `${BemSwap.show(q.fab)} FAB`], [t('rMin'), `${BemSwap.show(q.min)} FAB`], [t('rFee'), t('rFeeV', C.bemPool.fee / 10000)], move >= 0.1 && [t('rMove'), `${fmt(move, 1)}%`], [t('rLock'), at(S.start + 2 * WEEK)], [t('auto'), t(auto ? 'on' : 'off')], [t('rSign'), plan.batch ? t('bemSign1') : t('bemSignN', plan.n, plan.names.map(k => t(k)))], [t('rGas'), t(plan.batch ? 'gasOne' : 'gasEach')], over > 0 && [t('rOver'), t('rOverV', fab2(over))]]),
    o.split ? el('p', { className: 'warn', textContent: t('eNoBatch') + t('dot') }) : '', had ? el('p', { className: 'warn', textContent: t('bemHad', BemSwap.show(BigInt(had.got))) }) : '', move >= C.bemWarn ? el('p', { className: 'warn', textContent: t('bemMove', fmt(move, 1)) }) : '', ...warnings(n), el('p', { textContent: t(plan.batch ? 'bemWhy1' : 'bemWhyN', C.bemSlip) }), plan.batch === 'ready' ? el('p', { textContent: t('bemReady') }) : '', el('p', { textContent: t(auto ? 'whyAuto' : 'whyOnce') })],
  [btn(t('sign'), () => act('doBem', BemSwap.steps({ bem: q.bem, min: q.min, acct: S.acct, auto, ids: S.nfts.map(x => x.id), fix, plan }, st), { guard: async () => { await still(); Contract.holds(st.of); }, said: () => (st.low ? t('doneLow', BemSwap.show(st.got)) : ''), info: { key: 'bem', bem: q.bem, fab: n, n: plan.n, auto }, ok: voted,
    // 已经换成 FAB 的，关掉这张确认框，免得再点一次又换一遍。钱包说做不到一次确认的，重新出一张分步的，写明这次要签几次
    fail: e => { if (st.got) { if (up()) closeSheet(); } else if (e?.noBatch) { if (up()) closeSheet(); setTimeout(() => bemVote({ split: true }), 0); } } }), { go: true, key: 'bem-ok' }),
    plan.batch ? btn(t('bemOne'), () => { closeSheet(); bemVote({ one: true }); }, { alt: true, key: 'bem-steps' }) : '', noBtn(t('cancel'))].filter(Boolean));
}
$('bemEntryContinue').addEventListener('click', () => bemVote());

/* ---------- 弹出的一页 ---------- */
let stopped = false; const dlg = $('sheet'), up = () => dlg.hasAttribute('open'); let from = null;
function sheet(title, body, foot = []) {
  $('sTitle').textContent = title; $('sBody').replaceChildren(...[].concat(body)); $('sFoot').replaceChildren(...foot); $('prog').textContent = ''; toast('');
  if (!up()) { from = document.activeElement; if (dlg.showModal) dlg.showModal(); else { dlg.classList.add('flat'); dlg.setAttribute('open', ''); } document.body.style.overflow = 'hidden'; }
  dlg.firstElementChild.scrollTop = 0; $('sClose').focus({ preventScroll: true });
}
const closeSheet = () => { if (dlg.close && !dlg.classList.contains('flat')) dlg.close(); else { dlg.removeAttribute('open'); closed(); } };
// 正签到一半时把确认框关了，就当是不想接着签：手上这一笔做完，后面的不再弹
const closed = () => { if (busy) { stopped = true; Chain.quit(); } document.body.style.overflow = ''; from?.focus?.({ preventScroll: true }); };
dlg.addEventListener('close', closed); $('sClose').addEventListener('click', closeSheet);
dlg.addEventListener('click', e => { if (e.target === dlg) closeSheet(); });
const btn = (label, fn, o = {}) => { const x = el('button', { type: 'button', textContent: label, className: (o.go ? 'go' : 'btn') + (o.alt ? ' alt' : ''), disabled: !!o.off || busy }); if (o.key) x.dataset.act = o.key; x.addEventListener('click', fn); return x; };
const noBtn = label => el('button', { type: 'button', className: 'no', textContent: label, onclick: closeSheet });
const toast = x => { $('toast').textContent = up() ? '' : x; $('prog').textContent = up() ? x : ''; clearTimeout(toast.t); if (x && !busy) toast.t = setTimeout(() => { $('toast').textContent = ''; }, C.demo ? 4500 : 9000); };
/* ---------- 排行榜：一页十个 ---------- */
let B = null, boardErr = false, pg = 0;
const label = x => (x.id ? `#${x.id} · ${t('gates', fmt(D.gates(x.id)))}` : t('noNft'));
const face = (x, o) => (x.id ? A.tile(x.id, o) : A.art(x.who, o));
// 票是从哪里投的。没查过他的 NFT、或者只在 Fab X 官网投过的，不写「没有 NFT」
const chip = v => el('span', { className: 'eg', style: 'margin:2px 0 0;padding:0 7px;font-size:12px;line-height:20px', textContent: `${t('fromFabX')} ${fab(v)}` });
const from2 = x => !x.direct ? [el('small', { textContent: x.id === null ? '' : label(x) })] : [el('small', { textContent: [x.id && label(x), x.site && `${t('fromHere')} ${fab(x.site)}`].filter(Boolean).join(' · ') }), chip(x.direct)];
// 点地址就展开：完整地址、哪一周、两条路各多少票、每一笔官网直投的交易，自己能去链上对
const opened = new Set(), link = (to, textContent) => el('a', { href: to, target: '_blank', rel: 'noopener noreferrer', textContent, style: 'display:inline-block;padding:5px 0;word-break:break-all;text-decoration:underline;text-underline-offset:3px' });
const proof = x => el('div', { style: 'grid-column:1/-1;font-size:14px;line-height:22px' }, link(C.explorer + x.who, x.who), el('p', { textContent: weekSpan(B) }), el('p', { textContent: `${t('fromHere')} ${t('votes', fab2(x.site))} · ${t('fromFabX')} ${t('votes', fab2(x.direct))}` }), ...x.logs.map(v => { const tx = v.key.split(':')[0]; return el('p', {}, link(C.explorer.replace('/address/', '/tx/') + tx, `${t('votes', exact(v.amount))} · ${short(tx)}`)); }));
const weekSpan = w => t('weekSpan', w.week, when(w.start), when(w.start + WEEK) + z());
const name = (x, k) => !x.logs ? k : el('button', { type: 'button', title: x.who, textContent: k, ariaExpanded: String(opened.has(x.who)), style: 'text-decoration:underline;text-underline-offset:3px' });
const flip = (x, e) => { if (e.detail && !e.target.closest('button') && $('bd').contains(getSelection()?.anchorNode) && !getSelection().isCollapsed) return; if (!opened.delete(x.who)) opened.add(x.who); drawBoard(); }; // 名字和来源那一块整块都能点；正拖着选字的不算点
// 榜单上面的几句：哪一周、一共多少票、读没读全。没读全就照实说，不排名次
function boardSays(n) {
  if (!B?.week) return n ? [t('total', fmt(n), fab(sum(B, x => x.fab)))] : boardErr === 'accounts' ? [t('boardAccounts')] : [];
  const part = B.state !== 'full', at = clock(B.t) + z();
  return [weekSpan(B), part ? t(B.busy ? 'boardBusy' : 'boardPart', fab2(B.votes), fab2(B.left)) : n ? t('boardAll', fmt(n), fab2(B.votes), B.direct && fab2(B.ours), fab2(B.direct)) : '', !part && t(B.old ? 'boardOld' : 'boardSame', at, fmt(B.n))].filter(Boolean);
}
let drawn = '', tried = 0;
function drawBoard() {
  const list = B || [], n = list.length, all = Math.ceil(Math.max(n, 10) / 10), open = can(); pg = Math.min(pg, Math.max(0, all - 1));
  const mine = S ? list.findIndex(x => x.who === S.me) : -1, part = B?.state === 'part'; // 没读全：不写名次，也不说哪一名空着
  const line = (x, k) => el('li', { className: k === mine ? 'you' : '' }, el('span', { className: 'r', textContent: part ? '–' : k + 1, style: k > 98 && !part ? 'font-size:17px' : '' }), face(x, { small: true, lazy: true }), el('div', x.logs ? { className: 'm', style: 'cursor:pointer', onclick: e => flip(x, e) } : { className: 'm' }, name(x, k === mine ? t('you') : short(x.who)), ...from2(x)), el('span', { className: 'f', textContent: fab(x.fab) }), opened.has(x.who) && x.logs ? proof(x) : '');
  // 前三名没坐满，就把空位画出来；自己不在这一页，也接在最后
  const ghost = k => el('li', { className: 'gh' }, el('span', { className: 'r', textContent: part ? '–' : k + 1 }), el('i', { textContent: '?' }), el('div', { className: 'm', textContent: part ? (B.busy ? t('reading') : '—') : B || !C.live ? t('empty') : boardErr ? '—' : t('reading') }), text(''));
  const empty = !open || !!B;
  const page = list.slice(pg * 10, pg * 10 + 10), tail = mine >= 0 && Math.floor(mine / 10) !== pg;
  // 内容没变就不重画：每 30 秒会叫一次，重画会丢掉键盘焦点、选中的字和点到一半的那一下。变了才画，画完把焦点放回原来那个按钮或链接
  const now = JSON.stringify([t.now(), pg, n, mine, part, part && B.busy, !!B, B?.week, boardErr, C.live, ...page.concat(tail ? list[mine] : []).map(x => [x.who, x.id, x.fab, x.site, x.direct, x.logs?.length, x.logs?.[x.logs.length - 1]?.key, opened.has(x.who)])]);
  if (now !== drawn) {
    const at = document.activeElement, row = $('bd').contains(at) && at.closest('li')?.querySelector('button')?.title;
    drawn = now; tried = Date.now(); $('bd').replaceChildren(...page.map((x, i) => line(x, pg * 10 + i)), ...(n < 10 ? Array.from({ length: 10 - n }, (_, i) => ghost(n + i)) : []), ...(tail ? [line(list[mine], mine)] : []));
    if (row) [...$('bd').querySelectorAll('button,a')].find(x => x.closest('li').querySelector('button')?.title === row && x.href === at.href)?.focus({ preventScroll: true });
  } else if (Date.now() - tried > 60000) { tried = Date.now(); for (const a of $('bd').querySelectorAll('.av.none')) a.replaceWith(A.tile(Number(a.dataset.id), { small: true, lazy: true })); } // 头像图上次没取到的，再试一次
  $('pg').hidden = all < 2; $('pn').textContent = `${pg + 1} / ${all}`; $('pv').disabled = !pg; $('nx').disabled = pg >= all - 1;
  const says = boardSays(n); $('ours').hidden = !says.length; $('ours').replaceChildren(...says.flatMap((x, i) => (i ? [el('br'), x] : [x])));
  $('nb').hidden = empty && n >= 10; $('nbt').hidden = !open || (!B && !boardErr);
  $('nt').textContent = !open ? t(P.chain || !C.live ? 'openSoon' : P.readError ? 'voteReadError' : 'reading') : !B ? boardErr === 'accounts' ? '' : t(boardErr ? 'boardErr' : 'reading') : part ? '' : n ? t('nextUp', n + 1) : t('firstUp');
  $('nbt').textContent = t(!B ? 'again' : n || part ? 'goVote' : 'firstVote');
  drawReel();
}
const turnPage = d => { pg += d; drawBoard(); $('rank').scrollIntoView(); };
$('pv').addEventListener('click', () => turnPage(-1)); $('nx').addEventListener('click', () => turnPage(1));
$('nbt').addEventListener('click', () => { if (B) return toBox(); const at = document.activeElement === $('nbt'); boardErr = false; drawBoard(); readBoard().catch(() => {}).then(() => { if (at && document.activeElement === document.body && !$('nbt').hidden) $('nbt').focus({ preventScroll: true }); }); });
async function readBoard() {
  if (C.demo) B = window.Preview.board(); else if (!window.DirectVotes) boardErr = 'node'; else if (C.live) await DirectVotes.read(v => { v = DirectVotes.pick(B, v, nowS()); boardErr = v.state === 'none' && v.why; B = v.state === 'none' ? null : v; drawBoard(); }, () => !document.hidden && !busy);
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
  const F = B?.state === 'part' ? null : B, v = (F || []).slice(0, 10).map((x, i) => ({ ...x, t: 'v', n: i + 1 })), n = F ? F.length : B || can() ? 10 : 0; // 没读全的榜不拿来排名次，也不说哪一名空着
  // 固定的两枚永远排最前；它的主人也上了榜，就带上名次
  const o = C.pins.map(id => { const k = v.findIndex(x => x.id === id); return k < 0 ? { t: 'p', id } : v.splice(k, 1)[0]; }).concat(v);
  if (n < 10) o.push({ t: 'i', n: n + 1 }); return o;
}
function card(x, copy) {
  const li = el('li', { className: x.t === 'v' ? 'vt' : x.t === 'p' ? 'pc' : '' }); if (copy) li.setAttribute('aria-hidden', 'true');
  if (x.t === 'i') { const k = el('button', { type: 'button', className: 'inv', disabled: !can(), onclick: toBox }, el('i', { textContent: x.n }), el('strong', { textContent: t('openPlace', x.n) }), text(t(can() ? 'goVote' : P.chain || P.readError ? 'soon' : 'voteLoadingShort'))); if (copy) k.tabIndex = -1; li.c = '#ffce3a'; li.append(k); return li; }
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
  const o = cards(), key = JSON.stringify([o.map(x => [x.t, x.id, x.who, x.n, x.fab]), can(), P.chain || P.readError, t.now()]); if (key === shown || hold || $('home').hidden) return;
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
async function load() { take(C.demo ? window.Preview.user() : await Contract.user(Chain.me)); if (guest != null && S.me === Chain.me && !joined()) keep(S.me, guest); guest = null; }
// 连上以后先看上一次有没有没认出结果的、换好了没投的
// stay：从投票框来的，连上以后留在原地接着投
async function connect(stay) {
  if (busy) return; busy = true; let past;
  $$('[data-connect]').forEach(x => { x.textContent = t('connecting'); });
  try {
    if (!C.demo) { toast(t('okConnect')); await Chain.connect(); toast(t('finding')); }
    await load(); busy = false;
    // 读的时候换了账户：这份数据不是现在这个钱包的
    if (!C.demo && S.me !== Chain.me) { S = null; throw Object.assign(new Error('switched'), { say: t('switched') }); }
    toast(''); if (!touched && !stay) $('n').value = fmt(fill1(), 2); if (!stay) { location.hash = 'me'; route(); }
    past = await recall(stay, false, stay);
  } catch (e) { busy = false; if (!Chain.me) S = null; toast(Chain.explain(e)); }
  drawHead(); drawVote(); drawBoard(); return past;
}
$$('[data-connect]').forEach(x => x.addEventListener('click', () => { if (S) { fromMe = false; location.hash = 'me'; } else connect(); }));
$('backMe').addEventListener('click', () => { fromMe = false; location.hash = 'me'; route(); });
$('who').addEventListener('click', () => sheet(t('wallet'), el('dl', { className: 'addr' }, el('dd', { textContent: S.me })), [btn(t('leave'), () => { Chain.drop(); home(); }, { go: true, alt: true })]));
// 换了账户就回首页。正签到一半的，等那一笔停下来再收拾（在 act 里）
const home = () => { S = null; unsettled = settled = null; window.BemEntry?.waiting(''); window.BemEntry?.swapped(null); fromMe = false; turn++; touched = false; $('n').value = '100'; if (up()) closeSheet(); location.hash = ''; route(); drawHead(); drawVote(); drawBoard(); };
Chain.onSwitch(() => { if (!busy) home(); });
function route() {
  const me = location.hash === '#me' && !!S;
  if ($('me').hidden === !me && $('home').hidden === me) return;
  $('home').hidden = me; $('me').hidden = !me; if (me) fromMe = false; if (!me) done = false; scrollTo(0, 0);
  if (me) drawMe(); else { drawVote(); shown = ''; drawReel(); }
}
addEventListener('hashchange', route);

// 每个按钮都走这里：逐笔发交易，结束后重读链上状态
// guard：每次签名前再看一眼情况变了没有，变了就停下。ok：全部成功以后做什么。info 只给预览用
async function act(kind, steps, { guard, ok: then, fail, info, said } = {}) {
  if (busy) return false; const name = t(kind);
  if (C.demo) { S = window.Preview.act(info, S); if (up()) closeSheet(); toast(t('demoAct', steps.length)); then?.(); drawMe(); drawVote(); readBoard(); return true; }
  busy = true; turn++; lock(true); stopped = false; Chain.begin();
  let end, ok = false, shutNow = false, on = null, plain = false, bad = null, late = false; const bem = kind === 'doBem';
  try {
    for (const [i, s] of steps.entries()) { on = s; if (stopped) throw Object.assign(new Error('stopped'), { say: t('eStop'), close: true, plain: true });
      const one = bem && steps.length < 2, cur = one ? t('stepOne', name) : t('step', name, i + 1, steps.length); toast(cur); Chain.onSent(() => toast(one ? t('sentOne', name) : t('sentStep', name, i + 1, steps.length)));
      await Chain.rightChain(); if (guard) await guard(); const out = await s(x => toast(`${cur} ${x}`)); late = !!out?.late; }
    end = said?.() || t('done'); ok = true; Contract.told(Chain.me);
  } catch (e) { bad = e; if (!e?.hold) Contract.told(Chain.me); end = (e?.hold ? holdWords(e.hold) : Chain.explain(e)).replace(/([^。.])$/, t.now() === 'en' ? '$1.' : '$1。'); shutNow = e?.pending || e?.close; plain = !!e?.plain; const left = on?.left; if (left && !e?.pending && !e?.noLeft) end += (t.now() === 'en' ? ' ' : '') + left; }
  let more = '';
  if (!Chain.me) { busy = false; lock(false); home(); toast(t('result', name, end)); return false; }
  try { take(await Contract.user(Chain.me)); if (ok && late) end = t('doneLate', at(S.start + 2 * WEEK)); if (shutNow && !plain) more = bem && S.bemRaw != null ? t('nowAll', BemSwap.full(S.bemRaw), fab2(S.wallet), fab2(S.stake)) : t('now', fab2(S.stake)); } catch { more = t('stale'); }
  // 停下来的这一会儿刚好认出结果了，就说认出来的
  if (!ok) { const r = await recall(false, true).catch(() => null); if (r?.k && r.state !== 'wait') { if (bem || kind === 'doVote') { end = pastWords(r); more = ''; } else end += (t.now() === 'en' ? ' ' : '') + pastWords(r); } } signs = { of: '', n: 0 };
  busy = false; lock(false);
  if (!Chain.me) { home(); toast(t('result', name, end)); return false; }
  // 没等到结果，或者情况变了：把表单关掉，免得照着旧的数再点一次
  if ((ok || shutNow) && up()) closeSheet();
  if (ok) then?.(); else fail?.(bad);
  if (ok) recall().catch(() => {});
  toast(t('result', name, end + more)); drawMe(); drawHead(); drawVote(); readPool().then(() => { if (S && !busy && !up()) drawMe(); }).catch(() => {}); readBoard().catch(() => {});
  return ok;
}
const lock = on => { $$('.btn,.go,.ar .sw,#au').forEach(x => { if (on) { x.dataset.was = x.disabled ? 1 : ''; x.disabled = true; } else x.disabled = !!x.dataset.was; }); };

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
  const hand = unsettled ? pastWords(unsettled) : inWallet(); if (hand) one.push(note('last', hand, unsettled ? '' : btn(t('hideIt'), () => { Chain.keep('swapped', null, S.me); window.BemEntry?.swapped(null); drawMe(); }, { alt: true, key: 'hide-left' })));
  const vt = voteNote(need); if (vt) one.push(note('vote', vt, S.acct && need > 0 && !shut() ? btn(t('recast'), recast, { key: 'recast' }) : ''));
  const later = S.started && !S.bad && S.capNow < cap, miss = S.acct ? S.nfts.filter(n => !n.noted) : [], free = miss.filter(n => n.free).length;
  if (later || miss.length) one.push(note('nft', `${later ? joins() + t('capWeek', fmt(S.capNow)) : ''}${free ? t('free', free) : ''}${miss.length ? t('noteHow') : ''}`.trim(), miss.length ? btn(t('note'), () => act('doNote', J.note(miss.map(n => n.id)), { info: { key: 'note' } }), { key: 'note' }) : ''));

  // 没参与过：改本地的选择，不用签名
  {
    const on = autoNow(), sw = el('button', { type: 'button', className: 'sw', disabled: busy || (!fresh && !on && shut()), onclick: () => setAuto(!on) });
    sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', on); sw.setAttribute('aria-label', t('auto')); sw.dataset.act = 'auto';
    one.push(el('div', { className: 'ar' + (on ? '' : ' off'), id: 'ar' }, el('div', {}, el('span', {}, b(t('auto')), el('strong', { textContent: t(on ? 'arOn' : 'arOff') })), sw),
      el('p', { textContent: fresh ? `${t(on ? 'arOnFresh' : 'arOffFresh')}${t('arLocal')}` : t(on ? 'arOnD' : S.free > 0 && !S.used ? 'arFree' : 'arOffD') })));
  }
  one.push(el('div', { style: 'margin-top:14px' }, btn(t(S.gone ? 'stopped' : S.off ? 'paused' : S.active === false || S.pair === false ? 'wait' : S.bad ? 'badVote' : fresh ? 'goVote' : 'more'), () => { fromMe = true; const o = !unsettled && !C.demo && Contract.carried(S.me); if (o) window.BemEntry?.swapped(o); else { touched = false; $('n').value = fmt(fill1(), 2); } if (S.wallet < 1 && S.bemRaw > 0n) window.BemEntry?.toBem(); else window.BemEntry?.toFab(); location.hash = ''; route(); drawVote(); drawHead(); toBox(); }, { go: true, alt: !fresh && !shut(), off: shut(), key: 'vote' })));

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
  window.BemEntry?.waiting(pastWords(unsettled || settled)); drawWords(); if (C.live && P.chain) { leaving(P); ruling(P); } drawPool(); drawVote(); drawHead(); drawCaps(); drawBoard(); drawMe();
}));

/* ---------- 开始 ---------- */
if (location.hash === '#me') history.replaceState(null, '', ' ');
drawWords(); drawPool(); drawVote(); drawHead(); drawCaps(); drawBoard();
// 「我的」跟着链走：换周、暂停、改收款、预告退出，马上重读；平时两分钟重读一次；有一笔没结果的，每次都读
let readAt = 0, reading = false;
const facts = x => [x.week, x.active, x.off, x.gone, x.shaky, x.bound, x.started, x.exitAt, x.pair, x.unproven, JSON.stringify([x.present, x.rule])].join();
async function again() {
  if (!S || !S.live || C.demo || busy || reading) return;
  const moved = P.chain && facts(P) !== facts(S); if (!moved && !S.bad && Date.now() - readAt < 120000 && !unsettled && !await Chain.waiting().catch(() => false)) return;
  const at = ++turn, me = S.me; reading = true; let s; try { s = await Contract.user(me); } finally { reading = false; } if (at !== turn || busy || !S || S.me !== me) return;
  const own = x => [x.acct, x.stake > 0, x.auto].join(), turned = own(s) !== own(S); take(s); readAt = Date.now(); await recall();
  // 看到一半情况变了：确认框里的数是旧的，关掉
  if ((moved || turned) && up() && ['confirm', 'bemConfirm', 'recastT', 'autoT', 'leaveBtn'].map(k => t(k)).includes($('sTitle').textContent)) { closeSheet(); toast(t('changed')); }
}
const refresh = () => { if (document.hidden) return; readPool().then(drawBoard).catch(() => {}).then(again).then(() => { if (S && !busy && !up()) { drawMe(); drawVote(); } }).catch(() => {}); };
refresh(); readBoard().catch(() => {});
setInterval(refresh, 30000); setInterval(() => { if (!document.hidden && C.live) readBoard().catch(() => {}); }, 120000);
document.addEventListener('visibilitychange', refresh);
// 切回这一页、或者过了周一 00:00 UTC：榜单不等那 2 分钟
const boardLate = most => !document.hidden && C.live && B?.t && (nowS() - B.t > most || nowS() >= B.start + WEEK) && readBoard().catch(() => {});
document.addEventListener('visibilitychange', () => { if (!B && boardErr && !document.hidden && C.live) readBoard().catch(() => {}); else boardLate(60); }); setInterval(() => boardLate(Infinity), 30000);
if (C.demo) window.Preview.start({ reload: () => { pg = 0; shown = ''; readBoard(); }, user: s => { S = s; $('eg').hidden = false; $('n').value = '100'; drawHead(); drawVote(); }, me: ok => { done = !!ok; drawMe(); if (location.hash !== '#me') location.hash = 'me'; else drawMe(); }, home: () => { location.hash = ''; } });
}
