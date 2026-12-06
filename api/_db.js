// Postgres (Neon over HTTP). The local test harness swaps in an in-memory Postgres through setQuery().
import { neon } from '@neondatabase/serverless';

let run = null;
export function setQuery(fn) { run = fn; ready = null; }
function url() {
  const env = process.env;
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.POSTGRES_URL) return env.POSTGRES_URL;
  const k = Object.keys(env).find((n) => /DATABASE_URL$/.test(n) && env[n]) || Object.keys(env).find((n) => /POSTGRES_URL$/.test(n) && env[n]);
  return k ? env[k] : null;
}
export const hasDb = () => !!(run || url());
export async function q(text, params = []) {
  if (!run) {
    const u = url();
    if (!u) throw Object.assign(new Error('Database is not connected yet'), { code: 'NODB' });
    const sql = neon(u);
    run = (t, p) => sql.query(t, p);
  }
  await ensure();
  return run(text, params);
}
export async function q1(text, params) { const r = await q(text, params); return r[0] || null; }

const SCHEMA = [
  `create table if not exists milk_desks (
    id text primary key, key_hash text not null, address text not null, size numeric not null,
    status text not null default 'trial', cash numeric not null, equity numeric not null,
    fees_realized numeric not null default 0, fees_total numeric not null default 0, fees_at_pass numeric not null default 0,
    paid numeric not null default 0, day_key text not null, day_open numeric not null, low_equity numeric not null,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    passed_at timestamptz, breached_at timestamptz, breach_reason text, last_snap_at timestamptz)`,
  `create index if not exists milk_desks_addr on milk_desks(address)`,
  `create index if not exists milk_desks_fees on milk_desks(fees_total desc)`,
  `create table if not exists milk_positions (
    id bigserial primary key, desk_id text not null, pool text not null, lower bigint not null, upper bigint not null,
    liq numeric not null, usd_in numeric not null, opened_at timestamptz not null default now(), closed_at timestamptz,
    last_tick bigint not null, last_fpl0 numeric not null, last_fpl1 numeric not null,
    fees0 numeric not null default 0, fees1 numeric not null default 0,
    value_usd numeric, fees_usd numeric not null default 0, close_usd numeric, entry_price double precision)`,
  `create index if not exists milk_pos_desk on milk_positions(desk_id)`,
  `create index if not exists milk_pos_open on milk_positions(pool) where closed_at is null`,
  `create table if not exists milk_snaps (desk_id text not null, at timestamptz not null default now(), equity numeric not null, fees numeric not null)`,
  `create index if not exists milk_snaps_desk on milk_snaps(desk_id, at)`,
  `create table if not exists milk_payouts (id bigserial primary key, desk_id text not null, address text not null, usd numeric not null, token text not null, amount numeric not null, tx text, status text not null default 'sent', created_at timestamptz not null default now())`,
  `create table if not exists milk_meta (k text primary key, v text not null, at timestamptz not null default now())`,
];
let ready = null;
async function ensure() {
  if (!ready) ready = (async () => { for (const s of SCHEMA) await run(s, []); })().catch((e) => { ready = null; throw e; });
  return ready;
}
