// milk API: live pools, the desk engine, leaderboard, reserve.
import { POOL, TOKENS } from './_pools.js';
import { poolsPayload, poolStateCached, prices, liquidityHist, shapePool, stats as poolStats, history, balanceOf } from './_chain.js';
import * as D from './_desk.js';
import { hasDb, q } from './_db.js';

const hits = new Map();
function limited(ip, key, max, ms) {
  const k = ip + ':' + key, now = Date.now();
  const a = (hits.get(k) || []).filter((t) => now - t < ms);
  a.push(now); hits.set(k, a);
  if (hits.size > 5000) hits.clear();
  return a.length > max;
}
async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 20000) break; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}
const needDb = () => { if (!hasDb()) throw Object.assign(new Error('The desk database is being connected. Try again in a few minutes.'), { status: 503 }); };

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const op = url.searchParams.get('op') || '';
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'ip';
  const send = (code, obj, cache) => {
    res.statusCode = code;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', cache || 'no-store');
    res.end(JSON.stringify(obj));
  };
  try {
    if (limited(ip, 'all', 240, 60000)) return send(429, { ok: false, error: 'Too many requests. Slow down a little.' });
    const key = req.headers['x-desk-key'] || '';
    switch (op) {
      case 'pools':
        return send(200, await poolsPayload(), 'public, s-maxage=20, stale-while-revalidate=60');
      case 'pool': {
        const p = POOL[url.searchParams.get('id')];
        if (!p) return send(404, { ok: false, error: 'Unknown pool' });
        const [st, px, s, h] = await Promise.all([poolStateCached(p), prices(), poolStats(p).catch(() => null), history(p).catch(() => [])]);
        const hist = await liquidityHist(p, st.tick).catch(() => null);
        return send(200, { ok: true, pool: shapePool(p, st, s, px, h), hist, chain: { core: '0x00000005dd3d2f4429af886cd1a3b08289dbcea99a294197e9eb43b0e0325b4b', tick: st.tick, sqrt: st.sqrt, liq: st.liq, fpl0: st.fpl0, fpl1: st.fpl1, at: st.at } }, 'public, s-maxage=15, stale-while-revalidate=60');
      }
      case 'reserve': {
        const addr = process.env.MILK_RESERVE ? D.normAddr(process.env.MILK_RESERVE) : null;
        let balances = null;
        if (addr) {
          const toks = [TOKENS.USDC, TOKENS.STRK, TOKENS.ETH];
          const vals = await Promise.all(toks.map((t) => balanceOf(t.addr, addr).then((v) => Number(v) / 10 ** t.dec).catch(() => null)));
          balances = Object.fromEntries(toks.map((t, i) => [t.sym, vals[i]]));
        }
        const pays = hasDb() ? await D.payouts(20).catch(() => []) : [];
        return send(200, { ok: true, address: addr, balances, payouts: pays }, 'public, s-maxage=30, stale-while-revalidate=60');
      }
      case 'board':
        if (!hasDb()) return send(200, { ok: true, desks: [], db: false });
        return send(200, { ok: true, desks: await D.board(url.searchParams.get('limit') || 50) }, 'public, s-maxage=15, stale-while-revalidate=30');
      case 'stats':
        if (!hasDb()) return send(200, { ok: true, stats: null, db: false });
        return send(200, { ok: true, stats: await D.stats() }, 'public, s-maxage=15');
      case 'desk':
        needDb();
        return send(200, await D.viewDesk(url.searchParams.get('id'), key));
      case 'find':
        needDb();
        return send(200, { ok: true, desks: await D.findDesk(url.searchParams.get('address')) });
      case 'desk-new': {
        if (req.method !== 'POST') return send(405, { ok: false, error: 'POST only' });
        needDb();
        if (limited(ip, 'new', 4, 600000)) return send(429, { ok: false, error: 'Too many new desks from here. Try again later.' });
        const b = await body(req);
        return send(200, { ok: true, ...(await D.createDesk(b)) });
      }
      case 'desk-open': {
        if (req.method !== 'POST') return send(405, { ok: false, error: 'POST only' });
        needDb();
        if (limited(ip, 'open', 30, 600000)) return send(429, { ok: false, error: 'Too many positions opened from here. Try again later.' });
        const b = await body(req);
        return send(200, { ok: true, position: await D.openPosition({ ...b, key }) });
      }
      case 'desk-close': {
        if (req.method !== 'POST') return send(405, { ok: false, error: 'POST only' });
        needDb();
        const b = await body(req);
        return send(200, { ok: true, closed: await D.closePosition({ ...b, key }) });
      }
      case 'admin-del': {
        // remove a desk (used to clear test desks); needs the ADMIN_KEY set in the project's environment
        const ak = process.env.ADMIN_KEY;
        if (req.method !== 'POST' || !ak || req.headers['x-admin-key'] !== ak) return send(403, { ok: false, error: 'forbidden' });
        needDb();
        const b = await body(req), id = String(b.id || '');
        await q(`delete from milk_positions where desk_id=$1`, [id]);
        await q(`delete from milk_snaps where desk_id=$1`, [id]);
        const r = await q(`delete from milk_desks where id=$1 returning id`, [id]);
        return send(200, { ok: true, deleted: r.length });
      }
      default:
        return send(404, { ok: false, error: 'Unknown route' });
    }
  } catch (e) {
    const known = e.status && e.status < 500 || e.status === 503;
    if (!known) console.error('milk api', op, e);
    return send(e.status || 500, { ok: false, error: known ? e.message : 'Something went wrong reading the chain. Try again.', code: e.code, id: e.id });
  }
}
