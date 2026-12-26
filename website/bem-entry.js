(() => {
  const $ = id => document.getElementById(id);
  const tabs = [...document.querySelectorAll('[data-bem-mode]')];
  const form = $('f');
  const panel = $('bemEntryPanel');
  const amount = $('bemEntryAmount');
  const fab = $('bemEntryFab');
  const rate = $('bemEntryRate');
  const continueButton = $('bemEntryContinue');
  const handoff = $('bemEntryHandoff');
  const BEM = window.SITE?.bem || '0x60e62efa9405d6873c5deabd4e6cc91c25363952';
  const FAB = window.SITE?.fab || '0x72f349b1eee7833b26f8c81a8410775a4e231ed2';
  const QUOTER = window.SITE?.bemQuoter || '0x8928074ca1b241d8ec02815881c1af11e8bc5219';
  const RPCS = window.SITE?.rpc || ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'];
  const word = x => BigInt(x).toString(16).padStart(64, '0');
  const quoteData = raw => '0x' + 'aa9d21cb' + [word('0x20'), word(BEM), word(FAB), word('0x2328'), word('0xb4'), word('0x0'), word('0x1'), word(raw), word('0x100'), word('0x0')].join('');
  const fmt = n => Number(n).toLocaleString(document.documentElement.lang === 'en' ? 'en-US' : 'zh-CN', { maximumFractionDigits: 2 });
  const copy = () => { const en = document.documentElement.lang === 'en'; document.querySelectorAll('[data-bem-zh]').forEach(el => { el.textContent = en ? el.dataset.bemEn : el.dataset.bemZh; }); };
  let lastQuote = null, lastBem = null;
  const setMode = mode => { form.classList.toggle('bem-active', mode === 'bem'); panel.hidden = mode !== 'bem'; tabs.forEach(x => { const on = x.dataset.bemMode === mode; x.classList.toggle('active', on); x.setAttribute('aria-selected', on ? 'true' : 'false'); }); if (mode === 'bem') handoff.hidden = true; };
  tabs.forEach(x => x.addEventListener('click', () => setMode(x.dataset.bemMode)));
  continueButton.addEventListener('click', () => {
    if (!Number.isFinite(lastQuote) || !lastBem) return;
    const n = $('n'); n.value = fmt(lastQuote); n.dispatchEvent(new Event('input', { bubbles: true }));
    const en = document.documentElement.lang === 'en';
    handoff.textContent = en ? `Quote only: ${fmt(lastBem)} BEM ≈ ${fmt(lastQuote)} FAB. No BEM→FAB swap has run yet; the main FAB card is showing the quoted FAB amount, and a real vote still requires your wallet.` : `报价预览：${fmt(lastBem)} BEM ≈ ${fmt(lastQuote)} FAB。当前还没有执行 BEM→FAB 兑换；主投票卡现在显示的是报价对应的 FAB 数量，真正投票仍需连接钱包并确认。`;
    handoff.hidden = false; setMode('fab'); n.focus(); n.select();
  });
  const rpc = async (method, params) => { let last; for (const url of RPCS) { const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 12000); try { const r = await fetch(url, { method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify({jsonrpc:'2.0',id:Date.now(),method,params}), signal: ctl.signal }); if (!r.ok) throw Error(`${url} HTTP ${r.status}`); const j = await r.json(); if (j.error) throw Error(j.error.message || 'RPC error'); if (j.result == null || j.result === '0x') throw Error('RPC returned an empty result'); return j.result; } catch (e) { last=e; } finally { clearTimeout(timer); } } throw last || Error('RPC unavailable'); };
  const parseFab = result => { const hex = String(result || '').replace(/^0x/, ''); if (hex.length < 64) throw Error('Quote result is too short'); const out = Number(BigInt('0x' + hex.slice(0, 64))) / 1e8; if (!Number.isFinite(out)) throw Error('Quote result is not finite'); return out; };
  const read = async () => {
    const n = Number(String(amount.value).replace(/[, \s]/g,'')); lastQuote = null; lastBem = null; continueButton.disabled = true;
    if (!Number.isFinite(n) || n <= 0) { fab.textContent='—'; rate.dataset.bemZh='请输入大于 0 的 BEM 数量'; rate.dataset.bemEn='Enter a BEM amount greater than 0'; copy(); return; }
    fab.textContent='…'; rate.dataset.bemZh='正在读取链上报价'; rate.dataset.bemEn='Reading the live on-chain quote'; copy();
    try { const result = await rpc('eth_call', [{to: QUOTER, data: quoteData(Math.floor(n * 1e8))}, 'latest']); const out = parseFab(result); lastQuote = out; lastBem = n; fab.textContent = fmt(out); rate.dataset.bemZh=`1 BEM ≈ ${fmt(out/n)} FAB（仅报价预览）`; rate.dataset.bemEn=`1 BEM ≈ ${fmt(out/n)} FAB (quote preview only)`; continueButton.disabled = false; }
    catch (_) { fab.textContent='—'; rate.dataset.bemZh='暂时无法读取链上报价'; rate.dataset.bemEn='Live quote temporarily unavailable'; }
    copy();
  };
  amount.addEventListener('input', () => { clearTimeout(read.timer); read.timer = setTimeout(read, 260); });
  document.querySelectorAll('.lang').forEach(x => x.addEventListener('click', () => setTimeout(copy, 0)));
  copy(); setMode('fab'); read();
})();
