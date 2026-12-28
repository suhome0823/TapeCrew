// 「用 BEM 参与」那一栏：输入 BEM，读链上报价，算出能换到多少 FAB。兑换和投票在 bem-swap.js，确认框在 app.js。
window.BemEntry = (() => {
  const $ = id => document.getElementById(id), T = (...a) => window.T(...a), W = window.BemSwap;
  const tabs = [...document.querySelectorAll('[data-bem-mode]')];
  const form = $('f'), panel = $('bemEntryPanel'), amount = $('bemEntryAmount'), fab = $('bemEntryFab'), rate = $('bemEntryRate'), go = $('bemEntryContinue'), handoff = $('bemEntryHandoff'), fill = $('bemFill');
  const E8 = 100000000n, FRESH = 30000; // 报价超过 30 秒就重读
  const show = W.show; // 写出来只舍不进：页面上的数不会比报价多
  const units = text => { const m = /^(\d{0,12})(?:\.(\d*))?$/.exec(W.plain(text)); return m && (m[1] || m[2]) ? BigInt(m[1] || 0) * E8 + BigInt((m[2] || '').slice(0, 8).padEnd(8, '0')) : 0n; };
  // BEM 单价高，少写几位会差出不少，写到四位
  const show4 = raw => (Number(raw / 10000n) / 10000).toLocaleString('en-US', { maximumFractionDigits: 4 });
  const clock = at => new Date(at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

  let quote = null;  // 现在这个输入的报价：{ bem, fab, min, at }，输入一变就作废
  let carry = null;  // 换完了还没投的那一份：{ bem, got, text }，已经填进 FAB 投票框。原件记在浏览器里，见 contract.js 的 carry
  let told = '';     // 提过哪一份了：用户把数改掉以后，不再自己填回去
  let wait = '';     // 上一次还没有结果：这句话一直挂着，两栏都看得到
  let state = 'idle', turn = 0;
  const on = () => form.classList.contains('bem-active');
  function draw() {
    rate.textContent = state === 'ready' || state === 'small' && quote ? state === 'small' ? T('bemSmall') : T('bemRate', show(quote.fab * E8 / quote.bem), clock(quote.at)) : T({ idle: 'bemIdle', empty: 'bemEmpty', reading: 'bemReading', failed: 'bemFailed', small: 'bemSmall' }[state]);
    fab.textContent = quote ? show(quote.fab) + ' FAB' : state === 'reading' ? '…' : '—';
    // 投票框里的数被改过、被重填过，这句话就不再对得上，收起来
    if (carry && $('n').value !== carry.text) carry = null;
    handoff.hidden = !wait && (!carry || on());
    handoff.textContent = wait || (carry ? T('bemHandoff', W.full(carry.bem), carry.text, carry.low) : '');
  }
  const changed = () => { draw(); document.dispatchEvent(new Event('bem:quote')); };
  // 每次读都编号。先发的后到，不能盖掉现在这个输入的报价。soft：同一个输入的定时刷新，旧报价留到新的回来
  async function read(soft) {
    const my = ++turn, bem = units(amount.value);
    if (!soft || !quote || quote.bem !== bem) quote = null;
    if (!bem) { state = 'empty'; return changed(); }
    if (!quote) state = 'reading'; changed();
    let out = 0n, bad = false;
    try { out = await W.quote(bem); } catch { bad = true; }
    if (my !== turn) return;
    if (bad || !out) { quote = null; state = 'failed'; } else { quote = { bem, fab: out, min: W.floor(out), at: Date.now() }; state = quote.min < E8 ? 'small' : 'ready'; }
    changed();
  }
  const mode = m => { const was = on(), bem = m === 'bem'; form.classList.toggle('bem-active', bem); panel.hidden = !bem; tabs.forEach(x => { const y = x.dataset.bemMode === m; x.classList.toggle('active', y); x.setAttribute('aria-selected', y ? 'true' : 'false'); }); if (bem && !was) read(); changed(); };
  tabs.forEach(x => x.addEventListener('click', () => mode(x.dataset.bemMode)));
  // 输入一变，旧报价马上作废，按钮立刻变灰，再等手停一下去读
  amount.addEventListener('input', () => { turn++; quote = null; state = units(amount.value) ? 'reading' : 'empty'; changed(); clearTimeout(read.timer); read.timer = setTimeout(read, 260); });
  // 在 BEM 框里按回车，等于点下面的按钮
  amount.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); amount.blur(); if (!go.disabled) go.click(); } });
  document.addEventListener('tc:vote', draw);
  setInterval(() => { if (!document.hidden && on() && quote && Date.now() - quote.at > FRESH) read(true); }, 5000);

  // 用满额度大约要多少 BEM。按一下填进去；钱包里没那么多，就填钱包里有的
  let need = null, asked = '', want = 0n;
  async function limit(room, have) {
    const raw = BigInt(Math.floor(room * 100 + 1e-6)) * 1000000n, key = `${raw}:${Math.floor(Date.now() / 60000)}`;
    if (key !== asked) { asked = key; if (raw !== want) need = null; want = raw; if (raw >= E8) W.need(raw).then(x => { if (raw === want) { need = x / 10000n * 10000n; limit(room, have); } }).catch(() => { asked = ''; }); }
    const x = need == null ? null : have != null && have < need ? have / 10000n * 10000n : need;
    fill.hidden = !x || units(amount.value) === x; if (x) { fill.textContent = T(x === need ? 'bemFill' : 'bemFillAll', show4(x)); fill.dataset.v = show4(x); }
  }
  fill.addEventListener('click', () => { amount.value = fill.dataset.v; amount.dispatchEvent(new Event('input', { bubbles: true })); });

  mode('fab');
  return {
    on, limit, show4, ready: () => state === 'ready', quote: () => quote, fab: () => (quote ? Number(quote.fab / 1000000n) / 100 : 0),
    // 点按钮的时候要一份不超过 30 秒的报价
    fresh: async () => { if (quote && Date.now() - quote.at > FRESH) await read(); return state === 'ready' && on() ? quote : null; },
    // 换完了没投成：把到手的 FAB 填进投票框，从那里接着投，不会再换一次。o 是浏览器里记的 { bem, got }，null 就收起来
    swapped: o => { const n = $('n'); told = o ? o.got : ''; carry = o && { bem: BigInt(o.bem), got: BigInt(o.got), low: o.low === true, text: show(BigInt(o.got)) }; if (!carry) return draw(); n.value = carry.text; mode('fab'); n.dispatchEvent(new Event('input', { bubbles: true })); },
    waiting: x => { wait = x; draw(); },
    has: o => told === o.got, toFab: () => mode('fab'), toBem: () => mode('bem'), redraw: draw
  };
})();
