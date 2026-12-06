// milk — pools, leaderboard and reserve pages.
(function () {
  const M = window.MILK, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const LN = Math.log(1.000001);
  const dispP = (p, t) => { const h = Math.exp(t * LN) * 10 ** (p.t0.dec - p.t1.dec); return p.baseIs1 ? 1 / h : h; };
  const priceFmt = (p, v) => (v == null || !isFinite(v) ? '—' : p.quote === 'USDC' || p.quote === 'USDT' ? '$' + (v >= 1 ? M.num(v) : v.toPrecision(4)) : M.num(v) + ' ' + p.quote);

  // ---------------- pools page
  if ($('#poolRows')) {
    let POOLS = [], open = null;
    const load = async (first) => {
      const j = await M.api('pools'), live = $('#poolsLive');
      if (!j.ok) { live.classList.add('off'); live.textContent = 'Reconnecting'; return; }
      live.classList.remove('off'); live.textContent = 'Live';
      POOLS = j.pools.filter((p) => p.price);
      const t = j.totals;
      if (first) {
        $('#totals').innerHTML = `<div>TVL<b id="tT">—</b></div><div>Volume, 24h<b id="tV">—</b></div><div>Fees to LPs, 24h<b id="tF">—</b></div><div>Pools<b>${POOLS.length}</b></div>`;
      }
      M.countUp($('#tT'), t.tvl, M.usd, first ? 1400 : 500); M.countUp($('#tV'), t.vol, M.usd, first ? 1400 : 500); M.countUp($('#tF'), t.fees, M.usd, first ? 1400 : 500);
      const top = POOLS.filter((p) => p.apr != null && p.tvl > 20000).sort((a, b) => b.apr - a.apr).slice(0, 3);
      $('#hot').innerHTML = top.map((p, i) => `<a class="hcard" href="/desk?pool=${p.id}"><div class="t"><span class="pp">${M.logos(p)}${p.pair}</span><span class="rk">#${i + 1} FEE APR</span></div><div class="apr">${Math.round(p.apr * 100).toLocaleString('en-US')}%<small>24h × 365</small></div><div class="m"><span>vol ${M.usd(p.vol)}</span><span>fees ${M.usd(p.fees)}</span><span>${p.feePct}% tier</span></div>${M.spark(p.spark, 130, 46)}<span class="go2">Farm →</span></a>`).join('');
      $('#poolRows').innerHTML = POOLS.map((p) => `<tr data-id="${p.id}" style="cursor:pointer">
        <td><span class="pair">${M.logos(p, true)}<span>${p.pair}<span class="tier">${p.feePct}%</span></span></span></td>
        <td style="text-align:left"><span class="tg">${p.tag || ''}</span></td>
        <td>${M.spark(p.spark)}<span>${priceFmt(p, p.price)}</span></td>
        <td class="${p.chg >= 0 ? 'up' : 'dn'}">${M.pct(p.chg)}</td><td>${M.usd(p.vol)}</td><td>${M.usd(p.tvl)}</td><td>${M.usd(p.fees)}</td>
        <td class="apr">${p.apr == null ? '—' : Math.round(p.apr * 100).toLocaleString('en-US') + '%'}</td>
        <td><a class="go" href="/desk?pool=${p.id}">Farm <span>→</span></a></td></tr>`).join('');
      M.fixLogos(document); M.tilt();
      $$('#poolRows tr').forEach((tr) => tr.addEventListener('click', (e) => { if (e.target.closest('a')) return; detail(tr.dataset.id); }));
      if (open) detail(open, true);
    };
    async function detail(id, keep) {
      const box = $('#pdetail');
      if (!keep && open === id) { open = null; box.hidden = true; return; }
      open = id; box.hidden = false;
      const p = POOLS.find((x) => x.id === id);
      box.innerHTML = `<div class="pd-h"><span class="pair">${M.logos(p, true)}<b>${p.pair}</b></span><span class="mono">${priceFmt(p, p.price)} · ${p.feePct}% fee tier · tick spacing ${p.tickSpacing}</span><a class="btn white sm" href="/desk?pool=${p.id}">Farm this pool <span class="arr">→</span></a></div><div class="pd-c"><canvas></canvas></div><p class="src">Liquidity at each price, ±30% around now, from Ekubo. The dashed line is the price now.</p>`;
      M.fixLogos(box);
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const j = await M.api('pool?id=' + id);
      if (!j.ok || !j.hist || open !== id) return;
      const cv = box.querySelector('canvas'), W = cv.parentElement.clientWidth, H = cv.parentElement.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
      cv.width = W * d; cv.height = H * d; const c = cv.getContext('2d'); c.scale(d, d);
      const pr = j.pool.price, a = pr / 1.3, b = pr * 1.3, X = (v) => ((Math.log(v) - Math.log(a)) / (Math.log(b) - Math.log(a))) * W, h = j.hist, st = (h.hi - h.lo) / h.n;
      for (let i = 0; i < h.n; i++) { let v0 = dispP(p, h.lo + st * i), v1 = dispP(p, h.lo + st * (i + 1)); if (v0 > v1) [v0, v1] = [v1, v0]; const bh = h.l[i] * (H - 30); c.fillStyle = 'rgba(255,255,255,' + (0.35 + 0.5 * h.l[i]) + ')'; c.fillRect(X(v0) + 0.5, H - 20 - bh, Math.max(1, X(v1) - X(v0) - 1), bh); }
      c.strokeStyle = '#6CF0C2'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(X(pr), 0); c.lineTo(X(pr), H - 20); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#9FB6EE'; c.font = '500 11px Plex, monospace'; c.textAlign = 'center';
      [-0.2, -0.1, 0, 0.1, 0.2].forEach((k) => { const v = pr * (1 + k); c.fillText(k ? M.pct(k, 0) : 'now', X(v), H - 4); });
    }
    load(true); setInterval(() => !document.hidden && load(false), 30000);
  }

  // ---------------- leaderboard page
  if ($('#lbRows')) {
    let rows = [];
    const render = () => {
      const f = ($('#lbFind').value || '').trim().toLowerCase().replace(/^0x0*/, '');
      const list = f ? rows.filter((d) => d.address.toLowerCase().replace(/^0x0*/, '').includes(f)) : rows;
      const head = `<div class="row h"><span>#</span><span>Desk</span><span>Fees earned</span><span class="hide-m">Return</span><span class="hide-m">Size</span><span>Status</span></div>`;
      $('#lbRows').innerHTML = head + (list.length ? list.map((d) => `<a class="row" href="/desk?id=${d.id}"><span class="rank">${rows.indexOf(d) + 1}</span><span>${M.short(d.address)}</span><span>${M.usd(d.fees, { full: true })}</span><span class="hide-m">${M.pct(d.ret, 2)}</span><span class="hide-m">${M.usd(d.size)}</span><span class="st ${d.status}">${d.status}</span></a>`).join('')
        : `<p class="empty">${rows.length ? 'No desk matches that wallet.' : 'No desks yet. The first desk on the board could be yours. <a href="/desk" style="color:var(--blue);text-decoration:underline">Open one</a>.'}</p>`);
    };
    const load = async () => {
      const [j, s] = await Promise.all([M.api('board?limit=200'), M.api('stats')]);
      if (!j.ok) { $('#lbRows').innerHTML = '<p class="empty">The leaderboard is unreachable right now.</p>'; return; }
      rows = j.desks; render();
      const st = s.ok && s.stats;
      $('#lbStats').innerHTML = st ? `<div>Desks<b>${st.desks}</b></div><div>Funded<b>${st.funded}</b></div><div>Breached<b>${st.breached}</b></div><div>Fees credited<b>${M.usd(st.fees)}</b></div>` : '';
    };
    $('#lbFind').addEventListener('input', render);
    load(); setInterval(() => !document.hidden && load(), 30000);
  }

  // ---------------- reserve page
  if ($('#rvPays')) {
    (async () => {
      const j = await M.api('reserve'), live = $('#rvLive');
      if (!j.ok) { live.textContent = 'Unreachable'; return; }
      if (!j.address) {
        live.textContent = 'Opens at launch';
        $('#rvAddr').textContent = 'The reserve address is published here at launch.';
        $('#rvBal').innerHTML = ['USDC', 'STRK', 'ETH'].map((k) => `<div><span>${k}</span><b>—</b></div>`).join('');
        $('#rvPays').innerHTML = '<p class="empty">No payouts yet, and none can be made until the reserve is live. Each one will be listed here with its transaction.</p>';
        $('#rvCount').textContent = '0 payouts';
        return;
      }
      live.classList.remove('off'); live.textContent = 'On-chain';
      $('#rvAddr').innerHTML = `<a href="https://voyager.online/contract/${j.address}" target="_blank" rel="noopener" style="text-decoration:underline">${j.address} ↗</a>`;
      const b = j.balances || {};
      $('#rvBal').innerHTML = ['USDC', 'STRK', 'ETH'].map((k) => `<div><span>${k}</span><b>${b[k] == null ? '—' : M.num(b[k])}</b></div>`).join('');
      const ps = j.payouts || [];
      $('#rvCount').textContent = ps.length + ' payouts';
      $('#rvPays').innerHTML = ps.length ? ps.map((p) => `<div class="pos"><span>${M.short(p.address)}</span><span>${M.usd(p.usd, { full: true })}</span><span>${M.num(p.amount)} ${p.token}</span><span>${new Date(p.at).toLocaleDateString()}</span><a href="https://voyager.online/tx/${p.tx}" target="_blank" rel="noopener" style="color:var(--blue)">tx ↗</a></div>`).join('')
        : '<p class="empty">No payouts yet. The first one will show here with its transaction.</p>';
    })();
  }
})();
