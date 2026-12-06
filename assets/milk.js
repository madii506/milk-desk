// milk — shared helpers: config, formatting, api, nav, waves, reveal, bubbles, count-ups.
(function () {
  const CONFIG = {
    ca: '',          // $MILK contract address — the CA pill renders only once this is set
    buy: '',         // link to buy $MILK
    chart: '',       // link to the chart
    x: '',           // X account
  };
  const M = (window.MILK = { CONFIG });

  // ---------- formatting
  const nf = (d) => new Intl.NumberFormat('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  M.usd = (n, opt = {}) => {
    if (n == null || !isFinite(n)) return '—';
    const a = Math.abs(n), s = n < 0 ? '−' : '';
    if (opt.full) return s + '$' + nf(a >= 100 ? 0 : 2).format(a);
    if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(2) + 'M';
    if (a >= 1e4) return s + '$' + (a / 1e3).toFixed(1) + 'K';
    if (a >= 100) return s + '$' + nf(0).format(a);
    if (a >= 1) return s + '$' + a.toFixed(2);
    if (a === 0) return '$0';
    return s + '$' + a.toPrecision(3);
  };
  M.num = (n, sig = 5) => {
    if (n == null || !isFinite(n)) return '—';
    const a = Math.abs(n);
    if (a >= 10000) return nf(0).format(n);
    if (a >= 100) return nf(2).format(n);
    if (a >= 1) return n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    return n.toPrecision(sig >= 4 ? 4 : sig);
  };
  M.pct = (x, d = 1, sign = true) => (x == null || !isFinite(x) ? '—' : (sign && x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(d) + '%');
  M.short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '—');
  M.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- api
  M.api = async (path, opts = {}, ms = 15000) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch('/api/' + path, { ...opts, signal: ctl.signal, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
      const j = await r.json().catch(() => ({ ok: false, error: 'Bad response' }));
      if (!r.ok && j.ok !== false) j.ok = false;
      return j;
    } catch (e) {
      return { ok: false, error: e.name === 'AbortError' ? 'Timed out' : 'Offline' };
    } finally { clearTimeout(t); }
  };

  // ---------- token logos
  M.logo = (t) => `<i style="background-image:url('${t.logo}')" data-s="${M.esc(t.sym.slice(0, 1))}"></i>`;
  M.logos = (p, big) => `<span class="lg${big ? ' big' : ''}">${M.logo({ sym: p.base, logo: p.baseLogo })}${M.logo({ sym: p.quote, logo: p.quoteLogo })}</span>`;
  // fall back to a letter when a logo can't load
  M.fixLogos = (root = document) => root.querySelectorAll('.lg i[style]').forEach((i) => {
    if (i.dataset.ck) return; i.dataset.ck = 1;
    const u = /url\('([^']+)'\)/.exec(i.getAttribute('style'));
    if (!u) return;
    const im = new Image();
    im.onerror = () => { i.style.backgroundImage = 'none'; i.textContent = i.dataset.s; };
    im.src = u[1];
  });

  // ---------- sparkline
  M.spark = (vals, w = 110, h = 30, stroke = '#fff') => {
    if (!vals || vals.length < 2) return '';
    const mn = Math.min(...vals), mx = Math.max(...vals), r = mx - mn || 1;
    const pts = vals.map((v, i) => [(i / (vals.length - 1)) * w, h - 3 - ((v - mn) / r) * (h - 6)]);
    const d = 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
  };

  // ---------- count-up
  M.countUp = (el, to, fmt, ms = 1200) => {
    if (!el) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !isFinite(to)) { el.textContent = fmt(to); return; }
    const from = +el.dataset.v || 0; el.dataset.v = to;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(() => { el.textContent = fmt(to); }, ms + 120);
  };

  // ---------- waves between bands
  const W1 = 'M0 46 C120 22 240 22 360 46 C480 70 600 70 720 46 C840 22 960 22 1080 46 C1200 70 1320 70 1440 46 C1560 22 1680 22 1800 46 C1920 70 2040 70 2160 46 C2280 22 2400 22 2520 46 C2640 70 2760 70 2880 46 L2880 90 L0 90 Z';
  const W2 = 'M0 38 C240 54 480 54 720 38 C960 22 1200 22 1440 38 C1680 54 1920 54 2160 38 C2400 22 2640 22 2880 38 L2880 90 L0 90 Z';
  document.querySelectorAll('.wave').forEach((w) => {
    w.setAttribute('aria-hidden', 'true');
    w.innerHTML = `<svg class="w2" viewBox="0 0 2880 90" preserveAspectRatio="none"><path d="${W2}"/></svg><svg class="w1" viewBox="0 0 2880 90" preserveAspectRatio="none"><path d="${W1}"/></svg>`;
  });

  // ---------- nav
  const nav = document.getElementById('nav');
  if (nav) {
    const solid = () => nav.classList.toggle('solid', scrollY > 30 || nav.classList.contains('always'));
    addEventListener('scroll', solid, { passive: true }); solid();
    const here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
    nav.querySelectorAll('.links a').forEach((a) => {
      const p = a.getAttribute('href');
      a.classList.toggle('on', p === here || (p !== '/' && here.startsWith(p)));
    });
  }

  // ---------- reveal on scroll
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('vis'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }) : null;
  M.reveal = (root = document) => root.querySelectorAll('[data-rv]:not(.vis)').forEach((el) => (io ? io.observe(el) : el.classList.add('vis')));
  M.reveal();
  setTimeout(() => document.querySelectorAll('[data-rv]:not(.vis)').forEach((el) => {
    const r = el.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) el.classList.add('vis');
  }), 2500);

  // ---------- rising milk bubbles in the dark bands
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fields = [];
  document.querySelectorAll('canvas.bubbles').forEach((c) => {
    if (reduce) return;
    const ctx = c.getContext('2d');
    const f = { c, ctx, on: false, parts: [] };
    const size = () => {
      const d = Math.min(devicePixelRatio || 1, 1.5);
      c.width = c.clientWidth * d; c.height = c.clientHeight * d; f.d = d;
      const n = Math.round((c.clientWidth * c.clientHeight) / 26000);
      f.parts = Array.from({ length: n }, () => spawn(f, true));
    };
    f.size = size; size(); fields.push(f);
    new IntersectionObserver((es) => { f.on = es[0].isIntersecting; }).observe(c);
  });
  function spawn(f, anywhere) {
    const w = f.c.width, h = f.c.height;
    return { x: Math.random() * w, y: anywhere ? Math.random() * h : h + 20, r: (1.2 + Math.random() * 4.2) * f.d, v: (0.25 + Math.random() * 0.9) * f.d, ph: Math.random() * 6.28, a: 0.06 + Math.random() * 0.22 };
  }
  let last = 0;
  function tick(t) {
    requestAnimationFrame(tick);
    if (document.hidden || t - last < 40) return; // ~24fps
    last = t;
    for (const f of fields) {
      if (!f.on) continue;
      const { ctx, c } = f;
      ctx.clearRect(0, 0, c.width, c.height);
      for (let i = 0; i < f.parts.length; i++) {
        const p = f.parts[i];
        p.y -= p.v; p.ph += 0.03;
        const x = p.x + Math.sin(p.ph) * 6 * f.d;
        if (p.y < -20) f.parts[i] = spawn(f, false);
        ctx.beginPath(); ctx.arc(x, p.y, p.r, 0, 6.283);
        ctx.fillStyle = `rgba(255,255,255,${p.a})`; ctx.fill();
        if (p.r > 3.4 * f.d) { ctx.beginPath(); ctx.arc(x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.28, 0, 6.283); ctx.fillStyle = `rgba(255,255,255,${p.a + 0.2})`; ctx.fill(); }
      }
    }
  }
  if (fields.length) requestAnimationFrame(tick);
  addEventListener('resize', () => fields.forEach((f) => f.size()));

  // ---------- CA pill (only once a CA is configured)
  const ca = document.getElementById('ca');
  if (ca && CONFIG.ca) {
    ca.hidden = false;
    ca.innerHTML = `<span>$MILK</span><span>${M.short(CONFIG.ca)}</span><button type="button">Copy</button>` +
      (CONFIG.buy ? `<a href="${CONFIG.buy}" target="_blank" rel="noopener">Buy</a>` : '') +
      (CONFIG.chart ? `<a href="${CONFIG.chart}" target="_blank" rel="noopener">Chart</a>` : '');
    ca.querySelector('button').onclick = async (e) => { try { await navigator.clipboard.writeText(CONFIG.ca); e.target.textContent = 'Copied'; setTimeout(() => (e.target.textContent = 'Copy'), 1400); } catch {} };
  }

  M.say = (msg) => { const a = document.getElementById('aria'); if (a) a.textContent = msg; };
})();

// ---------- v2: intro, nav, headings, tilt, drips
(function () {
  const M = window.MILK, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const html = document.documentElement, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // smooth, weighted scrolling (desktop pointers only); anchor links glide to their section
  if (window.Lenis && !reduce && !matchMedia('(hover: none)').matches) {
    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.95, smoothWheel: true, anchors: false });
    M.lenis = lenis;
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    if (html.classList.contains('intro')) lenis.stop();
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href*="#"]'); if (!a) return;
      const u = new URL(a.href, location.href);
      if (u.pathname !== location.pathname || !u.hash) return;
      const el = document.getElementById(u.hash.slice(1)); if (!el) return;
      e.preventDefault(); lenis.scrollTo(el, { offset: el.id === 'how' ? 0 : -64, duration: 1.5 });
      history.replaceState(null, '', u.hash);
    });
    if (location.hash) { const el = document.getElementById(location.hash.slice(1)); if (el) setTimeout(() => lenis.scrollTo(el, { offset: -64, immediate: true }), 60); }
  }
  // the hero copy drifts and fades as the page scrolls; the marquee speeds up with the scroll
  const heroEl = document.getElementById('top');
  const mqs = [...document.querySelectorAll('.mq .mqt')].map((el, i) => ({ el, x: 0, dir: el.parentElement.classList.contains('rev') ? 1 : -1, base: i ? 0.35 : 0.5 }));
  mqs.forEach((m) => { m.el.style.animation = 'none'; });
  let lastY = scrollY, vel = 0, lastHp = -1, mqOn = false;
  const mqBox = document.querySelector('.marquee');
  if (mqBox && 'IntersectionObserver' in window) new IntersectionObserver((es) => { mqOn = es[0].isIntersecting; }, { rootMargin: '100px' }).observe(mqBox);
  (function frame() {
    requestAnimationFrame(frame);
    if (html.classList.contains('intro') || document.hidden) return;
    const y = scrollY, dy = y - lastY; lastY = y;
    vel += (Math.abs(dy) - vel) * 0.12;
    if (heroEl) { const hp = Math.round(Math.max(0, Math.min(1, y / (heroEl.offsetHeight || 1))) * 1000) / 1000; if (hp !== lastHp && (hp < 1 || lastHp < 1)) { heroEl.style.setProperty('--hp', hp); lastHp = hp; } }
    if (!reduce && mqOn) mqs.forEach((m) => {
      const half = m.el.scrollWidth / 2 || 1;
      m.x += m.dir * (m.base + vel * 0.35);
      if (m.x <= -half) m.x += half; if (m.x > 0) m.x -= half;
      m.el.style.transform = `translate3d(${m.x.toFixed(2)}px,0,0)`;
    });
  })();

  // intro: no text. drop → splash → milk floods → drains into the site
  const intro = document.getElementById('intro');
  if (intro && html.classList.contains('intro')) {
    intro.classList.add('run');
    let done = false;
    setTimeout(() => window.dispatchEvent(new Event('milk:covered')), 3450);
    // release wakes the page up (animations, scrolling, scrollbar) while the milk still covers it;
    // 'outro' holds the hero copy until the milk drains off it
    let released = false;
    const release = () => { if (released) return; released = true; html.classList.add('outro'); html.classList.remove('intro'); if (M.lenis) M.lenis.start(); try { sessionStorage.setItem('milk:intro', '1'); } catch (e) {} };
    const reveal = () => html.classList.remove('outro');
    const finish = () => { if (done) return; done = true; release(); reveal(); intro.remove(); };
    // drain once the milk has covered the screen AND the 3D scene has drawn (or after a hard limit)
    let drained = false, heroReady = !!window.__heroReady, minDone = false;
    const drain = () => {
      if (drained) return; drained = true;
      release();
      // let the woken page settle for two frames under the milk, then pull the milk away
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { intro.classList.add('drain'); setTimeout(reveal, 380); }, 140)));
    };
    addEventListener('milk:heroready', () => { heroReady = true; if (minDone) drain(); });
    setTimeout(() => { minDone = true; if (heroReady || window.__heroReady) drain(); }, 3780);
    setTimeout(drain, 4600);
    intro.querySelector('.i-flood').addEventListener('animationend', (e) => { if (e.animationName === 'iFloodOut') finish(); });
    intro.addEventListener('click', () => { window.dispatchEvent(new Event('milk:covered')); release(); reveal(); intro.classList.add('skip'); setTimeout(finish, 360); });
    addEventListener('keydown', function k() { if (!done) { release(); reveal(); intro.classList.add('skip'); setTimeout(finish, 360); } removeEventListener('keydown', k); });
    setTimeout(finish, 7200);                        // backstop
  } else if (intro) intro.remove();

  // nav: sliding pill, scroll spy, progress line, phone menu
  const nav = document.getElementById('nav'), links = document.getElementById('navLinks');
  if (links) {
    const ind = document.createElement('span'); ind.className = 'ind'; links.prepend(ind);
    const moveTo = (a) => { if (!a) { ind.style.opacity = 0; return; } ind.style.opacity = 1; ind.style.width = a.offsetWidth + 'px'; ind.style.transform = `translateX(${a.offsetLeft}px)`; };
    let active = null;
    links.querySelectorAll('a').forEach((a) => { a.addEventListener('mouseenter', () => moveTo(a)); });
    links.addEventListener('mouseleave', () => moveTo(active));
    const onHome = location.pathname === '/' || /index\.html$/.test(location.pathname);
    if (onHome && 'IntersectionObserver' in window) {
      const map = new Map();
      links.querySelectorAll('a[href^="/#"]').forEach((a) => { const el = document.getElementById(a.getAttribute('href').slice(2)); if (el) map.set(el, a); });
      const vis = new Map();
      const spy = new IntersectionObserver((es) => {
        es.forEach((e) => vis.set(e.target, e.isIntersecting ? e.intersectionRatio : 0));
        let best = null, br = 0; vis.forEach((r, el) => { if (r > br) { br = r; best = el; } });
        links.querySelectorAll('a').forEach((a) => a.classList.remove('on'));
        active = best ? map.get(best) : null; if (active) active.classList.add('on');
        if (!links.matches(':hover')) moveTo(active);
      }, { threshold: [0, 0.15, 0.3, 0.5], rootMargin: '-30% 0px -45% 0px' });
      map.forEach((a, el) => spy.observe(el));
    } else {
      const here = location.pathname.replace(/\.html$/, '');
      active = [...links.querySelectorAll('a')].find((a) => a.getAttribute('href') === here) || null;
      if (active) { active.classList.add('on'); setTimeout(() => moveTo(active), 50); }
    }
    addEventListener('resize', () => moveTo(active));
  }
  const prog = document.getElementById('nprog');
  if (prog) { const upd = () => { const h = document.documentElement.scrollHeight - innerHeight; prog.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})`; }; addEventListener('scroll', upd, { passive: true }); upd(); }
  const mb = document.getElementById('menuBtn'), mm = document.getElementById('mmenu');
  if (mb && mm) {
    const set = (o) => { mm.hidden = !o; mb.setAttribute('aria-expanded', o); document.body.style.overflow = o ? 'hidden' : ''; if (o) nav.classList.add('solid'); };
    mb.onclick = () => set(mm.hidden);
    mm.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => set(false)));
    addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  }

  // anything off screen stops animating: CSS animations pause, SVG (SMIL) animations pause
  if ('IntersectionObserver' in window) {
    const blocks = [...document.querySelectorAll('body > section, body > div.wave, body > div.marquee, body > header, body > main, body > main > section')];
    const vio = new IntersectionObserver((es) => es.forEach((e) => {
      e.target.classList.toggle('off', !e.isIntersecting);
      e.target.querySelectorAll('svg').forEach((sv) => { if (sv.pauseAnimations && sv.querySelector('animate, animateMotion')) { e.isIntersecting ? sv.unpauseAnimations() : sv.pauseAnimations(); } });
    }), { rootMargin: '150px 0px' });
    blocks.forEach((el) => vio.observe(el));
  }

  // section headings rise word by word
  function split(el) {
    let wi = 0;
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const parts = n.textContent.split(/(\s+)/), frag = document.createDocumentFragment();
          parts.forEach((t) => {
            if (!t) return;
            if (/^\s+$/.test(t)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span'); w.className = 'w';
            const i = document.createElement('span'); i.textContent = t; i.style.setProperty('--wi', wi++);
            w.appendChild(i); frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(el); el.classList.add('split');
  }
  if (!reduce) $$('h2[data-rv]').forEach(split);

  // cards lean toward the pointer
  M.tilt = (root = document) => {
    if (reduce || matchMedia('(hover: none)').matches) return;
    root.querySelectorAll('.dcard, .hcard').forEach((c) => {
      if (c.dataset.tilt) return; c.dataset.tilt = 1; c.classList.add('tilt');
      c.addEventListener('pointermove', (e) => {
        const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        c.style.transform = `perspective(900px) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 9).toFixed(2)}deg) translateY(-6px)`;
      });
      c.addEventListener('pointerleave', () => { c.style.transform = ''; });
    });
  };
  M.tilt();

  // milk drips off the waves into the band below
  if (!reduce) $$('.wave.m2b, .wave.m2n').forEach((w, k) => {
    const band = w.nextElementSibling; if (!band) return;
    const d = document.createElement('div'); d.className = 'drips'; d.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 6; i++) {
      const x = 6 + ((i * 37 + k * 23) % 88), s = 2.6 + ((i * 7 + k) % 5) * 0.5, dl = ((i * 1.3 + k * 0.7) % 4.5).toFixed(2);
      d.insertAdjacentHTML('beforeend', `<i style="--x:${x}%;--s:${s}s;--d:${dl}s"></i>`);
    }
    band.prepend(d);
  });

  // buttons lean toward the pointer (one delegated listener, one write per frame)
  if (!reduce && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let cur = null, px = 0, py = 0, queued = false;
    const clear = (b) => { if (b) { b.style.removeProperty('--mx'); b.style.removeProperty('--my'); b.style.removeProperty('--ax'); } };
    const apply = () => {
      queued = false; if (!cur) return;
      const r = cur.getBoundingClientRect(), x = (px - r.left) / r.width - 0.5, y = (py - r.top) / r.height - 0.5;
      const k = Math.min(1, 160 / r.width);                    // wide buttons move less
      cur.style.setProperty('--mx', (x * 16 * k).toFixed(2) + 'px');
      cur.style.setProperty('--my', (y * 10).toFixed(2) + 'px');
      cur.style.setProperty('--ax', (x * 6).toFixed(2) + 'px');
    };
    document.addEventListener('pointermove', (e) => {
      const b = e.target.closest && e.target.closest('.btn:not([disabled])');
      if (b !== cur) { clear(cur); cur = b; }
      if (!cur) return;
      px = e.clientX; py = e.clientY;
      if (!queued) { queued = true; requestAnimationFrame(apply); }
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { clear(cur); cur = null; });
  }

  // the closer: when it comes into view, the word fills with milk
  const closer = document.querySelector('.closer');
  if (closer && 'IntersectionObserver' in window) {
    const fio = new IntersectionObserver((es) => { if (es[0].isIntersecting) { closer.classList.add('filled'); fio.disconnect(); } }, { threshold: 0.35 });
    fio.observe(closer);
  } else if (closer) closer.classList.add('filled');
})();
