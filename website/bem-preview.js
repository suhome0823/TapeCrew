(() => {
  const BEM = '0x60e62efa9405d6873c5deabd4e6cc91c25363952';
  const FAB = '0x72f349b1eee7833b26f8c81a8410775a4e231ed2';
  const QUOTER = '0x8928074ca1b241d8ec02815881c1af11e8bc5219';
  const STATEVIEW = '0x76fd297e2d437cd7f76d50f01afe6160f86e9990';
  const VOTE = '0x07baf08da509ebae6c34136c2eef38c64bc608c7';
  const POOL_ID = '0x' + '63556b8d29b7ada6effae8b336cb806a' + '06caf6546b33059b1e5e8b93a98cb29d';
  const RPC = 'https://rpc.xlayer.tech';
  const selector = 'aa9d21cb';
  const SAMPLE_KEY = 'pinhaokuang.bemfab.samples.v1';
  const ranges = { '15m': 15 * 60 * 1000, '1h': 60 * 60 * 1000, '4h': 4 * 60 * 60 * 1000, '24h': 24 * 60 * 60 * 1000, '7d': 7 * 24 * 60 * 60 * 1000 };
  let lang = 'zh', mode = 'fab', quoteTimer, chartRange = '1h', samples = [], spotPrice = 0, chainTimestamp = Date.parse('2026-12-22T06:07:44Z') / 1000, chainEpoch = 0, walletAddress = '', ownedNfts = [];
  const baseFabCap = 100, PER_GATE = 10, NFT = '0x0e91460d6823c711643e650a9a4c0cc21de41614';
  const walletProvider = () => window.ethereum;
  const $ = id => document.getElementById(id);
  const all = sel => document.querySelectorAll(sel);
  const text = node => { const value = node.dataset[lang]; if (value != null) node.innerHTML = value; };
  const fmt = n => Number(n).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', { maximumFractionDigits: 2 });
  const fmtTime = ts => new Date(ts).toLocaleTimeString(lang === 'zh' ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit' });
  const word = hex => hex.replace(/^0x/, '').padStart(64, '0');
  const quoteData = raw => '0x' + selector + [word('20'), word(BEM), word(FAB), word('2328'), word('b4'), word('0'), word('1'), word(raw.toString(16)), word('100'), word('0')].join('');
  const rpc = async (method, params) => { const res = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }) }); const json = await res.json(); if (json.error) throw new Error(json.error.message || 'RPC error'); return json.result; };
  const parseFab = result => Number(BigInt('0x' + result.slice(2, 66))) / 1e8;
  const parseUint = result => BigInt(result || '0x0');
  const setQuoteState = (status, hint) => { $('quoteHint').textContent = hint; };
  const loadSamples = () => { try { const parsed = JSON.parse(localStorage.getItem(SAMPLE_KEY) || '[]'); samples = Array.isArray(parsed) ? parsed.filter(x => Number.isFinite(x?.t) && Number.isFinite(x?.p)) : []; } catch (_) { samples = []; } };
  const saveSamples = () => { try { localStorage.setItem(SAMPLE_KEY, JSON.stringify(samples.slice(-500))); } catch (_) {} };
  const pushSample = price => { if (!Number.isFinite(price) || price <= 0) return; const now = Date.now(), previous = samples[samples.length - 1]; if (!previous || now - previous.t > 20000 || Math.abs(previous.p - price) > 1e-9) samples.push({ t: now, p: price }); samples = samples.filter(x => now - x.t <= ranges['7d']); saveSamples(); renderChart(); };
  const setDirection = value => { $('priceDirection').textContent = lang === 'zh' ? `方向 · ${value}` : `Direction · ${value}`; };
  const periodLabel = timestamp => {
    const d = new Date(Number(timestamp) * 1000);
    const day = d.getUTCDay();
    const sinceMonday = (day + 6) % 7;
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMonday));
    const end = new Date(start); end.setUTCDate(start.getUTCDate() + 6);
    const zh = date => `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
    const en = date => date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    const zhStart = zh(start), zhEnd = `${end.getUTCDate()}日`;
    const prefixEn = '';
    return lang === 'zh' ? `${zhStart} – ${zhEnd}` : `${en(start)} – ${en(end)}`;
  };
  const updatePeriodLabel = () => {
    const label = chainTimestamp ? periodLabel(chainTimestamp) : (lang === 'zh' ? '投票周期' : 'Voting period');
    document.querySelectorAll('.voting-period').forEach(node => { node.textContent = label; });
  };
  const numeric = id => Math.max(0, Number($(id).value.replace(/[ ,\s]/g, '')) || 0);
  const updatePositionPreview = () => {};
  let lastBemFab = 0;
  const renderCapacity = () => {
    const gates = ownedNfts.reduce((sum, n) => sum + Number(n.gates || 0), 0);
    const allowance = Math.max(baseFabCap, gates * PER_GATE);
    $('fabCapDirect').textContent = `${fmt(allowance)} FAB`;
    $('fabCapBem').textContent = `${fmt(allowance)} FAB`;
    const fabAmount = numeric('fabAmountInput');
    $('fabDirectAmount').textContent = `${fmt(fabAmount)} FAB`;
    $('fabCapHint').textContent = lang === 'zh' ? (gates ? `已连接 NFT：${gates} 个门，可参与额度 ${fmt(allowance)} FAB。额度不限制投入或投票数量。` : '没有 NFT 时，可参与额度为 100 FAB。额度不限制投入或投票数量。') : (gates ? `${gates} NFT gates · participation allowance ${fmt(allowance)} FAB. It does not limit input or voting.` : 'Without an NFT, participation allowance is 100 FAB. It does not limit input or voting.');
    $('capHint').textContent = lang === 'zh' ? (gates ? `已连接 NFT：${gates} 个门，可参与额度 ${fmt(allowance)} FAB。全部兑换得到的 FAB 都会用于当前投票周期。` : '没有 NFT 时，可参与额度为 100 FAB。全部兑换得到的 FAB 都会用于当前投票周期。') : (gates ? `${gates} NFT gates · participation allowance ${fmt(allowance)} FAB. All exchanged FAB is used in the current voting cycle.` : 'Without an NFT, participation allowance is 100 FAB. All exchanged FAB is used in the current voting cycle.');
  };
  const renderNftPicker = () => {
    const picker = $('nftPicker'); if (!picker || !window.NFT_DATA?.all) return;
    if (picker.dataset.ready !== '1') {
      const frag = document.createDocumentFragment();
      window.NFT_DATA.all.forEach(([id, gates]) => { const o = document.createElement('option'); o.value = id; o.textContent = `#${id} · ${gates} 个门 / ${gates} gates`; frag.append(o); });
      picker.append(frag); picker.dataset.ready = '1';
      picker.addEventListener('change', () => {
        const id = Number(picker.value), gates = window.NFT_DATA.gates(id); const meta = $('nftPickerMeta');
        if (meta) meta.textContent = id ? (lang === 'zh' ? `TapeCode-Test1 NFT #${id} · ${gates} 个门 · 可参与额度 ${fmt(Math.max(baseFabCap, gates * PER_GATE))} FAB` : `TapeCode-Test1 NFT #${id} · ${gates} gates · participation allowance ${fmt(Math.max(baseFabCap, gates * PER_GATE))} FAB`) : (lang === 'zh' ? '门数来自已核对的公开网表门数表。' : 'Gate counts come from the verified public gate table.');
        if (id) { all('.avatar-card').forEach(x => x.classList.remove('active')); const found = [...document.querySelectorAll('.avatar-card')].find(x => Number(x.dataset.id) === id); found?.classList.add('active'); }
      });
    }
  };
  const nftImage = id => ({43:'43.webp',815:'815.webp'}[id] || 'deweb-icon.png');
  const nftName = id => `TapeCode-Test1 NFT #${id}`;
  const callWallet = (to, data) => walletProvider().request({ method: 'eth_call', params: [{ to, data }, 'latest'] });
  const parseWord = x => Number(BigInt(x || '0x0'));
  const renderOwnedNfts = () => {
    const reel = $('avatars');
    if (!reel) return;
    const cards = ownedNfts.length ? ownedNfts : [{ id: 43, gates: 0, preview: true }, { id: 815, gates: 0, preview: true }];
    reel.replaceChildren(...cards.map((n, i) => {
      const card = document.createElement('button'); card.type = 'button'; card.className = `avatar-card${i === 0 ? ' active' : ''}`; card.dataset.id = n.id; card.dataset.color = i ? '#19355a' : '#a0221e';
      const img = document.createElement('img'); img.src = nftImage(n.id); img.alt = nftName(n.id); const span = document.createElement('span'); span.textContent = n.preview ? `${nftName(n.id)} · 预览` : `${nftName(n.id)} · ${n.gates} 个门`;
      card.append(img, span); card.addEventListener('click', () => { all('.avatar-card').forEach(x => x.classList.remove('active')); card.classList.add('active'); $('hero').style.setProperty('--bem-accent', card.dataset.color); }); return card;
    }));
    const status = $('walletNftStatus');
    if (status) status.textContent = lang === 'zh' ? (walletAddress ? (ownedNfts.length ? `已连接 ${walletAddress.slice(0,6)}…${walletAddress.slice(-4)} · ${ownedNfts.length} 枚 TapeCode-Test1 NFT · 总门数 ${ownedNfts.reduce((a,n)=>a+n.gates,0)}` : `已连接 ${walletAddress.slice(0,6)}…${walletAddress.slice(-4)} · 未持有 TapeCode-Test1 NFT`) : '未连接钱包时按 100 FAB 计算可参与额度。') : (walletAddress ? (ownedNfts.length ? `Connected ${walletAddress.slice(0,6)}…${walletAddress.slice(-4)} · ${ownedNfts.length} TapeCode-Test1 NFT · ${ownedNfts.reduce((a,n)=>a+n.gates,0)} total gates` : `Connected ${walletAddress.slice(0,6)}…${walletAddress.slice(-4)} · no TapeCode-Test1 NFT found`) : 'Without a connected wallet, the participation allowance is 100 FAB.');
  };
  const readOwnedNfts = async () => {
    const provider = walletProvider(); if (!provider || !walletAddress) return;
    try {
      const count = parseWord(await callWallet(NFT, '0x70a08231' + word(walletAddress)));
      const out = [];
      for (let i = 0; i < Math.min(count, 50); i++) {
        try { const id = parseWord(await callWallet(NFT, '0x2f745c59' + word(walletAddress) + word(i.toString(16)))); const gates = window.NFT_DATA?.gates?.(id) || 0; if (gates) out.push({ id, gates }); } catch (_) {}
      }
      ownedNfts = out; renderOwnedNfts(); renderCapacity();
    } catch (_) { ownedNfts = []; renderOwnedNfts(); renderCapacity(); }
  };
  const connectWallet = async () => {
    const provider = walletProvider(); if (!provider) { const status = $('walletNftStatus'); if (status) status.textContent = lang === 'zh' ? '请在支持钱包的浏览器中连接钱包。' : 'Open this page in a wallet-enabled browser to connect.'; return; }
    try { const accounts = await provider.request({ method: 'eth_requestAccounts' }); walletAddress = accounts?.[0] || ''; $('connect').textContent = walletAddress ? `${walletAddress.slice(0,6)}…${walletAddress.slice(-4)}` : (lang === 'zh' ? '连接钱包' : 'Connect wallet'); await readOwnedNfts(); } catch (_) {}
  };
  const renderRank = () => { const input = $('rankSearch'), list = $('previewRankList'); if (!input || !list) return; const q = input.value.trim(); list.querySelector('.rank-empty strong').textContent = q ? (lang === 'zh' ? `第 1 名：暂未产生` : 'No. 1: Not assigned') : (lang === 'zh' ? '第 1 名：暂未产生' : 'No. 1: Not assigned'); };
  const renderChart = () => {
    const now = Date.now(), data = samples.filter(x => now - x.t <= ranges[chartRange]).sort((a, b) => a.t - b.t); const empty = $('chartEmpty'), area = $('chartArea'), line = $('chartLine'), dot = $('chartDot'), updated = $('chartUpdated');
    if (!data.length) { empty.style.display = 'flex'; area.setAttribute('d', ''); line.setAttribute('d', ''); dot.style.display = 'none'; setDirection(lang === 'zh' ? '等待采样' : 'sampling'); updated.textContent = lang === 'zh' ? '最近更新 · 等待读取' : 'Updated · waiting for read'; return; }
    const min = Math.min(...data.map(x => x.p)), max = Math.max(...data.map(x => x.p)), span = Math.max(max - min, Math.max(max * 0.002, 0.000001)); const points = data.map((item, i) => ({ x: data.length === 1 ? 160 : (i / (data.length - 1)) * 320, y: 88 - ((item.p - min) / span) * 68 })); const d = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' '); area.setAttribute('d', `${d} L320 88 L0 88 Z`); line.setAttribute('d', d); const last = points[points.length - 1]; dot.setAttribute('cx', last.x.toFixed(2)); dot.setAttribute('cy', last.y.toFixed(2)); dot.style.display = 'block'; empty.style.display = data.length < 2 ? 'flex' : 'none';
    if (data.length < 2) setDirection(lang === 'zh' ? '价格趋势' : 'Price trend'); else { const delta = data[data.length - 1].p - data[0].p; setDirection(Math.abs(delta) < Math.max(data[0].p * 0.0005, 0.000001) ? (lang === 'zh' ? '基本持平' : 'flat') : delta > 0 ? (lang === 'zh' ? '上升' : 'up') : (lang === 'zh' ? '下降' : 'down')); }
    updated.textContent = lang === 'zh' ? `最近更新 · ${fmtTime(data[data.length - 1].t)}` : `Updated · ${fmtTime(data[data.length - 1].t)}`;
  };
  const readSpotQuote = async () => { try { const result = await rpc('eth_call', [{ to: QUOTER, data: quoteData(100000000) }, 'latest']); spotPrice = parseFab(result); $('spotPrice').textContent = `1 BEM ≈ ${fmt(spotPrice)} FAB`; pushSample(spotPrice); renderCapacity(); } catch (_) { renderChart(); renderCapacity(); } };
  const readBemQuote = async () => { const amount = numeric('bemAmount'); if (!amount) { lastBemFab = 0; $('fabAmount').textContent = '—'; $('rate').textContent = '—'; renderCapacity(); updatePositionPreview(); setQuoteState('', lang === 'zh' ? '按当前链上价格估算' : 'Estimated at the current on-chain price'); return; } setQuoteState('', lang === 'zh' ? '按当前链上价格估算' : 'Estimated at the current on-chain price'); try { const result = await rpc('eth_call', [{ to: QUOTER, data: quoteData(BigInt(Math.floor(amount * 1e8))) }, 'latest']); lastBemFab = parseFab(result); $('fabAmount').textContent = fmt(lastBemFab); $('rate').textContent = `1 BEM ≈ ${fmt(lastBemFab / amount)} FAB`; renderCapacity(); updatePositionPreview(); setQuoteState('', lang === 'zh' ? '按当前链上价格估算' : 'Estimated at the current on-chain price'); } catch (_) { lastBemFab = 0; $('fabAmount').textContent = '—'; $('rate').textContent = '—'; updatePositionPreview(); setQuoteState('', lang === 'zh' ? '暂时无法取得当前价格' : 'The current price is temporarily unavailable'); } };
  const readChainProof = async () => { try { const liquidity = await rpc('eth_call', [{ to: STATEVIEW, data: '0xfa6793d5' + word(POOL_ID) }, 'latest']); const slot = await rpc('eth_call', [{ to: STATEVIEW, data: '0xc815641c' + word(POOL_ID) }, 'latest']); const block = await rpc('eth_getBlockByNumber', ['latest', false]); const timestamp = Number(parseUint(block.timestamp)); chainTimestamp = timestamp; updatePeriodLabel(); const epochData = await rpc('eth_call', [{ to: VOTE, data: '0xb5c29887' + word(timestamp.toString(16)) }, 'latest']); const epoch = parseUint(epochData).toString(); chainEpoch = Number(epoch); updatePeriodLabel(); $('poolStatus').textContent = lang === 'zh' ? '链上已核实' : 'Verified on-chain'; $('poolLiquidity').textContent = lang === 'zh' ? `流动性 ${Number(parseUint(liquidity)).toLocaleString('zh-CN')} raw` : `Liquidity ${Number(parseUint(liquidity)).toLocaleString('en-US')} raw`;   } catch (_) { const card = $('proofCard'); if (card) card.hidden = true; updatePeriodLabel(); } };
  const setMode = next => { mode = next; all('.mode-tab').forEach(tab => { const active = tab.dataset.mode === mode; tab.classList.toggle('active', active); tab.setAttribute('aria-selected', active ? 'true' : 'false'); }); all('.mode-panel').forEach(panel => { const active = panel.id === `${mode}Mode`; panel.classList.toggle('active', active); panel.hidden = !active; }); updatePositionPreview(); renderCapacity(); };
  const renderLang = () => { document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'; all('[data-zh]').forEach(text); renderNftPicker(); renderRank(); $('lang').textContent = lang === 'zh' ? 'EN' : '中文'; if (!walletAddress) $('connect').textContent = lang === 'zh' ? '连接钱包' : 'Connect wallet'; updatePeriodLabel(); renderChart(); renderCapacity(); renderOwnedNfts(); updatePositionPreview(); };
  all('.mode-tab').forEach(tab => tab.addEventListener('click', () => setMode(tab.dataset.mode)));
  all('.chart-tab').forEach(tab => tab.addEventListener('click', () => { chartRange = tab.dataset.range; all('.chart-tab').forEach(x => { const active = x === tab; x.classList.toggle('active', active); x.setAttribute('aria-selected', active ? 'true' : 'false'); }); renderChart(); }));
  $('connect').addEventListener('click', connectWallet);
  $('rankSearchButton')?.addEventListener('click', renderRank);
  $('rankSearch')?.addEventListener('input', renderRank);
  if (walletProvider()) walletProvider().on?.('accountsChanged', accounts => { walletAddress = accounts?.[0] || ''; ownedNfts = []; renderOwnedNfts(); renderCapacity(); readOwnedNfts(); });
  $('lang').addEventListener('click', () => { lang = lang === 'zh' ? 'en' : 'zh'; renderLang(); readBemQuote(); readSpotQuote(); readChainProof(); });
  $('fabAmountInput').addEventListener('input', () => { renderCapacity(); updatePositionPreview(); });
  $('bemAmount').addEventListener('input', () => { clearTimeout(quoteTimer); quoteTimer = setTimeout(readBemQuote, 260); renderCapacity(); updatePositionPreview(); });
  all('.avatar-card').forEach(card => card.addEventListener('click', () => { all('.avatar-card').forEach(x => x.classList.remove('active')); card.classList.add('active'); $('hero').style.setProperty('--bem-accent', card.dataset.color); }));
  loadSamples(); renderLang(); renderNftPicker(); renderOwnedNfts(); readSpotQuote(); readBemQuote(); readChainProof(); setInterval(readSpotQuote, 60000); setInterval(readChainProof, 60000);
})();
