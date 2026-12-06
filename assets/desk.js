// milk — the desk app: open a desk, open and close positions on Ekubo pools, watch the rules live.
(function () {
  const M = window.MILK, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const LS = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const qs = new URLSearchParams(location.search);
  const keys = LS.get('milk:keys') || {};
  const LN = Math.log(1.000001);
  const dispP = (p, t) => { const h = Math.exp(t * LN) * 10 ** (p.t0.dec - p.t1.dec); return p.baseIs1 ? 1 / h : h; };
  const tickFor = (p, v) => Math.log((p.baseIs1 ? 1 / v : v) / 10 ** (p.t0.dec - p.t1.dec)) / LN;
  const sq = (t) => Math.exp((t * LN) / 2);
  const amounts = (L, t, lo, hi) => { const s = sq(t), a = sq(lo), b = sq(hi); if (t < lo) return [L * (1 / a - 1 / b), 0]; if (t >= hi) return [0, L * (b - a)]; return [L * (1 / s - 1 / b), L * (s - a)]; };
  const priceFmt = (p, v) => (v == null || !isFinite(v) ? '—' : p.quote === 'USDC' || p.quote === 'USDT' ? '$' + (v >= 1 ? M.num(v) : v.toPrecision(4)) : M.num(v) + ' ' + p.quote);
  const show = (id) => $$('.view').forEach((v) => (v.hidden = v.id !== id));
  const msg = (el, text, kind) => { el.textContent = text || ''; el.className = 'msg' + (kind ? ' ' + kind : ''); if (text) M.say(text); };

  let POOLS = [], DESK = null, OWNER = false, KEY = null, NP = { pool: null, hist: null, w: 0.05 }, timer = null;

  // ---------------------------------------------------------------- open a desk
  let size = Number(qs.get('size')) || 10000;
  function terms() {
    $$('#sizePick button').forEach((b) => b.classList.toggle('on', +b.dataset.s === size));
    $('#terms').innerHTML = `<li><span>House capital</span><b>${M.usd(size, { full: true })}</b></li>
      <li><span>Fee target to pass</span><b>${M.usd(size * 0.04, { full: true })}</b></li>
      <li><span>Total floor (never trails)</span><b>${M.usd(size * 0.94, { full: true })}</b></li>
      <li><span>Daily floor</span><b>−3% from the day's open</b></li>
      <li><span>Your share once funded</span><b>80% of fees</b></li>
      <li><span>Cost</span><b>Free in beta</b></li>`;
  }
  function wallet(which) {
    if (which === 'braavos') return window.starknet_braavos || null;
    return window.starknet_argentX || window.starknet_ready || null;
  }
  async function connect(which) {
    const w = wallet(which);
    if (!w) throw new Error(which === 'braavos' ? 'Braavos is not installed in this browser.' : 'Argent / Ready is not installed in this browser.');
    let a = null;
    if (w.request) { try { const r = await w.request({ type: 'wallet_requestAccounts' }); a = Array.isArray(r) ? r[0] : null; } catch (e) { if (!w.enable) throw e; } }
    if (!a && w.enable) { const r = await w.enable(); a = (Array.isArray(r) && r[0]) || w.selectedAddress || (w.account && w.account.address); }
    if (!a) throw new Error('The wallet did not share an address.');
    return a;
  }
  function initNew(note) {
    show('vNew'); terms();
    if (note) msg($('#newMsg'), note, 'err');
    $$('#sizePick button').forEach((b) => (b.onclick = () => { size = +b.dataset.s; terms(); }));
    setTimeout(() => {
      [['argent', '#wA'], ['braavos', '#wB']].forEach(([w, el]) => { const ok = !!wallet(w); $(el).textContent = ok ? 'Installed — connect' : 'Not found in this browser'; $(`.wbtn[data-w=${w}]`).classList.toggle('ok', ok); });
    }, 700);
    $$('.wbtn').forEach((b) => (b.onclick = async () => {
      msg($('#newMsg'), 'Asking your wallet…');
      try { const a = await connect(b.dataset.w); $('#addr').value = a; $$('.wbtn').forEach((x) => x.classList.toggle('on', x === b)); msg($('#newMsg'), 'Wallet connected.', 'good'); }
      catch (e) { msg($('#newMsg'), e.message || 'The wallet refused.', 'err'); }
    }));
    $('#openDesk').onclick = async () => {
      const address = $('#addr').value.trim();
      if (!/^0x[0-9a-fA-F]{1,64}$/.test(address)) return msg($('#newMsg'), 'Connect a wallet or paste a Starknet address (0x…).', 'err');
      $('#openDesk').disabled = true; msg($('#newMsg'), 'Opening your desk…');
      const j = await M.api('desk-new', { method: 'POST', body: JSON.stringify({ address, size }) });
      $('#openDesk').disabled = false;
      if (!j.ok) {
        if (j.code === 'EXISTS' && j.id) { $('#newMsg').innerHTML = `This wallet already has an open desk. <a href="/desk?id=${M.esc(j.id)}" style="color:var(--blue);text-decoration:underline">Open it</a>.`; $('#newMsg').className = 'msg err'; return; }
        return msg($('#newMsg'), j.error || 'Could not open the desk.', 'err');
      }
      keys[j.id] = j.key; LS.set('milk:keys', keys); LS.set('milk:current', j.id);
      const u = new URL(location.href); u.searchParams.delete('size'); u.searchParams.set('id', j.id); history.replaceState(null, '', u);
      loadDesk(j.id, { fresh: j.key });
    };
    $('#findBtn').onclick = async () => {
      const a = $('#findAddr').value.trim();
      const j = await M.api('find?address=' + encodeURIComponent(a));
      $('#found').innerHTML = !j.ok ? `<p class="msg err">${M.esc(j.error || 'Not found')}</p>` : !j.desks.length ? '<p class="msg">No desks for that wallet yet.</p>'
        : j.desks.map((d) => `<div class="f"><span>${d.id} · ${M.usd(d.size)} · ${d.status}</span><a href="/desk?id=${d.id}" style="color:var(--blue)">Open →</a></div>`).join('');
    };
    M.reveal();
  }

  // ---------------------------------------------------------------- the desk
  async function loadDesk(id, opt = {}) {
    KEY = keys[id] || null;
    const j = await M.api('desk?id=' + encodeURIComponent(id), { headers: KEY ? { 'x-desk-key': KEY } : {} });
    if (!j.ok) {
      if (LS.get('milk:current') === id) LS.set('milk:current', null);
      if (!DESK) return initNew(j.error || 'That desk could not be loaded.');
      $('#dLive').classList.add('off'); $('#dLive').textContent = 'Reconnecting';
      return;
    }
    const first = !DESK;
    DESK = j.desk; OWNER = j.owner;
    if (OWNER) LS.set('milk:current', id);
    show('vDesk');
    if (opt.fresh) { $('#keyBox').hidden = false; $('#keyVal').textContent = opt.fresh; }
    render(j, first);
    if (first) { await loadPools(); bindNew(); }
    clearTimeout(timer); timer = setTimeout(() => !document.hidden ? loadDesk(id) : (timer = setTimeout(() => loadDesk(id), 5000)), 20000);
  }

  function render(j, first) {
    const d = j.desk;
    $('#dLive').classList.remove('off'); $('#dLive').textContent = 'Live';
    $('#dId').textContent = 'Desk ' + d.id; $('#dAddr').textContent = M.short(d.address);
    M.countUp($('#dEq'), d.equity, (v) => M.usd(v, { full: true }), first ? 1100 : 500);
    const st = $('#dStatus'); st.textContent = d.status === 'trial' ? 'Trial' : d.status; st.className = 'pill ' + d.status;
    $('#dSize').textContent = M.usd(d.size) + ' desk';
    $('#dRet').innerHTML = `<span style="color:${d.ret >= 0 ? 'var(--up)' : 'var(--down)'}">${M.pct(d.ret, 2)}</span>`;
    const inPos = j.positions.filter((p) => !p.closedAt).reduce((a, p) => a + (p.value || 0) + (p.fees || 0), 0);
    M.countUp($('#kFees'), d.fees, (v) => M.usd(v, { full: true }), 700);
    $('#kCash').textContent = M.usd(d.cash, { full: true });
    $('#kPos').textContent = M.usd(inPos, { full: true });
    $('#kPay').textContent = d.status === 'funded' ? M.usd(d.payable, { full: true }) : '—';
    // gauges
    const tg = Math.max(0, Math.min(1, d.fees / d.target));
    $('#gT').textContent = `${M.usd(d.fees, { full: true })} / ${M.usd(d.target, { full: true })}`; $('#gTb').style.width = (d.status === 'funded' ? 100 : tg * 100) + '%';
    const fl = (d.equity - d.floor) / (d.size - d.floor), dl = (d.equity - d.dailyFloor) / (d.dayOpen - d.dailyFloor || 1);
    $('#gF').textContent = M.usd(d.equity - d.floor, { full: true }); setBar($('#gFb'), fl);
    $('#gD').textContent = M.usd(d.equity - d.dailyFloor, { full: true }); setBar($('#gDb'), dl);
    // banners
    const bn = $('#breachNote');
    if (d.status === 'breached') { bn.hidden = false; bn.className = 'banner'; bn.textContent = `This desk broke its ${d.reason || 'floor'} and is closed. It stays on the leaderboard. You can open a new trial desk from the Desk page.`; }
    else if (d.status === 'funded') { bn.hidden = false; bn.className = 'banner good'; bn.textContent = 'Funded. This desk passed its trial: from here 80% of the fees it earns are payable to ' + M.short(d.address) + '.'; }
    else bn.hidden = true;
    $('#ownerNote').hidden = OWNER;
    $('#newPos').hidden = !OWNER || !(d.status === 'trial' || d.status === 'funded');
    $('#payNote').textContent = d.status === 'funded' ? `Payable now: ${M.usd(d.payable, { full: true })}. Payouts start when the reserve is funded; requests from $25.` : 'On a funded desk 80% of the fees it earns become payable. Payouts start when the reserve is funded.';
    positions(j.positions);
    chart(j);
    if (NP.pool) preview();
  }
  function setBar(el, k) {
    k = Math.max(0, Math.min(1, k)); el.style.width = k * 100 + '%';
    el.parentElement.classList.toggle('low', k < 0.5); el.parentElement.classList.toggle('bad', k < 0.2);
  }
  function positions(ps) {
    const open = ps.filter((p) => !p.closedAt), closed = ps.filter((p) => p.closedAt);
    $('#posNote').textContent = `${open.length} open · ${closed.length} closed`;
    if (!ps.length) { $('#posList').innerHTML = `<p class="empty">No positions yet. ${OWNER ? 'Open one on the right: pick a pool, a range and an amount.' : ''}</p>`; return; }
    const pfmt = (p, v) => priceFmt({ quote: p.quote }, v);
    $('#posList').innerHTML = `<div class="pos h"><span>Pool</span><span>Range</span><span>Value</span><span>Fees</span><span></span></div>` + ps.map((p) => `
      <div class="pos${p.closedAt ? ' closed' : ''}">
        <span class="pp">${M.logos({ base: p.base, quote: p.quote, baseLogo: p.baseLogo, quoteLogo: p.quoteLogo })}${p.pair}</span>
        <span class="rng">${pfmt(p, p.lo)} – ${pfmt(p, p.hi)}<br><span class="st ${p.closedAt ? '' : p.inRange ? 'in' : 'out'}">${p.closedAt ? 'closed ' + new Date(p.closedAt).toLocaleDateString() : p.inRange == null ? '' : p.inRange ? '● in range' : '○ out of range'}</span></span>
        <span>${M.usd(p.closedAt ? p.closeUsd : p.value, { full: true })}</span>
        <span style="color:var(--up-m)">+${M.usd(p.fees || 0, { full: true })}</span>
        ${OWNER && !p.closedAt ? `<button class="x" data-id="${p.id}" type="button">Close</button>` : '<span></span>'}
      </div>`).join('');
    M.fixLogos($('#posList'));
    $$('#posList .x').forEach((b) => (b.onclick = async () => {
      b.disabled = true; b.textContent = '…';
      const j = await M.api('desk-close', { method: 'POST', headers: { 'x-desk-key': KEY }, body: JSON.stringify({ id: DESK.id, pos: +b.dataset.id }) });
      if (!j.ok) { b.disabled = false; b.textContent = 'Close'; alertMsg(j.error || 'Could not close it.'); return; }
      M.say('Position closed.'); loadDesk(DESK.id);
    }));
  }
  function alertMsg(t) { msg($('#npMsg'), t, 'err'); }

  function chart(j) {
    const cv = $('#eqc'), box = cv.parentElement, W = box.clientWidth, H = box.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = W * dpr; cv.height = H * dpr;
    const c = cv.getContext('2d'); c.scale(dpr, dpr); c.clearRect(0, 0, W, H);
    const d = j.desk, pts = j.snaps.map((s) => [s[0], s[1]]);
    pts.push([Date.now(), d.equity]);
    if (pts.length === 1) pts.unshift([new Date(d.createdAt).getTime(), d.size]);
    $('#chartNote').textContent = j.snaps.length ? `${j.snaps.length} reads · every 15 min` : 'reads every 15 min';
    const t0 = pts[0][0], t1 = Math.max(pts[pts.length - 1][0], t0 + 1);
    const vals = pts.map((p) => p[1]).concat([d.floor, d.size, d.size * 1.04]);
    let mn = Math.min(...vals), mx = Math.max(...vals); const pad = (mx - mn) * 0.12 || 1; mn -= pad; mx += pad;
    const X = (t) => 54 + ((t - t0) / (t1 - t0)) * (W - 70), Y = (v) => 14 + (1 - (v - mn) / (mx - mn)) * (H - 40);
    c.font = '500 11px Plex, monospace'; c.textAlign = 'left';
    const hline = (v, col, label, dash) => { c.strokeStyle = col; c.setLineDash(dash || []); c.beginPath(); c.moveTo(54, Y(v)); c.lineTo(W - 10, Y(v)); c.stroke(); c.setLineDash([]); c.fillStyle = col; c.fillText(label, 0, Y(v) + 4); };
    hline(d.size, 'rgba(11,22,63,.25)', 'start'); hline(d.floor, '#D63F4A', 'floor', [5, 5]);
    const grd = c.createLinearGradient(0, 14, 0, H); grd.addColorStop(0, 'rgba(29,80,218,.22)'); grd.addColorStop(1, 'rgba(29,80,218,0)');
    c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1]))));
    c.lineTo(X(pts[pts.length - 1][0]), H - 26); c.lineTo(X(pts[0][0]), H - 26); c.closePath(); c.fillStyle = grd; c.fill();
    c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1])))); c.strokeStyle = '#1D50DA'; c.lineWidth = 2.5; c.lineJoin = 'round'; c.stroke();
    const lp = pts[pts.length - 1]; c.fillStyle = '#1D50DA'; c.beginPath(); c.arc(X(lp[0]), Y(lp[1]), 4.5, 0, 6.283); c.fill();
    c.fillStyle = '#5A6B9C'; c.textAlign = 'left'; c.fillText(new Date(t0).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }), 54, H - 6);
    c.textAlign = 'right'; c.fillText('now', W - 10, H - 6);
  }

  // ---------------------------------------------------------------- new position
  async function loadPools() {
    const j = await M.api('pools');
    if (!j.ok) { $('#npMsg').textContent = 'Pools are unreachable right now.'; return; }
    POOLS = j.pools.filter((p) => p.price && p.tick != null);
    const want = qs.get('pool');
    $('#npPool').innerHTML = POOLS.map((p) => `<option value="${p.id}"${p.id === want ? ' selected' : ''}>${p.pair} · ${p.feePct}% · APR ${p.apr == null ? '—' : Math.round(p.apr * 100) + '%'}</option>`).join('');
    await pickPool($('#npPool').value, true);
  }
  async function pickPool(id, fromUrl) {
    NP.pool = POOLS.find((p) => p.id === id); NP.hist = null;
    const lo = Number(qs.get('lo')), hi = Number(qs.get('hi'));
    if (fromUrl && lo > 0 && hi > 0 && qs.get('pool') === id) { $('#npLo').value = M.num(lo, 6); $('#npHi').value = M.num(hi, 6); $$('#npPre button').forEach((b) => b.classList.remove('on')); }
    else preset();
    preview();
    const j = await M.api('pool?id=' + id);
    if (j.ok && NP.pool && NP.pool.id === id) { NP.hist = j.hist; if (j.pool) Object.assign(NP.pool, { tick: j.pool.tick, price: j.pool.price, liq: j.pool.liq }); preview(); }
  }
  function preset() { const p = NP.pool; if (!p) return; $('#npLo').value = fmtIn(p.price * (1 - NP.w)); $('#npHi').value = fmtIn(p.price * (1 + NP.w)); }
  const fmtIn = (v) => (v >= 1000 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(5));
  function bindNew() {
    $('#npPool').onchange = (e) => pickPool(e.target.value);
    $$('#npPre button').forEach((b) => (b.onclick = () => { $$('#npPre button').forEach((x) => x.classList.toggle('on', x === b)); NP.w = +b.dataset.w; preset(); preview(); }));
    ['#npLo', '#npHi'].forEach((s) => ($(s).oninput = () => { $$('#npPre button').forEach((x) => x.classList.remove('on')); preview(); }));
    $('#npUsd').oninput = () => { syncSlider(); preview(); };
    $('#npSlider').oninput = (e) => { $('#npUsd').value = Math.floor(((DESK ? DESK.cash : 0) * e.target.value) / 100); preview(); };
    $('#npMax').onclick = () => { $('#npUsd').value = Math.floor(DESK.cash); syncSlider(); preview(); };
    $('#npGo').onclick = openPos;
    $('#shareBtn').onclick = async () => { try { await navigator.clipboard.writeText(location.origin + '/desk?id=' + DESK.id); $('#shareBtn').textContent = 'Link copied'; setTimeout(() => ($('#shareBtn').textContent = 'Copy desk link'), 1500); } catch {} };
    $('#copyKey').onclick = async () => { try { await navigator.clipboard.writeText($('#keyVal').textContent); $('#copyKey').textContent = 'Copied'; } catch {} };
    $('#dlKey').onclick = () => { const b = new Blob([`milk desk ${DESK.id}\nwallet ${DESK.address}\nkey ${$('#keyVal').textContent}\n`], { type: 'text/plain' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `milk-desk-${DESK.id}.txt`; a.click(); };
    $('#hideKey').onclick = () => ($('#keyBox').hidden = true);
    addEventListener('resize', () => { if (DESK) { drawMini(); } });
    syncSlider();
  }
  function syncSlider() { const c = DESK ? DESK.cash : 0; $('#npSlider').value = c ? Math.min(100, (Number($('#npUsd').value) / c) * 100) : 0; $('#npMax').textContent = DESK ? `· max ${M.usd(Math.floor(DESK.cash), { full: true })}` : ''; }
  function rangeTicks() {
    const p = NP.pool, a = Number($('#npLo').value), b = Number($('#npHi').value);
    if (!(a > 0 && b > 0) || a === b) return null;
    let lo = tickFor(p, Math.min(a, b)), hi = tickFor(p, Math.max(a, b)); if (lo > hi) [lo, hi] = [hi, lo];
    return [lo, hi, Math.min(a, b), Math.max(a, b)];
  }
  function preview() {
    const p = NP.pool; if (!p) return;
    $('#npPrice').textContent = 'now ' + priceFmt(p, p.price);
    const r = rangeTicks(), usd = Number($('#npUsd').value);
    drawMini();
    if (!r || !(usd > 0)) { $('#npPrev').innerHTML = '<div class="r"><span>Set a range and an amount</span><b>—</b></div>'; return; }
    const [lo, hi] = r;
    const [a0u, a1u] = amounts(1, p.tick, lo, hi);
    const per = (a0u / 10 ** p.t0.dec) * (p.t0.usd || 0) + (a1u / 10 ** p.t1.dec) * (p.t1.usd || 0);
    const L = per > 0 ? usd / per : 0;
    const [a0, a1] = amounts(L, p.tick, lo, hi);
    const inr = p.tick >= lo && p.tick < hi;
    const last = (p.spark || []).slice(-24), frac = last.length ? last.filter((v) => v >= r[2] && v <= r[3]).length / last.length : 1;
    const day = (p.fees || 0) * (p.liq ? L / (p.liq + L) : 0) * frac;
    $('#npPrev').innerHTML = `
      <div class="r"><span>Holds</span><b>${M.num(a0 / 10 ** p.t0.dec)} ${p.t0.sym} + ${M.num(a1 / 10 ** p.t1.dec)} ${p.t1.sym}</b></div>
      <div class="r"><span>Status</span><b>${inr ? '● in range' : '○ out of range — earns nothing until the price enters'}</b></div>
      <div class="r"><span>Price inside this range, last 24h</span><b>${Math.round(frac * 100)}%</b></div>
      <div class="r"><span>Fees a day at the last 24h pace</span><b>${M.usd(day, { full: true })}</b></div>`;
  }
  function drawMini() {
    const box = $('#npChart'), cv = box.querySelector('canvas'), p = NP.pool; if (!p) return;
    const W = box.clientWidth, H = box.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = W * dpr; cv.height = H * dpr; const c = cv.getContext('2d'); c.scale(dpr, dpr); c.clearRect(0, 0, W, H);
    const a = p.price / 1.3, b = p.price * 1.3, X = (v) => ((Math.log(v) - Math.log(a)) / (Math.log(b) - Math.log(a))) * W;
    const r = rangeTicks();
    if (r) { c.fillStyle = 'rgba(29,80,218,.10)'; c.fillRect(X(r[2]), 0, X(r[3]) - X(r[2]), H); }
    if (NP.hist) {
      const h = NP.hist, st = (h.hi - h.lo) / h.n;
      for (let i = 0; i < h.n; i++) {
        let v0 = dispP(p, h.lo + st * i), v1 = dispP(p, h.lo + st * (i + 1)); if (v0 > v1) [v0, v1] = [v1, v0];
        const mid = Math.sqrt(v0 * v1), inr = r && mid >= r[2] && mid <= r[3], bh = h.l[i] * (H - 16);
        c.fillStyle = inr ? '#1D50DA' : '#C9D6F7'; c.fillRect(X(v0) + 0.5, H - bh, Math.max(1, X(v1) - X(v0) - 1), bh);
      }
    }
    c.strokeStyle = '#0B163F'; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(X(p.price), 0); c.lineTo(X(p.price), H); c.stroke(); c.setLineDash([]);
  }
  async function openPos() {
    const r = rangeTicks(), usd = Number($('#npUsd').value);
    if (!r) return msg($('#npMsg'), 'Set a min and a max price.', 'err');
    if (!(usd >= 100)) return msg($('#npMsg'), 'Put at least $100 into a position.', 'err');
    $('#npGo').disabled = true; msg($('#npMsg'), 'Reading the pool on Starknet and opening…');
    const j = await M.api('desk-open', { method: 'POST', headers: { 'x-desk-key': KEY }, body: JSON.stringify({ id: DESK.id, pool: NP.pool.id, lo: r[2], hi: r[3], usd }) });
    $('#npGo').disabled = false;
    if (!j.ok) return msg($('#npMsg'), j.error || 'Could not open the position.', 'err');
    msg($('#npMsg'), `Opened ${j.position.pair}: ${M.usd(j.position.usdIn, { full: true })} between ${priceFmt(NP.pool, j.position.lo)} and ${priceFmt(NP.pool, j.position.hi)}.`, 'good');
    loadDesk(DESK.id);
  }

  // ---------------------------------------------------------------- start
  const id = qs.get('id') || LS.get('milk:current');
  if (id) loadDesk(id); else initNew();
})();
