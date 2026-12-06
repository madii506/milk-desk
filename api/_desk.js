// The desk engine: desks, positions mirrored on Ekubo pools, fee accrual from on-chain fee growth, the rules.
import crypto from 'node:crypto';
import { q, q1 } from './_db.js';
import { POOL } from './_pools.js';
import { poolState, poolStateCached, prices, usdOf } from './_chain.js';
import * as K from './_math.js';

export const RULES = { sizes: [5000, 10000, 25000], target: 0.04, floor: 0.06, daily: 0.03, split: 0.8, minPayout: 25, minAlloc: 100, maxPositions: 6 };

const today = () => new Date().toISOString().slice(0, 10);
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
const newId = () => [...crypto.randomBytes(10)].map((x) => ABC[x % ABC.length]).join('');
export const err = (message, extra = {}) => Object.assign(new Error(message), { status: 400, ...extra });
const N = (v) => (v == null ? null : Number(v));

export function normAddr(a) {
  if (typeof a !== 'string') return null;
  const s = a.trim();
  if (!/^0x[0-9a-fA-F]{1,64}$/.test(s)) return null;
  const v = BigInt(s);
  if (v === 0n || v >= 1n << 251n) return null;
  return '0x' + v.toString(16).padStart(64, '0');
}

export async function createDesk({ address, size }) {
  const addr = normAddr(address);
  if (!addr) throw err('Enter a Starknet wallet address (0x…).');
  size = Number(size);
  if (!RULES.sizes.includes(size)) throw err('Pick a desk size: $5K, $10K or $25K.');
  const act = await q1(`select id from milk_desks where address=$1 and status in ('trial','funded') limit 1`, [addr]);
  if (act) throw err('This wallet already has an open desk.', { code: 'EXISTS', id: act.id });
  const id = newId(), key = crypto.randomBytes(24).toString('base64url');
  await q(`insert into milk_desks (id,key_hash,address,size,cash,equity,day_key,day_open,low_equity) values ($1,$2,$3,$4,$4,$4,$5,$4,$4)`, [id, sha(key), addr, size, today()]);
  return { id, key, address: addr, size };
}

async function auth(id, key) {
  const d = await q1(`select * from milk_desks where id=$1`, [String(id || '')]);
  if (!d) throw err('No desk with that id.', { status: 404 });
  if (!key || sha(key) !== d.key_hash) throw err('This desk key does not match.', { status: 403 });
  return d;
}

// live value of one open position: tokens at the current price + fees accrued so far (stored + pending)
function live(pos, pool, st, px) {
  const u0 = usdOf(px, pool.t0) ?? 0, u1 = usdOf(px, pool.t1) ?? 0;
  const lower = N(pos.lower), upper = N(pos.upper);
  const value = K.valueUsd(pool, N(pos.liq), st.tick, lower, upper, u0, u1);
  const [d0, d1] = K.accrue({ L: String(pos.liq).split('.')[0], lower, upper }, { tick: N(pos.last_tick), fpl0: String(pos.last_fpl0).split('.')[0], fpl1: String(pos.last_fpl1).split('.')[0] }, st);
  const f0 = BigInt(String(pos.fees0).split('.')[0]) + d0, f1 = BigInt(String(pos.fees1).split('.')[0]) + d1;
  const fees = (Number(f0) / 10 ** pool.t0.dec) * u0 + (Number(f1) / 10 ** pool.t1.dec) * u1;
  return { value, fees, f0, f1, inRange: st.tick >= lower && st.tick < upper };
}

function shapePos(p, pool, v, st) {
  const lo = K.displayPrice(pool, N(p.lower)), hi = K.displayPrice(pool, N(p.upper));
  const b = K.base(pool), qt = K.quote(pool);
  return {
    id: N(p.id), pool: p.pool, pair: `${b.sym} / ${qt.sym}`, baseLogo: b.logo, quoteLogo: qt.logo, base: b.sym, quote: qt.sym,
    lo: Math.min(lo, hi), hi: Math.max(lo, hi), usdIn: N(p.usd_in), openedAt: p.opened_at, closedAt: p.closed_at || null,
    value: v ? v.value : N(p.value_usd), fees: v ? v.fees : N(p.fees_usd), closeUsd: N(p.close_usd),
    inRange: v ? v.inRange : null, price: st ? K.displayPrice(pool, st.tick) : null, entry: N(p.entry_price),
  };
}

function shapeDesk(d, equity, fees) {
  const size = N(d.size);
  const funded = d.status === 'funded';
  const payable = funded ? Math.max(0, RULES.split * (fees - N(d.fees_at_pass)) - N(d.paid)) : 0;
  return {
    id: d.id, address: d.address, size, status: d.status, cash: N(d.cash), equity, fees, ret: equity / size - 1,
    target: size * RULES.target, floor: size * (1 - RULES.floor),
    dayOpen: d.day_key === today() ? N(d.day_open) : equity, dailyFloor: (d.day_key === today() ? N(d.day_open) : equity) * (1 - RULES.daily),
    progress: Math.min(1, fees / (size * RULES.target)), payable, paid: N(d.paid),
    createdAt: d.created_at, passedAt: d.passed_at, breachedAt: d.breached_at, reason: d.breach_reason,
  };
}

export async function viewDesk(id, key) {
  const d = await q1(`select * from milk_desks where id=$1`, [String(id || '')]);
  if (!d) throw err('No desk with that id.', { status: 404 });
  const owner = !!key && sha(key) === d.key_hash;
  const rows = await q(`select * from milk_positions where desk_id=$1 order by (closed_at is not null), opened_at desc limit 60`, [d.id]);
  const open = rows.filter((p) => !p.closed_at);
  const ids = [...new Set(open.map((p) => p.pool))];
  const [px, sts] = await Promise.all([prices().catch(() => ({})), Promise.all(ids.map((pid) => poolStateCached(POOL[pid]).catch(() => null)))]);
  const S = Object.fromEntries(ids.map((pid, i) => [pid, sts[i]]));
  let eqOpen = 0, feesOpen = 0;
  const positions = rows.map((p) => {
    const pool = POOL[p.pool];
    if (!p.closed_at) {
      const st = S[p.pool];
      if (st) { const v = live(p, pool, st, px); eqOpen += v.value + v.fees; feesOpen += v.fees; return shapePos(p, pool, v, st); }
      eqOpen += N(p.value_usd ?? p.usd_in) + N(p.fees_usd); feesOpen += N(p.fees_usd);
    }
    return shapePos(p, pool, null, null);
  });
  const active = d.status === 'trial' || d.status === 'funded';
  const equity = active ? N(d.cash) + eqOpen : N(d.equity);
  const fees = active ? N(d.fees_realized) + feesOpen : N(d.fees_total);
  const snaps = await q(`select extract(epoch from at)*1000 as t, equity, fees from milk_snaps where desk_id=$1 order by at asc limit 3000`, [d.id]);
  return { ok: true, owner, desk: shapeDesk(d, equity, fees), positions, snaps: snaps.map((s) => [Math.round(N(s.t)), N(s.equity), N(s.fees)]), rules: RULES };
}

export async function findDesk(address) {
  const addr = normAddr(address);
  if (!addr) throw err('Enter a Starknet wallet address (0x…).');
  const rows = await q(`select id,status,size,created_at from milk_desks where address=$1 order by created_at desc limit 10`, [addr]);
  return rows.map((r) => ({ id: r.id, status: r.status, size: N(r.size), createdAt: r.created_at }));
}

export async function openPosition({ id, key, pool: pid, lo, hi, usd }) {
  const d = await auth(id, key);
  if (!['trial', 'funded'].includes(d.status)) throw err('This desk is closed.');
  const pool = POOL[pid];
  if (!pool) throw err('Pick one of the desk pools.');
  usd = Number(usd);
  if (!(usd >= RULES.minAlloc)) throw err(`Put at least $${RULES.minAlloc} into a position.`);
  if (usd > N(d.cash) + 1e-6) throw err('Not enough free capital on this desk.');
  const n = await q1(`select count(*)::int as n from milk_positions where desk_id=$1 and closed_at is null`, [d.id]);
  if (N(n.n) >= RULES.maxPositions) throw err(`A desk holds up to ${RULES.maxPositions} positions at once.`);
  lo = Number(lo); hi = Number(hi);
  if (!(lo > 0 && hi > 0) || lo === hi) throw err('Set a price range.');
  const [st, px] = await Promise.all([poolState(pool), prices()]);
  const u0 = usdOf(px, pool.t0), u1 = usdOf(px, pool.t1);
  if (!u0 || !u1) throw err('No USD price for this pool right now. Try again in a minute.');
  const [lower, upper] = K.snapRange(pool, K.tickForPrice(pool, Math.min(lo, hi)), K.tickForPrice(pool, Math.max(lo, hi)));
  if (upper - lower < 2 * pool.ts) throw err('That range is too narrow for this pool. Make it a little wider.');
  if (Math.abs(lower - st.tick) > 600000 && Math.abs(upper - st.tick) > 600000) throw err('That range is too far from the current price.');
  const L = K.liquidityFor(pool, usd, st.tick, lower, upper, u0, u1);
  if (!(L > 1)) throw err('That range cannot hold liquidity at this price.');
  const Lb = BigInt(Math.floor(L));
  const cost = K.valueUsd(pool, Number(Lb), st.tick, lower, upper, u0, u1);
  const upd = await q1(`update milk_desks set cash = cash - $2, updated_at = now() where id=$1 and cash >= $2 and status in ('trial','funded') returning cash`, [d.id, cost]);
  if (!upd) throw err('Not enough free capital on this desk.');
  const row = await q1(`insert into milk_positions (desk_id,pool,lower,upper,liq,usd_in,last_tick,last_fpl0,last_fpl1,value_usd,entry_price)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$6,$10) returning *`, [d.id, pool.id, lower, upper, Lb.toString(), cost, st.tick, st.fpl0, st.fpl1, K.displayPrice(pool, st.tick)]);
  return shapePos(row, pool, { value: cost, fees: 0, inRange: st.tick >= lower && st.tick < upper }, st);
}

async function closeRow(p, st, px, reason) {
  const pool = POOL[p.pool];
  const v = live(p, pool, st, px);
  const credit = v.value + v.fees;
  const done = await q1(`update milk_positions set closed_at=now(), fees0=$2, fees1=$3, last_tick=$4, last_fpl0=$5, last_fpl1=$6, value_usd=$7, fees_usd=$8, close_usd=$9
    where id=$1 and closed_at is null returning id`, [p.id, v.f0.toString(), v.f1.toString(), st.tick, st.fpl0, st.fpl1, v.value, v.fees, credit]);
  if (!done) return null;
  await q(`update milk_desks set cash = cash + $2, fees_realized = fees_realized + $3, updated_at=now() where id=$1`, [p.desk_id, credit, v.fees]);
  return { credit, fees: v.fees, reason };
}

export async function closePosition({ id, key, pos }) {
  const d = await auth(id, key);
  const p = await q1(`select * from milk_positions where id=$1 and desk_id=$2`, [Number(pos), d.id]);
  if (!p) throw err('No such position on this desk.', { status: 404 });
  if (p.closed_at) throw err('That position is already closed.');
  const [st, px] = await Promise.all([poolState(POOL[p.pool]), prices()]);
  const r = await closeRow(p, st, px, 'by you');
  if (!r) throw err('That position is already closed.');
  await settle(d.id, { [p.pool]: st }, px);
  return r;
}

// apply the rules to one desk: equity, fees, day open, breach, pass, snapshot
export async function settle(deskId, states, px, now = new Date()) {
  const d = await q1(`select * from milk_desks where id=$1`, [deskId]);
  if (!d || !['trial', 'funded'].includes(d.status)) return null;
  const open = await q(`select * from milk_positions where desk_id=$1 and closed_at is null`, [d.id]);
  let eqOpen = 0, feesOpen = 0;
  for (const p of open) {
    const st = states[p.pool];
    if (st) { const v = live(p, POOL[p.pool], st, px); eqOpen += v.value + v.fees; feesOpen += v.fees; }
    else { eqOpen += N(p.value_usd ?? p.usd_in) + N(p.fees_usd); feesOpen += N(p.fees_usd); }
  }
  const size = N(d.size);
  const equity = N(d.cash) + eqOpen, fees = N(d.fees_realized) + feesOpen;
  const day = now.toISOString().slice(0, 10);
  let dayOpen = N(d.day_open), dayKey = d.day_key;
  if (dayKey !== day) { dayOpen = equity; dayKey = day; }
  let status = d.status, reason = null, passed = false;
  if (equity < size * (1 - RULES.floor)) reason = 'total floor';
  else if (equity < dayOpen * (1 - RULES.daily)) reason = 'daily floor';
  if (reason) {
    for (const p of open) { const st = states[p.pool]; if (st) await closeRow(p, st, px, reason); }
    status = 'breached';
  } else if (status === 'trial' && fees >= size * RULES.target) { status = 'funded'; passed = true; }
  const snap = !d.last_snap_at || now - new Date(d.last_snap_at) >= 14 * 60000;
  await q(`update milk_desks set status=$2, equity=$3, fees_total=$4, day_key=$5, day_open=$6, low_equity=least(low_equity,$3), updated_at=now(),
      passed_at = case when $7 then now() else passed_at end, fees_at_pass = case when $7 then $4 else fees_at_pass end,
      breached_at = case when $8::text is not null then now() else breached_at end, breach_reason = coalesce($8::text, breach_reason),
      last_snap_at = case when $9 then now() else last_snap_at end
    where id=$1`, [d.id, status, equity, fees, dayKey, dayOpen, passed, reason, snap]);
  if (snap) await q(`insert into milk_snaps (desk_id, equity, fees) values ($1,$2,$3)`, [d.id, equity, fees]);
  return { id: d.id, equity, fees, status, reason, passed };
}

// every few minutes: read each pool once, credit fee growth to every open position, then settle every desk
export async function keeper({ force = false } = {}) {
  const last = await q1(`select at from milk_meta where k='keeper'`);
  if (!force && last && Date.now() - new Date(last.at).getTime() < 50000) return { ok: true, skipped: 'ran less than a minute ago' };
  await q(`insert into milk_meta (k,v,at) values ('keeper','run',now()) on conflict (k) do update set v='run', at=now()`);
  const open = await q(`select * from milk_positions where closed_at is null`);
  const ids = [...new Set(open.map((p) => p.pool))];
  const px = await prices();
  const states = {};
  await Promise.all(ids.map(async (pid) => { try { states[pid] = await poolState(POOL[pid]); } catch (e) { states[pid] = null; } }));
  let accrued = 0;
  for (const p of open) {
    const st = states[p.pool]; if (!st) continue;
    if (String(st.fpl0) === String(p.last_fpl0).split('.')[0] && String(st.fpl1) === String(p.last_fpl1).split('.')[0] && N(p.last_tick) === st.tick) continue;
    const v = live(p, POOL[p.pool], st, px);
    const r = await q(`update milk_positions set fees0=$2, fees1=$3, last_tick=$4, last_fpl0=$5, last_fpl1=$6, value_usd=$7, fees_usd=$8
      where id=$1 and closed_at is null and last_fpl0=$9 and last_fpl1=$10 returning id`,
      [p.id, v.f0.toString(), v.f1.toString(), st.tick, st.fpl0, st.fpl1, v.value, v.fees, String(p.last_fpl0).split('.')[0], String(p.last_fpl1).split('.')[0]]);
    if (r.length) accrued++;
  }
  const desks = await q(`select id from milk_desks where status in ('trial','funded')`);
  const out = [];
  for (const d of desks) { const r = await settle(d.id, states, px); if (r && (r.reason || r.passed)) out.push(r); }
  await q(`update milk_meta set v=$1 where k='keeper'`, [JSON.stringify({ positions: open.length, accrued, desks: desks.length, events: out.length, at: Date.now() })]);
  return { ok: true, positions: open.length, accrued, desks: desks.length, events: out };
}

export async function board(limit = 50) {
  const rows = await q(`select id,address,size,status,equity,fees_total,created_at,passed_at from milk_desks order by fees_total desc, created_at asc limit $1`, [Math.min(200, Math.max(1, Number(limit) || 50))]);
  return rows.map((r) => ({ id: r.id, address: r.address, size: N(r.size), status: r.status, equity: N(r.equity), fees: N(r.fees_total), ret: N(r.equity) / N(r.size) - 1, createdAt: r.created_at, passedAt: r.passed_at }));
}

export async function stats() {
  const a = await q1(`select count(*)::int as desks, count(*) filter (where status='funded')::int as funded, count(*) filter (where status='breached')::int as breached,
    coalesce(sum(fees_total),0) as fees, coalesce(sum(size) filter (where status in ('trial','funded')),0) as capital from milk_desks`);
  const b = await q1(`select count(*)::int as open from milk_positions where closed_at is null`);
  const k = await q1(`select v, at from milk_meta where k='keeper'`);
  return { desks: N(a.desks), funded: N(a.funded), breached: N(a.breached), fees: N(a.fees), capital: N(a.capital), open: N(b.open), keeper: k ? { at: k.at, ...(k.v.startsWith('{') ? JSON.parse(k.v) : {}) } : null };
}

export async function payouts(limit = 20) {
  const rows = await q(`select desk_id,address,usd,token,amount,tx,status,created_at from milk_payouts order by created_at desc limit $1`, [limit]);
  return rows.map((r) => ({ desk: r.desk_id, address: r.address, usd: N(r.usd), token: r.token, amount: N(r.amount), tx: r.tx, status: r.status, at: r.created_at }));
}
