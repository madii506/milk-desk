// Live data: Starknet RPC reads of Ekubo's core contract, plus Ekubo's public API for prices, volume and history.
import { POOLS } from './_pools.js';
import { displayPrice } from './_math.js';

export const CORE = '0x00000005dd3d2f4429af886cd1a3b08289dbcea99a294197e9eb43b0e0325b4b';
const CORE_DEC = '158098919692956613592021320609952044916245725306097615271255138786123';
const API = 'https://prod-api.ekubo.org';
const CHAIN = '23448594291968334'; // SN_MAIN
const RPCS = () => [process.env.RPC_URL, 'https://starknet-rpc.publicnode.com', 'https://starknet.api.onfinality.io/public'].filter(Boolean);
const SEL = {
  price: '0x63ecb4395e589622a41a66715a0eac930abc9f0b92c0b1dcda630adfb2bf2d',
  liq: '0xa99e1b0ff9d47a610510a60e7494dd5174b28b600c30eee35d157e8688e9a6',
  fpl: '0x3a3f9c702047a3bba5fc1dcb30a397d571d17723972e1f876be08363a02eb05',
  bal: '0x35a73cd311a05d46deda634c5ee045db92f811b4e74bca4437fcb5302b7af33',
};

// test hooks: the local harness swaps chain reads for a snapshot (the sandbox can't reach Starknet)
export const hooks = {};
const cache = new Map();
export async function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.v;
  if (hit && hit.p) return hit.p;
  const p = fn().then((v) => { cache.set(key, { v, exp: Date.now() + ttl }); return v; })
    .catch((e) => { if (hit && 'v' in hit) { cache.set(key, { v: hit.v, exp: Date.now() + 5000 }); return hit.v; } cache.delete(key); throw e; });
  cache.set(key, { ...(hit || {}), p, exp: 0 });
  return p;
}

export async function fetchJson(url, opts = {}, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal, headers: { accept: 'application/json', ...(opts.headers || {}) } });
    if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

export async function rpc(method, params) {
  let last;
  for (const url of RPCS()) {
    try {
      const j = await fetchJson(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }, 7000);
      if (j.error) throw new Error(j.error.message || 'rpc error');
      return j.result;
    } catch (e) { last = e; }
  }
  throw last || new Error('no rpc');
}
export const call = (contract, selector, calldata) => rpc('starknet_call', { request: { contract_address: contract, entry_point_selector: selector, calldata }, block_id: 'latest' });

const hex = (v) => '0x' + BigInt(v).toString(16);
export const keyOf = (p) => [p.t0.addr, p.t1.addr, hex(p.fee), hex(p.ts), '0x0'];
export const normAddr = (a) => '0x' + BigInt(a).toString(16);

// one pool's on-chain state: price, active liquidity, global fee growth per liquidity
export async function poolState(p) {
  if (hooks.poolState) return hooks.poolState(p);
  const k = keyOf(p);
  const [pr, lq, fp] = await Promise.all([call(CORE, SEL.price, k), call(CORE, SEL.liq, k), call(CORE, SEL.fpl, k)]);
  const sqrt = (BigInt(pr[1]) << 128n) + BigInt(pr[0]);
  const tick = Number(BigInt(pr[2])) * (BigInt(pr[3]) ? -1 : 1);
  return { tick, sqrt: sqrt.toString(), liq: BigInt(lq[0]).toString(), fpl0: BigInt(fp[0]).toString(), fpl1: BigInt(fp[1]).toString(), at: Date.now() };
}
export const poolStateCached = (p) => (hooks.poolState ? poolState(p) : cached('st:' + p.id, 15000, () => poolState(p)));
export const allStates = () => (hooks.poolState ? allStatesRaw() : cached('st:all', 15000, allStatesRaw));
const allStatesRaw = async () => {
  const out = {};
  await Promise.all(POOLS.map(async (p) => { try { out[p.id] = await poolState(p); } catch (e) { out[p.id] = null; } }));
  return out;
};

export const prices = () => (hooks.prices ? hooks.prices() : cached('px', 30000, async () => {
  const j = await fetchJson(`${API}/tokens/prices?chainId=${CHAIN}`);
  const out = {};
  for (const [a, v] of Object.entries(j)) out[normAddr(a)] = Number(v);
  return out;
}));
export const usdOf = (px, t) => px[normAddr(t.addr)] ?? null;

// 24h volume, fees and TVL for one pool, from Ekubo's indexer
export const stats = (p) => (hooks.stats ? hooks.stats(p) : cached('stat:' + p.id, 60000, async () => {
  const j = await fetchJson(`${API}/pair/${CHAIN}/${p.t0.addr}/${p.t1.addr}/pools?minTvlUsd=0`);
  return (j.topPools || []).find((x) => x.pool_id === p.pid) || null;
}));

// hourly closes for the last 48h, as raw prices
export const history = (p) => (hooks.history ? hooks.history(p) : cached('hist:' + p.id, 600000, async () => {
  const j = await fetchJson(`${API}/pools/${CHAIN}/${CORE_DEC}/${p.pid}/price/history?interval=3600`);
  return (j.data || []).slice(-48).map((c) => [Date.parse(c.start), Number(c.close)]);
}));

// liquidity at ticks around the price, binned and normalised to the tallest bin
export const liquidityHist = (p, tick, bins = 72, span = 1.3) => hooks.liquidityHist ? hooks.liquidityHist(p, tick) : cached(`lh:${p.id}:${Math.round(tick / 2000)}`, 300000, async () => {
  const j = await fetchJson(`${API}/pools/${CHAIN}/${CORE_DEC}/${p.pid}/liquidity`);
  const d = (j.data || []).map((x) => [x.tick, BigInt(x.net_liquidity_delta_diff)]).sort((a, b) => a[0] - b[0]);
  const W = Math.round(Math.log(span) / Math.log(1.000001));
  const lo = tick - W, hi = tick + W, step = (hi - lo) / bins;
  const arr = [];
  let i = 0, L = 0n;
  for (let b = 0; b < bins; b++) {
    const t = lo + step * (b + 0.5);
    while (i < d.length && d[i][0] <= t) { L += d[i][1]; i++; }
    arr.push(L < 0n ? 0n : L);
  }
  const mx = arr.reduce((a, b) => (a > b ? a : b), 1n);
  return { lo, hi, n: bins, l: arr.map((v) => Number((v * 10000n) / mx) / 10000) };
});

export function shapePool(p, st, s, px, closes) {
  const u0 = usdOf(px, p.t0), u1 = usdOf(px, p.t1);
  const usd = (raw, t, u) => (u == null ? 0 : (Number(raw) / 10 ** t.dec) * u);
  const tvl = s ? usd(s.tvl0_total, p.t0, u0) + usd(s.tvl1_total, p.t1, u1) : null;
  const vol = s ? usd(s.volume0_24h, p.t0, u0) + usd(s.volume1_24h, p.t1, u1) : null;
  const fees = s ? usd(s.fees0_24h, p.t0, u0) + usd(s.fees1_24h, p.t1, u1) : null;
  const scale = 10 ** (p.t0.dec - p.t1.dec);
  const disp = (raw) => (p.baseIs1 ? 1 / (raw * scale) : raw * scale);
  const spark = (closes || []).map(([, c]) => disp(c)).filter((x) => isFinite(x) && x > 0);
  const price = st ? displayPrice(p, st.tick) : spark.length ? spark[spark.length - 1] : null;
  const b = p.baseIs1 ? p.t1 : p.t0, q = p.baseIs1 ? p.t0 : p.t1;
  return {
    id: p.id, pair: `${b.sym} / ${q.sym}`, base: b.sym, quote: q.sym, feePct: p.feePct, tickSpacing: p.ts, tag: p.tag || '',
    t0: { sym: p.t0.sym, addr: p.t0.addr, dec: p.t0.dec, usd: u0, logo: p.t0.logo },
    t1: { sym: p.t1.sym, addr: p.t1.addr, dec: p.t1.dec, usd: u1, logo: p.t1.logo },
    baseIs1: p.baseIs1, baseLogo: b.logo, quoteLogo: q.logo,
    tick: st ? st.tick : null, liq: st ? Number(st.liq) : null, price,
    priceUsd: p.baseIs1 ? u1 : u0,
    tvl, vol, fees, apr: tvl ? (fees * 365) / tvl : null,
    spark, chg: spark.length > 1 ? spark[spark.length - 1] / spark[0] - 1 : null,
  };
}

export async function poolsPayload() {
  const [states, px] = await Promise.all([allStates(), prices().catch(() => ({}))]);
  const rows = await Promise.all(POOLS.map(async (p) => {
    const [s, h] = await Promise.all([stats(p).catch(() => null), history(p).catch(() => [])]);
    return shapePool(p, states[p.id], s, px, h);
  }));
  const tot = rows.reduce((a, r) => ({ tvl: a.tvl + (r.tvl || 0), vol: a.vol + (r.vol || 0), fees: a.fees + (r.fees || 0) }), { tvl: 0, vol: 0, fees: 0 });
  return { ok: true, at: Date.now(), pools: rows, totals: tot };
}

// ERC-20 balance (Cairo u256 low/high)
export async function balanceOf(token, owner) {
  const r = await call(token, SEL.bal, [owner]);
  return (BigInt(r[1] || 0) << 128n) + BigInt(r[0]);
}
