// Brand art for our next launch, made through Vercel's AI Gateway with this deployment's OIDC token.
// Fixed prompts only (nothing arbitrary can be generated here). Each shot is made once, then kept in Postgres.
import { q } from './_db.js';

const NO_TEXT = ' No text, no letters, no numbers, no logos, no watermark.';
const PRINTER = 'a cute, chunky little office money printer that is a character: two big round glossy black eyes with white highlights and a small content smile on its front panel, a glossy white body with fresh mint-green panels and soft rounded corners, a mint-green paper tray on top';
const SHOTS = {
  'minted-pfp-g': { model: 'openai/gpt-image-2', size: '1024x1024', prompt: `A stylized 3D mascot portrait of ${PRINTER}. It is printing crisp mint-green banknotes out of the slot on its front; a few notes curl out and float in the air beside it. Centered, three-quarter view, the printer fills most of the square frame like a profile picture. Bright soft daylight studio lighting, gentle contact shadow, a clean solid pale mint-green background. Stylized realistic 3D render like a premium animated film, crisp detailed materials. The banknotes carry only abstract guilloche patterns.` + NO_TEXT },
  'minted-pfp-f': { model: 'bfl/flux-2-pro', size: '1024x1024', prompt: `A stylized 3D mascot portrait of ${PRINTER}. It is printing crisp mint-green banknotes out of the slot on its front; a few notes curl out and float in the air beside it. Centered, three-quarter view, the printer fills most of the square frame like a profile picture. Bright soft daylight studio lighting, gentle contact shadow, a clean solid pale mint-green background. Stylized realistic 3D render like a premium animated film, crisp detailed materials. The banknotes carry only abstract guilloche patterns.` + NO_TEXT },
  'minted-banner-g': { model: 'openai/gpt-image-2', size: '1536x1024', prompt: `A wide cinematic shot of seven cute chunky 3D money printer characters lined up side by side on a long white desk. Each one has two big round glossy black eyes and a small smile on its front panel, and each has a different finish: mint green, gold, matte black, pink, chrome, white and sky blue; the gold one wears tiny black sunglasses. All of them are printing crisp mint-green banknotes that fly up and swirl in the air above the row. A clean bright pale mint-green studio background, soft warm golden-hour light from the side, gentle shadows. The row of printers sits in the middle third of the frame with plain background above and below. Stylized realistic 3D render like a premium animated film, crisp materials. The banknotes carry only abstract patterns.` + NO_TEXT },
};

let made = false;
async function table() {
  if (made) return;
  await q('create table if not exists art_shots (k text primary key, img bytea not null, model text, at timestamptz not null default now())');
  made = true;
}
function sendImg(res, buf) {
  res.statusCode = 200;
  res.setHeader('content-type', buf[0] === 0x89 ? 'image/png' : 'image/jpeg');
  res.setHeader('cache-control', 'public, max-age=86400');
  res.end(buf);
}
function sendErr(res, code, o) { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); }

export default async function handler(req, res) {
  const k = new URL(req.url, 'http://x').searchParams.get('shot');
  const s = SHOTS[k];
  if (!s) return sendErr(res, 404, { ok: false, error: 'no such shot', shots: Object.keys(SHOTS) });
  try {
    await table();
    const row = (await q('select img from art_shots where k=$1', [k]))[0];
    if (row) return sendImg(res, Buffer.from(row.img));
    const token = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY;
    if (!token) return sendErr(res, 500, { ok: false, error: 'no gateway token' });
    const body = { model: s.model, prompt: s.prompt, n: 1, size: s.size };
    if (s.model.startsWith('bfl/')) Object.assign(body, { response_format: 'b64_json', providerOptions: { blackForestLabs: { outputFormat: 'png', safetyTolerance: 2 } } });
    else body.quality = 'high';
    const r = await fetch('https://ai-gateway.vercel.sh/v1/images/generations', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(body), signal: AbortSignal.timeout(56000),
    });
    const j = await r.json().catch(() => null), d = j && j.data && j.data[0];
    let buf = null;
    if (d && d.b64_json) buf = Buffer.from(d.b64_json, 'base64');
    else if (d && d.url) buf = Buffer.from(await (await fetch(d.url)).arrayBuffer());
    if (!buf) return sendErr(res, 502, { ok: false, status: r.status, error: String((j && j.error && (j.error.message || j.error.type || j.error)) || 'no image').slice(0, 300) });
    await q('insert into art_shots (k, img, model) values ($1, $2, $3) on conflict (k) do nothing', [k, buf, s.model]);
    return sendImg(res, buf);
  } catch (e) {
    return sendErr(res, 500, { ok: false, error: String(e && e.message).slice(0, 300) });
  }
}
