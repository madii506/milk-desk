// Concentrated-liquidity math for Ekubo pools (tick base 1.000001, sqrt prices as plain floats of raw prices).
export const LN = Math.log(1.000001);
export const FELT_P = (1n << 251n) + 17n * (1n << 192n) + 1n;
export const X128 = 1n << 128n;

export const tickToRaw = (tick) => Math.exp(tick * LN);                // raw token1 per raw token0
export const sqrtAt = (tick) => Math.exp(tick * LN / 2);

// price shown to people: one base token priced in the quote token
export function displayPrice(pool, tick) {
  const h = tickToRaw(tick) * 10 ** (pool.t0.dec - pool.t1.dec);   // token0 in token1
  return pool.baseIs1 ? 1 / h : h;
}
export function tickForPrice(pool, price) {
  const h = pool.baseIs1 ? 1 / price : price;
  return Math.log(h / 10 ** (pool.t0.dec - pool.t1.dec)) / LN;
}
export const base = (pool) => (pool.baseIs1 ? pool.t1 : pool.t0);
export const quote = (pool) => (pool.baseIs1 ? pool.t0 : pool.t1);

// raw token amounts held by liquidity L between [lower, upper) at the current tick
export function amounts(L, tick, lower, upper) {
  const s = sqrtAt(tick), sa = sqrtAt(lower), sb = sqrtAt(upper);
  if (tick < lower) return [L * (1 / sa - 1 / sb), 0];
  if (tick >= upper) return [0, L * (sb - sa)];
  return [L * (1 / s - 1 / sb), L * (s - sa)];
}
export function usdOf(pool, a0, a1, u0, u1) {
  return (a0 / 10 ** pool.t0.dec) * u0 + (a1 / 10 ** pool.t1.dec) * u1;
}
export function valueUsd(pool, L, tick, lower, upper, u0, u1) {
  const [a0, a1] = amounts(L, tick, lower, upper);
  return usdOf(pool, a0, a1, u0, u1);
}
// liquidity that a USD budget buys in this range at this price
export function liquidityFor(pool, usd, tick, lower, upper, u0, u1) {
  const per = valueUsd(pool, 1, tick, lower, upper, u0, u1);
  return per > 0 ? usd / per : 0;
}
// snap a range to the pool's tick spacing, at least one spacing wide
export function snapRange(pool, lower, upper) {
  const ts = pool.ts;
  let lo = Math.floor(Math.min(lower, upper) / ts) * ts;
  let hi = Math.ceil(Math.max(lower, upper) / ts) * ts;
  if (hi - lo < ts) hi = lo + ts;
  return [lo, hi];
}
export const feltSub = (a, b) => (((BigInt(a) - BigInt(b)) % FELT_P) + FELT_P) % FELT_P;

// fees credited to a position between two samples of the pool's global fee growth.
// inside at both ends: full growth; at one end: half; at neither: none.
// The credit is diluted by the pool's active liquidity, exactly as a real position would be.
export function accrue({ L, lower, upper }, prev, now) {
  const inPrev = prev.tick >= lower && prev.tick < upper;
  const inNow = now.tick >= lower && now.tick < upper;
  const share = (inPrev ? 1 : 0) + (inNow ? 1 : 0);              // 0, 1 or 2 halves
  if (!share) return [0n, 0n, 0];
  const Lb = BigInt(L);
  const poolL = BigInt(now.liq || 0);
  const d0 = feltSub(now.fpl0, prev.fpl0), d1 = feltSub(now.fpl1, prev.fpl1);
  // guard: a fee-growth jump that cannot be real (a reorg or a bad read) is ignored
  const sane = (d) => d < (1n << 200n);
  if (!sane(d0) || !sane(d1)) return [0n, 0n, share];
  // dilution: (poolL) / (poolL + L) when we count ourselves into the active liquidity
  const num = poolL > 0n ? poolL : 1n, den = poolL > 0n ? poolL + Lb : 1n;
  const f0 = (Lb * d0 * BigInt(share) * num) / (2n * den * X128);
  const f1 = (Lb * d1 * BigInt(share) * num) / (2n * den * X128);
  return [f0, f1, share];
}
