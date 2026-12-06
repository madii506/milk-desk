// Vercel Cron, every 5 minutes: credit on-chain fee growth to open positions and apply the desk rules.
import { keeper } from './_desk.js';
import { hasDb } from './_db.js';
export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  const secret = process.env.CRON_SECRET;
  if (secret && (req.headers.authorization || '') !== `Bearer ${secret}`) { res.statusCode = 401; return res.end(JSON.stringify({ ok: false, error: 'unauthorized' })); }
  if (!hasDb()) return res.end(JSON.stringify({ ok: false, error: 'no database' }));
  try { res.end(JSON.stringify(await keeper())); }
  catch (e) { res.statusCode = 500; res.end(JSON.stringify({ ok: false, error: String(e.message || e).slice(0, 200) })); }
}
