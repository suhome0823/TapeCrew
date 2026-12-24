// 头像和配色：图从官方地址现取，没取到就用同色的底加编号顶着。整页的底色跟着头像走。
window.Avatar = (() => {
  const C = window.SITE, D = window.NFT_DATA, EMB = window.PREVIEW_IMG || {};
  // 图还没到的时候，先用官方标的底色
  const TONE = { a: '#3f76c4', b: '#7a65b8', c: '#d8564a', d: '#3f9aa6', e: '#f4bd2c', f: '#d9722c', g: '#4f9668', h: '#a9b2c6', i: '#cf9f45', j: '#d98399', k: '#8d939c', l: '#9fabb8', m: '#8a6048' };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  // 字用黑还是白：白字对比度够 4.5 就用白，不够就用黑（这时黑字一定在 4.6 以上）
  const ink = h => { const l = lum(rgb(h)); return 1.05 / (l + .05) >= 4.5 ? '#ffffff' : '#000000'; };
  const paint = (el, h) => { const k = ink(h); el.style.setProperty('--c', h); el.style.setProperty('--ink', k); el.style.setProperty('--on', k === '#000000' ? '#ffffff' : h); };

  // 从画面上沿和两侧上半截取色。大半是同一个颜色就原样用；五颜六色或带场景的，取出现最多的那块，
  // 再压到中等的深浅和浓淡，免得整页发灰、发黑或刺眼
  function pick(img) {
    const n = 48, cv = document.createElement('canvas'); cv.width = cv.height = n;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data, px = [];
    for (let r = 0; r < 30; r++) for (let c = 0; c < n; c++) if (r < 4 || c < 3 || c >= n - 3) { const i = (r * n + c) * 4; px.push([d[i], d[i + 1], d[i + 2]]); }
    const near = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 < 1500;
    let best = [];
    for (let i = 0; i < px.length; i += 5) { const g = px.filter(p => near(p, px[i])); if (g.length > best.length) best = g; }
    const m = [0, 1, 2].map(k => best.reduce((s, p) => s + p[k], 0) / best.length), share = best.length / px.length;
    return { color: hex(share > .5 ? m : tame(m)), share };
  }
  function tame([r, g, b]) {
    const M = Math.max(r, g, b) / 255, m = Math.min(r, g, b) / 255, d = M - m; let l = (M + m) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0, h = 0;
    if (d) h = M === r / 255 ? ((g - b) / 255 / d + 6) % 6 : M === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4;
    s = Math.min(s, .55); l = Math.max(.38, Math.min(.74, l));
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(h % 2 - 1)), o = l - c / 2, t = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6];
    return t.map(v => (v + o) * 255);
  }

  const cache = new Map(), wait = [], MAX = 4; let busy = 0;
  const slot = f => new Promise((ok, no) => { wait.push(() => f().then(ok, no).finally(() => { busy--; next(); })); next(); });
  function next() { while (busy < MAX && wait.length) { busy++; wait.shift()(); } }
  const timeout = ms => (AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);
  const show = src => new Promise((ok, no) => { const i = new Image(); if (/^https/.test(src)) i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('img')); i.src = src; });
  // 正常走 <img>；网关不让外站图直接显示的话，改成先下载再显示
  const viaFetch = async src => { const b = await (await fetch(src, { signal: timeout(20000) })).blob(); return show(await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); })); };
  // 图只从官方的域名取
  const ours = u => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname.endsWith('.taperelay.com'); } catch { return false; } };
  async function get(id) {
    let src = EMB[id] || (C.pins.includes(id) && C.pics[id] || [])[0], img;
    if (src) img = await show(src);
    else {
      if (C.demo) throw new Error('预览里没带这一枚');
      const j = await (await fetch(C.meta + id, { signal: timeout(12000) })).json();
      const urls = [j.image, ...(j.tap?.image?.uris || [])].filter((u, k, a) => ours(u) && a.indexOf(u) === k);
      for (const u of urls) { try { img = await show(u); } catch { try { img = await viaFetch(u); } catch { /* 换下一个地址 */ } } if (img) break; }
      if (!img) throw new Error('img');
      src = img.src;
    }
    return { src, ...pick(img) };
  }
  const load = id => { if (!cache.has(id)) { const p = slot(() => get(id)); cache.set(id, p); p.catch(() => cache.delete(id)); } return cache.get(id); };
  // 没有 NFT 的钱包：每人一台小矿机。底色、机壳、风扇排法、顶上的部件、灯都由地址算出来，每个地址固定一台。
  // 图案只由算出来的数字拼成，不会把别的字放进页面
  const WALLET = ['#3f62c4', '#7a55c0', '#c2453a', '#17808a', '#b8541d', '#3f8a58', '#a8437f', '#4b5563'];
  const hash = who => { let h = 2166136261; for (const c of who) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; }, own = who => WALLET[hash(who) % WALLET.length];
  const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
  function art(who, { small } = {}) {
    const el = document.createElement('div'), c = own(who); let h = hash(who); el.className = small ? 'av small' : 'av'; paint(el, c);
    const roll = n => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return (h >>> 16) % n; }, id = 'r' + hash(who).toString(36), W = '#ffffff', K = '#0b0c10';
    const lamp = ['#ffce3a', '#5ff0e0', '#b6ff5c', '#ff9d5c'][roll(4)], shell = roll(3), blades = [5, 7, 9][roll(3)], face = [mix(c, K, .62), mix(c, W, .8), '#1d2026'][shell], trim = [mix(c, W, .35), mix(c, K, .45), mix(c, W, .1)][shell], line = mix(c, K, .8);
    const top = mix(face, W, .32), side = mix(face, K, .42), plan = roll(4), cap = roll(4), on = 2 + roll(4);
    // 一个风扇：外圈、发光的内圈、扇叶、轴
    const fan = (x, y, r) => { const a0 = roll(60); const blade = mix(shell === 1 ? c : trim, K, shell === 1 ? .1 : .18), wide = { 5: 1.15, 7: .86, 9: .66 }[blades]; let s = `<circle cx="${x}" cy="${y}" r="${r * 1.12}" fill="${lamp}" fill-opacity=".2"/><circle cx="${x}" cy="${y}" r="${r}" fill="${trim}"/><circle cx="${x}" cy="${y}" r="${r * .88}" fill="${K}"/><circle cx="${x}" cy="${y}" r="${r * .8}" fill="none" stroke="${lamp}" stroke-width="${r * .07}"/>`;
      for (let i = 0; i < blades; i++) s += `<path transform="translate(${x} ${y}) rotate(${a0 + 360 / blades * i}) scale(${r / 20 * wide} ${r / 20})" d="M0 -3C5 -6 8 -11 5 -15C0 -16.500 -5 -15 -6 -12C-3 -10 -2 -6 0 -3Z" fill="${blade}"/><path transform="translate(${x} ${y}) rotate(${a0 + 360 / blades * i}) scale(${r / 20 * wide} ${r / 20})" d="M5 -15C0 -16.500 -5 -15 -6 -12C-2 -14 2 -14 5 -15Z" fill="${W}" fill-opacity=".45"/>`;
      return s + `<circle cx="${x}" cy="${y}" r="${r * .26}" fill="${trim}"/><circle cx="${x}" cy="${y}" r="${r * .13}" fill="${lamp}"/>`; };
    const fans = [() => fan(31, 50, 15) + fan(62, 50, 15), () => fan(41, 52, 21), () => [[33, 41], [60, 41], [33, 63], [60, 63]].map(p => fan(...p, 10.5)).join(''), () => fan(37, 51, 19) + [[66, 41], [66, 61]].map(p => fan(...p, 9)).join('')][plan]();
    // 顶上：提手、两根水冷管、天线、插着的算力板
    const lid = [`<path d="M36 24V15Q36 12 39 12H65Q68 12 68 15V20" fill="none" stroke="${trim}" stroke-width="4"/>`, `<path d="M34 24C34 4 8 14 -2 4M46 24C46 -2 16 8 2 -4" fill="none" stroke="${line}" stroke-width="7"/><path d="M34 24C34 4 8 14 -2 4M46 24C46 -2 16 8 2 -4" fill="none" stroke="${lamp}" stroke-width="3.500"/>`,
      `<path d="M76 21V6M66 22V11" stroke="${trim}" stroke-width="2.500"/><circle cx="76" cy="6" r="3" fill="${lamp}"/><circle cx="66" cy="11" r="2.200" fill="${lamp}"/>`, [32, 44, 56, 68].map(x => `<path d="M${x} 23V11L${x + 6} 8V20Z" fill="${trim}" stroke="${line}"/><path d="M${x + 2} 15L${x + 4} 14" stroke="${lamp}" stroke-width="1.500"/>`).join('')][cap];
    const leds = Array.from({ length: 5 }, (_, i) => `<rect x="${plan === 1 ? 69 : 19 + i * 7}" y="${plan === 1 ? 37 + i * 7 : 77}" width="${plan === 1 ? 6 : 5}" height="3" rx="1.500" fill="${i < on ? lamp : mix(face, K, .5)}"/>`).join('');
    const vents = Array.from({ length: 5 }, (_, i) => `<path d="M83 ${37 + i * 8}L90 ${32.5 + i * 7.6}" stroke="${K}" stroke-width="3" stroke-opacity=".55"/>`).join('');
    el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="${id}" cx=".48" cy=".45" r=".62"><stop offset="0" stop-color="${mix(c, W, .42)}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${mix(c, K, .3)}"/></radialGradient><linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(face, W, .14)}"/><stop offset="1" stop-color="${mix(face, K, .22)}"/></linearGradient></defs>`
      + `<path d="M0 0H100V100H0Z" fill="url(#${id})"/><ellipse cx="52" cy="90" rx="46" ry="7" fill="${K}" fill-opacity=".45"/>${lid}<g stroke="${line}" stroke-width="1.6" stroke-linejoin="round"><path d="M12 28L24 19H94L80 28Z" fill="${top}"/><path d="M80 28L94 19V76L80 88Z" fill="${side}"/><rect x="12" y="28" width="68" height="60" rx="3" fill="url(#${id}f)"/></g>${vents}<path d="M15 31H77" stroke="${W}" stroke-opacity=".28" stroke-width="1.500"/>${fans}${leds}${plan === 1 ? `<rect x="19" y="79" width="34" height="3" rx="1.500" fill="${trim}"/>` : `<rect x="59" y="75" width="15" height="6" rx="1.500" fill="${K}"/><path d="M61 79L64 77L67 78.500L72 76.500" fill="none" stroke="${lamp}" stroke-width="1.200"/>`}<path d="M18 88V92H26V88M66 88V92H74V88" fill="${line}"/></svg>`;
    return el;
  }
  const tone = id => (C.pics[id] || [])[1] || TONE[D.tone(id)] || '#feb915';

  // 一块头像。先是底色加编号，图到了盖上去。onColor 告诉外面准确的颜色
  function tile(id, { small, lazy, onColor } = {}) {
    const el = document.createElement('div'); el.className = small ? 'av small' : 'av'; el.dataset.id = id; paint(el, tone(id));
    const t = document.createElement('i'); t.textContent = id; t.style.setProperty('--n', String(id).length); el.append(t);
    const go = () => load(id).then(r => {
      paint(el, r.color); onColor?.(r.color);
      const m = new Image(); m.alt = small ? '' : window.T('pic', id); m.decoding = small ? 'async' : 'sync'; if (/^https/.test(r.src)) m.crossOrigin = 'anonymous';
      m.onload = () => { el.append(m); el.classList.add('ok'); }; m.src = r.src;
    }).catch(() => el.classList.add('none'));
    if (lazy && 'IntersectionObserver' in window) { const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { o.disconnect(); go(); } }, { rootMargin: '120px' }); o.observe(el); } else go();
    return el;
  }
  return { tile, art, own, load, tone, paint, ink, pick, lum, rgb };
})();
