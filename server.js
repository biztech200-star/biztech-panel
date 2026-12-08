// BizTech - דף "פניות שמחכות לי"
// שרת ביניים: הדפדפן מדבר רק איתו, והוא היחיד שמדבר עם n8n.
// כל הסודות נקראים מקובץ .env (לא נשמר בגיטהאב).
// בלי ספריות חיצוניות: רק Node.js (גרסה 18 ומעלה).

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---- טעינת .env ----
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const need = ['PANEL_PASSWORD', 'SESSION_SECRET', 'N8N_WEBHOOK_URL', 'N8N_HEADER_NAME', 'N8N_HEADER_VALUE'];
const missing = need.filter((k) => !process.env[k]);
if (missing.length) {
  console.error('חסרים משתנים בקובץ .env: ' + missing.join(', '));
  process.exit(1);
}
const PORT = Number(process.env.PORT || 3000);
const { PANEL_PASSWORD, SESSION_SECRET, N8N_WEBHOOK_URL, N8N_HEADER_NAME, N8N_HEADER_VALUE } = process.env;
const SESSION_HOURS = 12;

// ---- עוגיית כניסה חתומה ----
function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url');
}
function makeSession() {
  const exp = Date.now() + SESSION_HOURS * 3600 * 1000;
  const v = String(exp);
  return v + '.' + sign(v);
}
function isLoggedIn(req) {
  const c = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith('bt_session='));
  if (!c) return false;
  const [exp, sig] = c.slice('bt_session='.length).split('.');
  if (!exp || !sig) return false;
  const good = sign(exp);
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return false;
  return Number(exp) > Date.now();
}
function samePassword(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ---- הגבלת ניסיונות כניסה (5 בכל 15 דקות לכל כתובת) ----
const attempts = new Map();
function tooManyAttempts(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  attempts.set(ip, list);
  return list.length >= 5;
}
function addAttempt(ip) {
  attempts.get(ip).push(Date.now());
}

// ---- פנייה ל-n8n (רק מהשרת) ----
async function callN8n(body) {
  const res = await fetch(N8N_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [N8N_HEADER_NAME]: N8N_HEADER_VALUE },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('n8n answered ' + res.status);
  return res.json();
}

// ---- עזרים ----
function send(res, status, type, body, extra = {}) {
  res.writeHead(status, {
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'",
    ...extra,
  });
  res.end(body);
}
const json = (res, status, obj, extra) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(obj), extra);
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 10000) req.destroy(); });
    req.on('end', () => resolve(data));
  });
}
function parseBody(raw, type) {
  if ((type || '').includes('application/json')) { try { return JSON.parse(raw || '{}'); } catch { return {}; } }
  return Object.fromEntries(new URLSearchParams(raw));
}
const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png' };
function serveFile(res, name) {
  const file = path.join(PUB, name);
  if (!file.startsWith(PUB) || !fs.existsSync(file)) return send(res, 404, 'text/plain; charset=utf-8', 'לא נמצא');
  send(res, 200, TYPES[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file));
}
const cookieFlags = '; HttpOnly; Secure; SameSite=Strict; Path=/';

// ---- השרת ----
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',').pop().trim();

    if (req.method === 'GET' && ['/logo.png', '/app.js', '/style.css'].includes(url.pathname)) return serveFile(res, url.pathname.slice(1));

    if (req.method === 'GET' && url.pathname === '/') return serveFile(res, isLoggedIn(req) ? 'panel.html' : 'login.html');

    if (req.method === 'POST' && url.pathname === '/login') {
      if (tooManyAttempts(ip)) return send(res, 303, 'text/plain', '', { Location: '/?e=wait' });
      const body = parseBody(await readBody(req), req.headers['content-type']);
      if (samePassword(body.password || '', PANEL_PASSWORD)) {
        return send(res, 303, 'text/plain', '', { Location: '/', 'Set-Cookie': 'bt_session=' + makeSession() + cookieFlags + '; Max-Age=' + SESSION_HOURS * 3600 });
      }
      addAttempt(ip);
      return send(res, 303, 'text/plain', '', { Location: '/?e=1' });
    }

    if (req.method === 'POST' && url.pathname === '/logout') {
      return send(res, 303, 'text/plain', '', { Location: '/', 'Set-Cookie': 'bt_session=' + cookieFlags + '; Max-Age=0' });
    }

    if (url.pathname.startsWith('/api/')) {
      if (!isLoggedIn(req)) return json(res, 401, { error: 'צריך להתחבר' });
      if (req.method === 'GET' && url.pathname === '/api/pending') {
        const data = await callN8n({ action: 'list' });
        return json(res, 200, { items: Array.isArray(data.items) ? data.items : [] });
      }
      if (req.method === 'POST' && url.pathname === '/api/done') {
        const body = parseBody(await readBody(req), 'application/json');
        const id = Number(body.id);
        if (!Number.isInteger(id) || id <= 0) return json(res, 400, { error: 'מזהה לא תקין' });
        await callN8n({ action: 'done', id });
        return json(res, 200, { ok: true });
      }
    }
    send(res, 404, 'text/plain; charset=utf-8', 'לא נמצא');
  } catch (err) {
    console.error(err.message);
    json(res, 502, { error: 'לא הצלחתי לקבל תשובה מהמערכת' });
  }
}).listen(PORT, () => console.log('דף הפניות של ביזטק פועל על פורט ' + PORT));
