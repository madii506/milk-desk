// milk — home page: live pools, ticker, range explorer, rules path, desks, reserve, leaderboard, faq.
(function () {
  const M = window.MILK, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LN = Math.log(1.000001);
  const dispP = (p, tick) => { const h = Math.exp(tick * LN) * 10 ** (p.t0.dec - p.t1.dec); return p.baseIs1 ? 1 / h : h; };
  const tickFor = (p, price) => Math.log((p.baseIs1 ? 1 / price : price) / 10 ** (p.t0.dec - p.t1.dec)) / LN;
  const sq = (t) => Math.exp((t * LN) / 2);
  const amounts = (L, t, lo, hi) => { const s = sq(t), a = sq(lo), b = sq(hi); if (t < lo) return [L * (1 / a - 1 / b), 0]; if (t >= hi) return [0, L * (b - a)]; return [L * (1 / s - 1 / b), L * (s - a)]; };
  const valUsd = (p, L, t, lo, hi) => { const [a0, a1] = amounts(L, t, lo, hi); return (a0 / 10 ** p.t0.dec) * (p.t0.usd || 0) + (a1 / 10 ** p.t1.dec) * (p.t1.usd || 0); };
  const priceFmt = (p, v) => (p.quote === 'USDC' || p.quote === 'USDT' ? (v >= 1 ? '$' + M.num(v) : '$' + v.toPrecision(4)) : M.num(v) + ' ' + p.quote);

  let POOLS = [];

  // ---------- live pools: ticker + table + totals
  async function loadPools(first) {
    const j = await M.api('pools');
    const live = $('#poolsLive');
    if (!j.ok) { if (live) { live.classList.add('off'); live.textContent = 'Reconnecting'; } if (first) $('#tick').innerHTML = '<span class="tk wait">Ekubo data is unreachable right now. Retrying…</span>'; return; }
    if (live) { live.classList.remove('off'); live.textContent = 'Live'; }
    POOLS = j.pools.filter((p) => p.price);
    renderTicker(POOLS); renderTable(POOLS, first); renderTotals(j.totals, first); renderHot(POOLS, first); if (first) renderStrats();
    if (first) initRange();
    else refreshRange();
  }
  function renderTicker(ps) {
    const one = ps.map((p) => {
      const c = p.chg == null ? '' : `<span class="${p.chg >= 0 ? 'up' : 'dn'}">${p.chg >= 0 ? '▲' : '▼'} ${M.pct(Math.abs(p.chg), 1, false)}</span>`;
      return `<span class="tk">${M.logos(p)}<b>${p.pair}</b> ${priceFmt(p, p.price)} ${c} <span>vol ${M.usd(p.vol)}</span><span>APR ${p.apr == null ? '—' : Math.round(p.apr * 100) + '%'}</span></span>`;
    }).join('');
    $('#tick').innerHTML = one + one;
    M.fixLogos($('#tick'));
  }
  function renderTable(ps, first) {
    const rows = ps.map((p) => `<tr data-id="${p.id}">
      <td><span class="pair">${M.logos(p, true)}<span>${p.pair}<span class="tier">${p.feePct}%</span></span></span></td>
      <td style="text-align:left"><span class="tg">${p.tag || ''}</span></td>
      <td>${M.spark(p.spark)}<span class="px">${priceFmt(p, p.price)}</span></td>
      <td class="${p.chg >= 0 ? 'up' : 'dn'}">${M.pct(p.chg)}</td>
      <td data-c="${p.vol}">${M.usd(p.vol)}</td>
      <td data-c="${p.tvl}">${M.usd(p.tvl)}</td>
      <td data-c="${p.fees}">${M.usd(p.fees)}</td>
      <td class="apr">${p.apr == null ? '—' : Math.round(p.apr * 100).toLocaleString('en-US') + '%'}</td>
      <td><a class="go" href="/desk?pool=${p.id}">Farm <span>→</span></a></td></tr>`).join('');
    $('#poolRows').innerHTML = rows;
    M.fixLogos($('#poolRows'));
    if (first) $$('#poolRows td[data-c]').forEach((td) => M.countUp(td, +td.dataset.c, M.usd, 1400));
  }
  function renderTotals(t, first) {
    const el = $('#totals');
    if (!t) return;
    if (!el.innerHTML) el.innerHTML = `<div>TVL in these pools<b id="tT">—</b></div><div>Volume, 24h<b id="tV">—</b></div><div>Fees paid to LPs, 24h<b id="tF">—</b></div>`;
    M.countUp($('#tT'), t.tvl, M.usd, first ? 1600 : 600); M.countUp($('#tV'), t.vol, M.usd, first ? 1600 : 600); M.countUp($('#tF'), t.fees, M.usd, first ? 1600 : 600);
  }

  // the three pools paying the most right now
  function renderHot(ps, first) {
    const el = $('#hot'); if (!el) return;
    const top = ps.filter((p) => p.apr != null && p.tvl > 20000).sort((a, b) => b.apr - a.apr).slice(0, 3);
    el.innerHTML = top.map((p, i) => `<a class="hcard${first ? '' : ' vis'}" href="/desk?pool=${p.id}" data-rv="pop" style="--i:${i}">
      <div class="t"><span class="pp">${M.logos(p)}${p.pair}</span><span class="rk">#${i + 1} FEE APR</span></div>
      <div class="apr"><span data-c="${Math.round(p.apr * 100)}">${Math.round(p.apr * 100).toLocaleString('en-US')}%</span><small>24h × 365</small></div>
      <div class="m"><span>vol ${M.usd(p.vol)}</span><span>fees ${M.usd(p.fees)}</span><span>${p.feePct}% tier</span></div>
      ${M.spark(p.spark, 130, 46)}<span class="go2">Farm →</span></a>`).join('');
    M.fixLogos(el); M.reveal(el); M.tilt(el);
    if (first) el.querySelectorAll('[data-c]').forEach((n) => M.countUp(n, +n.dataset.c, (v) => Math.round(v).toLocaleString('en-US') + '%', 1500));
  }

  // ---------- under the hood: the live core-contract reads
  const HOOD = ['usdc-strk', 'usdc-eth', 'strk-eth'];
  let hoodI = 0, hoodLast = {};
  async function hood() {
    const id = HOOD[hoodI % HOOD.length];
    const j = await M.api('pool?id=' + id);
    const live = $('#hoodLive');
    if (!j.ok || !j.chain) { if (live) { live.classList.add('off'); live.textContent = 'Retrying'; } return; }
    live.classList.remove('off'); live.textContent = 'Live';
    const p = j.pool, c = j.chain;
    $('#hoodPool').textContent = p.pair;
    const set = (sel, v) => { const el = $(sel); if (!el) return; if (hoodLast[sel] !== v) { el.textContent = v; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); hoodLast[sel] = v; } };
    const hx = (v) => { const h = '0x' + BigInt(v).toString(16); return h.length > 22 ? h.slice(0, 12) + '…' + h.slice(-8) : h; };
    set('#hCore', c.core.slice(0, 10) + '…' + c.core.slice(-4));
    set('#hTick', Number(c.tick).toLocaleString('en-US'));
    set('#hPrice', `1 ${p.base} = ${priceFmt(p, p.price)}`);
    set('#hLiq', Number(c.liq).toExponential(4).replace('e+', ' × 10^'));
    set('#hF0', hx(c.fpl0)); set('#hF1', hx(c.fpl1));
    const at = $('#hAt'); at.textContent = `// read ${new Date(c.at || Date.now()).toLocaleTimeString()} · next read in 15s`; at.classList.add('cur');
  }
  (function hoodLoop() {
    const t = $('#hood'); if (!t) return;
    let on = false;
    new IntersectionObserver((es) => { on = es[0].isIntersecting; if (on) hood(); }).observe(t);
    setInterval(() => { if (on && !document.hidden) { hood(); } }, 15000);
    setInterval(() => { if (on && !document.hidden) { hoodI++; hoodLast = {}; hood(); } }, 45000);
  })();

  // ---------- tight / balanced / wide: the price wanders, the range either holds it or doesn't
  (function trio() {
    const svgs = $$('.trio .mini'); if (!svgs.length) return;
    const parts = svgs.map((svg, k) => {
      const g = svg.querySelector('.mb'), rr = svg.querySelector('.mr');
      const bars = [];
      for (let i = 0; i < 22; i++) { const x = 6 + i * 9.6, d = (i - 10.5) / 5, h = 10 + 56 * Math.exp(-d * d); const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); r.setAttribute('x', x); r.setAttribute('y', 76 - h); r.setAttribute('width', 6.5); r.setAttribute('height', h); r.setAttribute('rx', 1.5); g.appendChild(r); bars.push([r, x + 3]); }
      const pl = document.createElementNS('http://www.w3.org/2000/svg', 'line'); pl.setAttribute('class', 'pl'); pl.setAttribute('y1', 2); pl.setAttribute('y2', 78); svg.appendChild(pl);
      return { bars, rr, pl, x0: +rr.getAttribute('x'), x1: +rr.getAttribute('x') + +rr.getAttribute('width'), ph: k * 1.7 };
    });
    let t = 0, on = false;
    new IntersectionObserver((es) => { on = es[0].isIntersecting; }).observe($('.trio'));
    const loop = () => {
      requestAnimationFrame(loop); if (!on || document.hidden) return;
      t += 0.012;
      parts.forEach((p) => {
        const x = 110 + 46 * Math.sin(t + p.ph) + 18 * Math.sin(t * 2.3 + p.ph);
        p.pl.setAttribute('x1', x); p.pl.setAttribute('x2', x);
        const inr = x >= p.x0 && x <= p.x1; p.rr.classList.toggle('out', !inr);
        p.bars.forEach(([r, cx]) => r.classList.toggle('in', inr && cx >= p.x0 && cx <= p.x1));
      });
    };
    if (!reduce) loop(); else parts.forEach((p) => p.pl.setAttribute('x1', 110));
  })();

  // ---------- range explorer
  const RX = { id: null, pool: null, hist: null, lo: null, hi: null, size: 10000, w: 0.05 };
  const chart = $('#rxChart'), cv = chart && chart.querySelector('canvas');
  function initRange() {
    const pick = ['usdc-strk', 'usdc-eth', 'strk-eth', 'usdc-ekubo'];
    const ps = pick.map((id) => POOLS.find((p) => p.id === id)).filter(Boolean);
    $('#rxTabs').innerHTML = ps.map((p, i) => `<button class="tab${i ? '' : ' on'}" data-id="${p.id}">${M.logos(p)}${p.pair}</button>`).join('');
    M.fixLogos($('#rxTabs'));
    $$('#rxTabs .tab').forEach((b) => (b.onclick = () => { $$('#rxTabs .tab').forEach((x) => x.classList.toggle('on', x === b)); selectPool(b.dataset.id); }));
    $$('#rxSizes button').forEach((b) => (b.onclick = () => { $$('#rxSizes button').forEach((x) => x.classList.toggle('on', x === b)); RX.size = +b.dataset.s; calc(); }));
    $$('#rxPresets button').forEach((b) => (b.onclick = () => { $$('#rxPresets button').forEach((x) => x.classList.toggle('on', x === b)); RX.w = +b.dataset.w; setPreset(); }));
    dragHandles();
    if (ps[0]) selectPool(ps[0].id);
    addEventListener('resize', draw);
  }
  async function selectPool(id) {
    RX.id = id; RX.pool = POOLS.find((p) => p.id === id); RX.hist = null;
    setPreset();
    const j = await M.api('pool?id=' + id);
    if (j.ok && RX.id === id) { RX.hist = j.hist; if (j.pool) Object.assign(RX.pool, { liq: j.pool.liq, tick: j.pool.tick, price: j.pool.price }); setPreset(); }
  }
  function refreshRange() { if (!RX.id) return; const p = POOLS.find((x) => x.id === RX.id); if (p) { RX.pool = Object.assign(RX.pool || {}, p); calc(); draw(); } }
  function setPreset() { const p = RX.pool; if (!p) return; RX.lo = p.price * (1 - RX.w); RX.hi = p.price * (1 + RX.w); calc(); draw(); }
  function domain() { const p = RX.pool; return [p.price / 1.3, p.price * 1.3]; }
  const xOf = (v, W) => { const [a, b] = domain(); return ((Math.log(v) - Math.log(a)) / (Math.log(b) - Math.log(a))) * W; };
  const vOf = (x, W) => { const [a, b] = domain(); return Math.exp(Math.log(a) + (x / W) * (Math.log(b) - Math.log(a))); };
  function draw() {
    if (!cv || !RX.pool) return;
    const W = chart.clientWidth, H = chart.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
    cv.width = W * d; cv.height = H * d;
    const c = cv.getContext('2d'); c.scale(d, d); c.clearRect(0, 0, W, H);
    const base = H - 30, top = 22, p = RX.pool;
    // grid + axis labels
    c.font = '500 11px Plex, monospace'; c.fillStyle = '#5A6B9C'; c.strokeStyle = 'rgba(11,22,63,.07)';
    for (let k = -2; k <= 2; k++) { const v = p.price * Math.pow(1.13, k); const x = xOf(v, W); c.beginPath(); c.moveTo(x, top); c.lineTo(x, base); c.stroke(); c.textAlign = 'center'; c.fillText(k ? M.pct(Math.pow(1.13, k) - 1, 0) : 'now', x, H - 10); }
    const xl = xOf(RX.lo, W), xh = xOf(RX.hi, W);
    c.fillStyle = 'rgba(29,80,218,.07)'; c.fillRect(xl, top - 10, xh - xl, base - top + 10);
    // bars from the pool's real liquidity
    if (RX.hist) {
      const h = RX.hist, n = h.n, step = (h.hi - h.lo) / n;
      for (let i = 0; i < n; i++) {
        const t0 = h.lo + step * i, t1 = t0 + step;
        let v0 = dispP(p, t0), v1 = dispP(p, t1); if (v0 > v1) [v0, v1] = [v1, v0];
        const x0 = xOf(v0, W), x1 = xOf(v1, W), bh = h.l[i] * (base - top - 18);
        const mid = Math.sqrt(v0 * v1), inr = mid >= RX.lo && mid <= RX.hi;
        c.fillStyle = inr ? '#1D50DA' : '#C9D6F7';
        c.fillRect(x0 + 0.5, base - bh, Math.max(1, x1 - x0 - 1), bh);
      }
    } else {
      c.fillStyle = '#5A6B9C'; c.textAlign = 'center'; c.fillText('Reading the pool’s liquidity…', W / 2, H / 2);
    }
    // price now
    const xn = xOf(p.price, W);
    c.strokeStyle = '#0B163F'; c.lineWidth = 1.5; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(xn, top - 8); c.lineTo(xn, base); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#0B163F'; c.beginPath(); c.arc(xn, top - 8, 4, 0, 6.283); c.fill();
    c.strokeStyle = 'rgba(11,22,63,.18)'; c.beginPath(); c.moveTo(0, base + 0.5); c.lineTo(W, base + 0.5); c.stroke();
    place($('#hL'), xl, priceFmt(p, RX.lo)); place($('#hR'), xh, priceFmt(p, RX.hi));
  }
  function place(h, x, label) { h.style.left = x + 'px'; h.querySelector('span').textContent = label; }
  function dragHandles() {
    ['hL', 'hR'].forEach((id) => {
      const h = document.getElementById(id);
      h.addEventListener('pointerdown', (e) => {
        h.setPointerCapture(e.pointerId); $$('#rxPresets button').forEach((x) => x.classList.remove('on'));
        const move = (ev) => {
          const r = chart.getBoundingClientRect(), x = Math.max(4, Math.min(r.width - 4, ev.clientX - r.left));
          const v = vOf(x, r.width), p = RX.pool;
          if (id === 'hL') RX.lo = Math.min(v, RX.hi / 1.002); else RX.hi = Math.max(v, RX.lo * 1.002);
          calc(); draw();
        };
        const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); };
        h.addEventListener('pointermove', move); h.addEventListener('pointerup', up);
      });
    });
  }
  function calc() {
    const p = RX.pool; if (!p || p.tick == null) return;
    let lo = tickFor(p, RX.lo), hi = tickFor(p, RX.hi); if (lo > hi) [lo, hi] = [hi, lo];
    const per = valUsd(p, 1, p.tick, lo, hi), L = per > 0 ? RX.size / per : 0;
    const inr = p.tick >= lo && p.tick < hi;
    const share = inr && p.liq ? L / (p.liq + L) : 0;
    // only count the hours of the last day the price actually spent inside this range
    const last = (p.spark || []).slice(-24), lo$ = Math.min(RX.lo, RX.hi), hi$ = Math.max(RX.lo, RX.hi);
    const frac = last.length ? last.filter((v) => v >= lo$ && v <= hi$).length / last.length : 1;
    const day = (p.fees || 0) * (p.liq ? L / (p.liq + L) : 0) * frac;
    M.countUp($('#oDay'), day, (v) => M.usd(v), 500);
    M.countUp($('#oKeep'), day * 0.8, (v) => M.usd(v), 500);
    $('#oRange').textContent = `${priceFmt(p, RX.lo)} – ${priceFmt(p, RX.hi)}`;
    $('#oShare').textContent = inr ? (share * 100 < 0.01 ? '<0.01%' : (share * 100).toFixed(2) + '%') : '0% (out of range)';
    $('#oTime').textContent = Math.round(frac * 100) + '% of the last 24h';
    $('#oNow').textContent = priceFmt(p, p.price);
    $('#oIn').innerHTML = `<span class="inrange${inr ? '' : ' no'}">${inr ? 'In range' : 'Out of range'}</span>`;
    $('#rxGo').href = `/desk?pool=${p.id}&lo=${RX.lo.toPrecision(6)}&hi=${RX.hi.toPrecision(6)}&size=${RX.size}`;
  }

  // ---------- step art
  (function typed() {
    const el = $('#typed'); if (!el) return;
    const s = '0x07a1…c3f2'; let i = 0, dir = 1;
    setInterval(() => { i += dir; if (i > s.length + 6) dir = -1; if (i < 2) dir = 1; el.textContent = s.slice(0, Math.min(i, s.length)) + (i % 2 ? '▍' : ''); }, 170);
  })();
  (function chips() {
    const cs = $$('#chips .chip'); if (!cs.length) return; let k = 0;
    const on = () => { cs.forEach((c, i) => { const r = c.querySelector('rect'), t = c.querySelector('text'); r.setAttribute('fill', i === k ? '#1D50DA' : '#fff'); r.setAttribute('stroke', i === k ? '#1D50DA' : '#C9D6F7'); t.style.fill = i === k ? '#fff' : ''; }); k = (k + 1) % cs.length; };
    on(); setInterval(on, 1500);
  })();
  (function rangeArt() {
    const svg = $('#rangeart'); if (!svg) return;
    const N = 26, hs = [];
    for (let i = 0; i < N; i++) { const x = i - N / 2; hs.push(24 + 120 * Math.exp(-(x * x) / 40) + 18 * Math.abs(Math.sin(i * 1.7))); }
    svg.innerHTML = hs.map((h, i) => `<rect class="bar-h" x="${24 + i * 10}" y="${180 - h}" width="7" height="${h}" rx="2"/>`).join('') +
      `<rect id="ra-l" x="0" y="16" width="3" height="166" fill="#0B163F"/><rect id="ra-r" x="0" y="16" width="3" height="166" fill="#0B163F"/><line id="ra-p" y1="8" y2="182" stroke="#1D50DA" stroke-width="2" stroke-dasharray="3 3"/>`;
    const bars = [...svg.querySelectorAll('.bar-h')], L = svg.querySelector('#ra-l'), R = svg.querySelector('#ra-r'), P = svg.querySelector('#ra-p');
    let t = 0, on = false;
    new IntersectionObserver((es) => { const was = on; on = es[0].isIntersecting; if (on && !was && !reduce) requestAnimationFrame(loop); }).observe(svg);
    const loop = () => {
      if (!on) return;
      t += 0.016; const w = 40 + 30 * Math.sin(t * 0.7), c = 150 + 22 * Math.sin(t * 0.45);
      const l = c - w, r = c + w, px = 150 + 34 * Math.sin(t * 1.3);
      L.setAttribute('x', l); R.setAttribute('x', r); P.setAttribute('x1', px); P.setAttribute('x2', px);
      bars.forEach((b, i) => { const x = 24 + i * 10 + 3; b.classList.toggle('in', x > l && x < r); });
      if (!reduce && on) requestAnimationFrame(loop);
    };
    on = true; loop(); on = false;
  })();

  // ---------- 02 pinned: scroll progress picks the step
  (function pinned() {
    const sec = $('#how'), steps = $$('#psteps li'), views = $$('#stage .sv'), bar = $('#pbar'), num = $('#stageN');
    if (!sec || !steps.length) return;
    let cur = -1;
    const set = (k) => {
      if (k === cur) return; cur = k;
      steps.forEach((s, i) => s.classList.toggle('on', i === k));
      views.forEach((v, i) => v.classList.toggle('on', i === k));
      num.textContent = `0${k + 1} / 0${steps.length}`;
    };
    const mobile = () => matchMedia('(max-width: 900px)').matches;
    let auto = 0;
    (function tick() {
      requestAnimationFrame(tick);
      if (mobile()) return;
      const r = sec.getBoundingClientRect(), span = sec.offsetHeight - innerHeight;
      const p = Math.max(0, Math.min(1, -r.top / (span || 1)));
      bar.style.width = (p * 100).toFixed(2) + '%';
      set(Math.min(steps.length - 1, Math.floor(p * steps.length * 0.999)));
    })();
    setInterval(() => { if (mobile() && !document.hidden) { auto = (auto + 1) % steps.length; views.forEach((v, i) => v.classList.toggle('on', i === auto)); num.textContent = `0${auto + 1} / 0${steps.length}`; } }, 3200);
    set(0);
  })();

  // ---------- 05 strategies, priced from the live pools
  const STRATS = [
    { k: 'Low risk', name: 'Stable farmer', id: 'usdc-usdt', w: 0.002, risk: 1, text: 'Two dollars that track each other. A very tight range, tiny moves, steady small fees.' },
    { k: 'High risk', name: 'Fee-tier hunter', id: 'usdc-ekubo', w: 0.08, risk: 3, text: 'The 1% fee tier: every swap pays twenty times what a 0.05% pool pays. Thinner pool, sharper moves.' },
    { k: 'Medium risk', name: 'Blue-chip balanced', id: 'usdc-eth', w: 0.05, risk: 2, text: 'ETH against USDC with room to move. Earns through normal days, survives most swings.' },
    { k: 'High risk', name: 'Volatile hunter', id: 'usdc-strk', w: 0.1, risk: 3, text: 'The busiest pool on Starknet. Big fees and big moves; watch the floors.' },
  ];
  function renderStrats() {
    const el = $('#strats'); if (!el || !POOLS.length) return;
    el.innerHTML = STRATS.map((st, i) => {
      const p = POOLS.find((x) => x.id === st.id); if (!p) return '';
      const lo = p.price * (1 - st.w), hi = p.price * (1 + st.w);
      let tlo = tickFor(p, lo), thi = tickFor(p, hi); if (tlo > thi) [tlo, thi] = [thi, tlo];
      const per = valUsd(p, 1, p.tick, tlo, thi), L = per > 0 ? 10000 / per : 0;
      const last = (p.spark || []).slice(-24), frac = last.length ? last.filter((v) => v >= lo && v <= hi).length / last.length : 1;
      const day = (p.fees || 0) * (p.liq ? L / (p.liq + L) : 0) * frac;
      // the pool's real last 48h against this range: bright where the price sat inside it
      const sp = (p.spark || []).slice(-48);
      let chart = '';
      if (sp.length > 4) {
        const W = 220, H = 64, mn = Math.min(lo, ...sp), mx = Math.max(hi, ...sp), pad = (mx - mn) * 0.14 || mx * 0.002;
        const a = mn - pad, b = mx + pad, Y = (v) => H - ((v - a) / (b - a)) * H, X = (k) => (k / (sp.length - 1)) * W;
        const d = sp.map((v, k) => (k ? 'L' : 'M') + X(k).toFixed(1) + ' ' + Y(v).toFixed(1)).join('');
        const yH = Y(hi), yL = Y(lo), bh = Math.max(1, yL - yH).toFixed(1);
        chart = `<div class="sch"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
          <defs><clipPath id="scl${i}"><rect x="0" y="${yH.toFixed(1)}" width="${W}" height="${bh}"/></clipPath></defs>
          <rect class="band" x="0" y="${yH.toFixed(1)}" width="${W}" height="${bh}"/>
          <line class="edge" x1="0" x2="${W}" y1="${yH.toFixed(1)}" y2="${yH.toFixed(1)}"/><line class="edge" x1="0" x2="${W}" y1="${yL.toFixed(1)}" y2="${yL.toFixed(1)}"/>
          <path class="ln dim" d="${d}" pathLength="1"/><path class="ln" d="${d}" pathLength="1" clip-path="url(#scl${i})"/></svg>
          <span class="now" style="top:${((Y(sp[sp.length - 1]) / H) * 100).toFixed(1)}%"></span>
          <span class="cap"><span>Last 48h</span><span>In range ${Math.round(frac * 100)}% of 24h</span></span></div>`;
      }
      return `<div class="strat" data-rv="pop" style="--i:${i}">
        <span class="k">${st.k}</span><h3>${st.name}</h3>
        <span class="pp">${M.logos(p)}${p.pair} · ±${+(st.w * 100).toFixed(1)}%</span>
        <span class="rg">${priceFmt(p, lo)} – ${priceFmt(p, hi)}</span>
        ${chart}
        <div class="risk">${[1, 2, 3].map((n) => `<i class="${n <= st.risk ? 'on' : ''}"></i>`).join('')}<span>RISK</span></div>
        <div class="nums"><div><span>Pool fee APR</span><b>${p.apr == null ? '—' : Math.round(p.apr * 100).toLocaleString('en-US') + '%'}</b></div><div><span>$10K, a day</span><b>${M.usd(day)}</b></div></div>
        <p>${st.text}</p>
        <a class="btn white sm" href="/desk?pool=${p.id}&lo=${lo.toPrecision(6)}&hi=${hi.toPrecision(6)}">Use this setup <span class="arr">→</span></a>
      </div>`;
    }).join('');
    M.fixLogos(el); M.reveal(el);
  }

  // ---------- rules path: a desk climbing to its fee target
  (function rulesPath() {
    const svg = $('#pathsvg'); if (!svg) return;
    const g = svg.querySelector('.grid');
    for (let x = 20; x <= 580; x += 40) g.insertAdjacentHTML('beforeend', `<line x1="${x}" x2="${x}" y1="20" y2="400"/>`);
    const eq = $('#pEq'), area = $('#pArea'), dot = $('#pDot'), stamp = $('#pStamp');
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    function build() {
      const pts = []; let y = 232;
      for (let i = 0; i <= 56; i++) {
        const x = 20 + i * 10;
        y += -2.6 + (rnd() - 0.5) * 13 + (i > 30 ? -0.8 : 0);
        y = Math.max(96, Math.min(330, y));
        if (i > 48) y = Math.min(y, 92 - (i - 48) * 3);
        pts.push([x, y]);
      }
      return pts;
    }
    function play() {
      const pts = build();
      const d = 'M' + pts.map((p) => p.join(' ')).join(' L');
      eq.setAttribute('d', d); area.setAttribute('d', d + ` L${pts[pts.length - 1][0]} 400 L20 400 Z`);
      const len = eq.getTotalLength();
      eq.style.strokeDasharray = len; eq.style.strokeDashoffset = len; stamp.setAttribute('opacity', 0);
      area.style.opacity = 0;
      const t0 = performance.now(), dur = reduce ? 1 : 5200;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        eq.style.strokeDashoffset = len * (1 - k);
        const pt = eq.getPointAtLength(len * k); dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y);
        area.style.opacity = k * 0.9;
        if (pt.y <= 92) stamp.setAttribute('opacity', 1);
        if (k < 1) requestAnimationFrame(step); else { stamp.setAttribute('opacity', 1); if (!reduce) setTimeout(play, 3400); }
      };
      requestAnimationFrame(step);
    }
    new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { o.disconnect(); play(); } }, { threshold: 0.3 }).observe(svg);
  })();

  // ---------- desk cards
  (function desks() {
    const el = $('#deskCards'); if (!el) return;
    el.innerHTML = [5000, 10000, 25000].map((s, i) => `<div class="dcard${i === 1 ? ' mid' : ''}" data-rv="pop" style="--i:${i}">
      <span class="tag">Free in beta</span>
      <div class="k">Trial desk</div><div class="sz">$${s / 1000}K</div>
      <ul>
        <li><span>Fee target</span><b>${M.usd(s * 0.04, { full: true })}</b></li>
        <li><span>Total floor</span><b>${M.usd(s * 0.94, { full: true })}</b></li>
        <li><span>Daily floor</span><b>−3% from open</b></li>
        <li><span>Your share once funded</span><b>80% of fees</b></li>
      </ul>
      <a class="btn ${i === 1 ? 'white' : 'blue'}" href="/desk?size=${s}">Open a $${s / 1000}K desk <span class="arr">→</span></a>
      <img class="cartonmini" src="/assets/carton.png" alt="">
    </div>`).join('');
    M.reveal(el); M.tilt(el);
  })();

  // ---------- reserve
  async function reserve() {
    const j = await M.api('reserve');
    const addr = $('#resAddr'), live = $('#resLive');
    if (!j.ok) { live.textContent = 'Unreachable'; return; }
    if (!j.address) {
      addr.innerHTML = `<span>Reserve wallet</span><span class="live off">Opens at launch</span>`;
      $('#resLedger').innerHTML = `<p class="empty">The reserve address is published here at launch. Until then no payouts can be made, and none are shown.</p>`;
      return;
    }
    addr.innerHTML = `<a href="https://voyager.online/contract/${j.address}" target="_blank" rel="noopener">${M.short(j.address)} ↗</a><span class="live">On-chain</span>`;
    const b = j.balances || {};
    $('#resBal').innerHTML = ['USDC', 'STRK', 'ETH'].map((k) => `<div><span>${k}</span><b>${b[k] == null ? '—' : M.num(b[k])}</b></div>`).join('');
    const pays = j.payouts || [];
    $('#resLedger').innerHTML = pays.length ? pays.slice(0, 5).map((p) => `<div class="row"><span>${M.short(p.address)}</span><span>${M.usd(p.usd)}</span><a href="https://voyager.online/tx/${p.tx}" target="_blank" rel="noopener">tx ↗</a></div>`).join('')
      : `<p class="empty">No payouts yet. The first one will show here with its transaction.</p>`;
  }

  // ---------- leaderboard
  async function bstats() {
    const j = await M.api('stats'); const el = $('#bstats');
    if (!el || !j.ok || !j.stats || !j.stats.desks) return;
    const s = j.stats;
    el.innerHTML = `<div>Desks opened<b data-c="${s.desks}">0</b></div><div>Funded<b data-c="${s.funded}">0</b></div><div>Fees credited<b data-c="${s.fees}" data-u="1">$0</b></div><div>Open positions<b data-c="${s.open}">0</b></div>`;
    el.querySelectorAll('[data-c]').forEach((n) => M.countUp(n, +n.dataset.c, n.dataset.u ? (v) => M.usd(v) : (v) => Math.round(v).toLocaleString('en-US'), 1300));
  }
  async function board() {
    const el = $('#boardRows'); const j = await M.api('board?limit=8');
    const head = `<div class="row h"><span>#</span><span>Desk</span><span>Fees earned</span><span class="hide-m">Return</span><span class="hide-m">Size</span><span>Status</span></div>`;
    if (!j.ok) { el.innerHTML = head + `<p class="empty">The leaderboard is unreachable right now.</p>`; return; }
    if (!j.desks.length) {
      // nobody on the board yet: three open seats, honest and waiting
      const seat = (n) => `<div class="seat s${n}"><div class="ring"><b>${n}</b><svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="37"/></svg></div><span class="who">Open seat</span><div class="block"><span>#${n}</span></div></div>`;
      el.innerHTML = `<div class="podium">${seat(2)}${seat(1)}${seat(3)}</div>
        <div class="pempty"><p>No desks yet. The first desk on the board could be yours.</p><a class="btn blue" href="/desk">Take seat #1 <span class="arr">→</span></a></div>`;
      el.classList.add('isempty');
      return;
    }
    el.classList.remove('isempty');
    el.innerHTML = head + j.desks.map((d, i) => `<a class="row" href="/desk?id=${d.id}"><span class="rank">${i + 1}</span><span>${M.short(d.address)}</span><span>${M.usd(d.fees, { full: true })}</span><span class="hide-m">${M.pct(d.ret, 2)}</span><span class="hide-m">${M.usd(d.size)}</span><span class="st ${d.status}">${d.status}</span></a>`).join('');
  }

  // ---------- faq
  $$('.qa button').forEach((b) => (b.onclick = () => b.parentElement.classList.toggle('open')));

  loadPools(true);
  setInterval(() => { if (!document.hidden) loadPools(false); }, 30000);
  reserve(); board(); bstats();
})();
