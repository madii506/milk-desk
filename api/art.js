// Brand art for our next launch, made through Vercel's AI Gateway with this deployment's OIDC token.
// Fixed prompts only (nothing arbitrary can be generated here). Each shot is made once, then kept in Postgres.
import { q } from './_db.js';

const NO_TEXT = ' No text, no letters, no numbers, no logos, no watermark.';
const PRINTER = 'a cute, chunky little office money printer that is a character: two big round glossy black eyes with white highlights and a small content smile on its front panel, a glossy white body with fresh mint-green panels and soft rounded corners, a mint-green paper tray on top';
const SHOTS = {
  'minted-pfp-g': { model: 'openai/gpt-image-2', size: '1024x1024', prompt: `A stylized 3D mascot portrait of ${PRINTER}. It is printing crisp mint-green banknotes out of the slot on its front; a few notes curl out and float in the air beside it. Centered, three-quarter view, the printer fills most of the square frame like a profile picture. Bright soft daylight studio lighting, gentle contact shadow, a clean solid pale mint-green background. Stylized realistic 3D render like a premium animated film, crisp detailed materials. The banknotes carry only abstract guilloche patterns.` + NO_TEXT },
  'minted-pfp-f': { model: 'bfl/flux-2-pro', size: '1024x1024', prompt: `A stylized 3D mascot portrait of ${PRINTER}. It is printing crisp mint-green banknotes out of the slot on its front; a few notes curl out and float in the air beside it. Centered, three-quarter view, the printer fills most of the square frame like a profile picture. Bright soft daylight studio lighting, gentle contact shadow, a clean solid pale mint-green background. Stylized realistic 3D render like a premium animated film, crisp detailed materials. The banknotes carry only abstract guilloche patterns.` + NO_TEXT },
  'minted-banner-g': { model: 'openai/gpt-image-2', size: '1536x1024', prompt: `A wide cinematic shot of seven cute chunky 3D money printer characters lined up side by side on a long white desk. Each one has two big round glossy black eyes and a small smile on its front panel, and each has a different finish: mint green, gold, matte black, pink, chrome, white and sky blue; the gold one wears tiny black sunglasses. All of them are printing crisp mint-green banknotes that fly up and swirl in the air above the row. A clean bright pale mint-green studio background, soft warm golden-hour light from the side, gentle shadows. The row of printers sits in the middle third of the frame with plain background above and below. Stylized realistic 3D render like a premium animated film, crisp materials. The banknotes carry only abstract patterns.` + NO_TEXT },
  // banners made as edits of the portrait, so every printer has the same body and face
  'minted-lineup-f': { model: 'bfl/flux-2-pro', ref: 'minted-pfp-f', size: '1536x512', prompt: 'A wide banner image: seven copies of this exact same cute money printer character standing side by side in one straight row on a long white desk, each in a different finish: mint green and white, gold, matte black, soft pink, polished chrome, pure white, sky blue. Same body shape and same big glossy eyes and smile on every one. All seven are printing mint-green banknotes that fly up and swirl in the air above the row. A clean bright pale mint-green studio background, soft warm golden-hour light from the left, gentle shadows on the desk. Stylized realistic 3D render like a premium animated film, crisp materials, the banknotes carry only abstract patterns.' + NO_TEXT },
  'minted-grid2-f': { model: 'bfl/flux-2-pro', ref: 'minted-pfp-f', size: '1536x512', prompt: 'A wide collage banner: a neat grid of 10 square tiles, 5 across and 2 down, with thin white gaps. Every tile shows this exact same cute money printer character, same body, same big glossy black eyes and small smile, each one a different collectible variant: glossy mint with gold sunglasses, solid gold with a tiny gold crown, matte black with a gold chain, soft pink with a pink bow, polished chrome with round glasses, sky blue with big headphones, purple with a plain purple beanie, orange with a plain orange cap, pearl white with a monocle, emerald green with a tiny top hat. Each prints mint-green banknotes that float out of its slot. Each tile has its own solid pastel background. Hats and caps are plain, with no badges or emblems. Stylized realistic 3D render like a premium animated film, crisp, consistent soft lighting, the banknotes carry only abstract patterns.' + NO_TEXT },
  'minted-grid-f': { model: 'bfl/flux-2-pro', ref: 'minted-pfp-f', size: '1536x512', prompt: 'A wide collage banner: a neat grid of 24 square tiles, 12 across and 2 down, with thin white gaps. Every tile shows this exact same cute money printer character with the same big glossy eyes and smile, each one different: different finishes (mint, gold, black, pink, chrome, blue, purple, orange), some wearing tiny sunglasses, a crown, a cap, a bow tie or headphones, each printing mint-green banknotes, each tile on its own solid pastel background. Stylized realistic 3D render like a premium animated film, crisp, consistent lighting, the banknotes carry only abstract patterns.' + NO_TEXT },
};

async function edit(s, token) {
  const ref = (await q('select img from art_shots where k=$1', [s.ref]))[0];
  if (!ref) return { error: 'make ' + s.ref + ' first' };
  const fd = new FormData();
  fd.append('model', s.model); fd.append('prompt', s.prompt); fd.append('n', '1'); fd.append('response_format', 'b64_json');
  if (s.size) fd.append('size', s.size);
  fd.append('image', new Blob([Buffer.from(ref.img)], { type: 'image/png' }), 'ref.png');
  const r = await fetch('https://ai-gateway.vercel.sh/v1/images/edits', { method: 'POST', headers: { authorization: 'Bearer ' + token }, body: fd, signal: AbortSignal.timeout(56000) });
  const j = await r.json().catch(() => null), d = j && j.data && j.data[0];
  if (d && d.b64_json) return { buf: Buffer.from(d.b64_json, 'base64') };
  if (d && d.url) return { buf: Buffer.from(await (await fetch(d.url)).arrayBuffer()) };
  return { error: String((j && j.error && (j.error.message || j.error.type || j.error)) || r.status).slice(0, 300), status: r.status };
}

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
    if (s.ref) {
      const e = await edit(s, token);
      if (!e.buf) return sendErr(res, 502, { ok: false, status: e.status, error: e.error });
      await q('insert into art_shots (k, img, model) values ($1, $2, $3) on conflict (k) do nothing', [k, e.buf, s.model]);
      return sendImg(res, e.buf);
    }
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
