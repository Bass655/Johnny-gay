import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

try { process.loadEnvFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '.env')); } catch {}
const ROOT = path.dirname(fileURLToPath(import.meta.url)), PUB = path.join(ROOT, 'public');
const { all, one, run, db, getSetting, setSetting, seedClips } = await import('./lib/db.js');
const A = await import('./lib/auth.js');
const N = await import('./lib/notify.js');
const M = await import('./lib/media.js');
const { fail } = M;

/* ---------- เริ่มระบบ ---------- */
async function setupAdmin() {
  const reset = process.argv.includes('--reset-admin'), cur = one("SELECT * FROM users WHERE role='admin'");
  if (cur && !reset) return;
  const email = A.normEmail(process.env.ADMIN_EMAIL);
  if (!email) { console.error('กรุณาตั้ง ADMIN_EMAIL ในไฟล์ .env'); process.exit(1); }
  const given = process.env.ADMIN_PASSWORD, pass = given || A.tempPass(), h = await A.hashPass(pass);
  if (cur) { run('UPDATE users SET email=?,pass=?,must_change=0 WHERE id=?', email, h, cur.id); run('DELETE FROM sessions WHERE user_id=?', cur.id); }
  else run("INSERT INTO users(role,name,email,pass,created_at) VALUES('admin','แอดมิน',?,?,?)", email, h, Date.now());
  console.log(cur ? 'รีเซ็ตบัญชีแอดมินแล้ว:' : 'สร้างบัญชีแอดมินแล้ว:', email, given ? '' : `รหัสผ่านชั่วคราว: ${pass}`);
}
await setupAdmin();
if (process.argv.includes('--reset-admin')) process.exit(0);
seedClips(path.join(ROOT, 'seed'));
for (const c of all("SELECT id FROM clips WHERE state='empty' AND created_at<?", Date.now() - 864e5)) run('DELETE FROM clips WHERE id=?', c.id);
for (const c of all("SELECT id FROM clips WHERE state='processing'")) M.processClip(c.id);

/* ---------- ตัวช่วย ---------- */
const text = (v, max, name, min = 0) => {
  v = String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  if (v.length < min) throw fail(400, `กรุณากรอก${name}`);
  if (v.length > max) throw fail(400, `${name}ยาวเกิน ${max} ตัวอักษร`);
  return v;
};
const password = v => {
  if (typeof v !== 'string' || v.length < 8) throw fail(400, 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร');
  if (v.length > 200) throw fail(400, 'รหัสผ่านยาวเกินไป');
  return v;
};
const me = u => u && { id: u.id, role: u.role, name: u.name, email: u.email, phone: u.phone, code: N.memberCode(u.id), must_change: !!u.must_change, created_at: u.created_at };
const ip = req => (process.env.TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
const https = req => req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
const COLS = `c.id,c.title,c.description,c.category,c.file,c.poster,c.status,c.state,c.sort,c.views,c.sample,c.created_at,
  (SELECT count(*) FROM likes WHERE clip_id=c.id) likes,(SELECT count(*) FROM comments WHERE clip_id=c.id) comments`;
const LIVE = "c.status='published' AND c.state='ready'";
const feed = u => all(`SELECT ${COLS},EXISTS(SELECT 1 FROM likes WHERE clip_id=c.id AND user_id=?1) liked,EXISTS(SELECT 1 FROM saves WHERE clip_id=c.id AND user_id=?1) saved
  FROM clips c WHERE ${LIVE} ORDER BY c.sort,c.id`, u?.id ?? 0);
const liveClip = id => one(`SELECT id FROM clips c WHERE id=? AND ${LIVE}`, id) || (() => { throw fail(404, 'ไม่พบคลิปนี้'); })();
const clip = id => one('SELECT * FROM clips WHERE id=?', id) || (() => { throw fail(404, 'ไม่พบคลิปนี้'); })();
const member = id => one("SELECT * FROM users WHERE id=? AND role='member'", id) || (() => { throw fail(404, 'ไม่พบสมาชิกนี้'); })();
const publicApp = () => getSetting('app');
const taken = e => /UNIQUE.*email/.test(e.message) ? fail(409, 'อีเมลนี้มีบัญชีอยู่แล้ว') : /UNIQUE.*phone/.test(e.message) ? fail(409, 'เบอร์นี้มีบัญชีอยู่แล้ว') : e;
function contacts(b) {
  const email = b.email ? A.normEmail(b.email) : null, phone = b.phone ? A.normPhone(b.phone) : null;
  if (b.email && !email) throw fail(400, 'รูปแบบอีเมลไม่ถูกต้อง');
  if (b.phone && !phone) throw fail(400, 'รูปแบบเบอร์โทรไม่ถูกต้อง');
  if (!email && !phone) throw fail(400, 'กรุณากรอกอีเมลหรือเบอร์โทรอย่างน้อยหนึ่งอย่าง');
  return { email, phone };
}
const byIdentity = v => { const e = A.normEmail(v), p = A.normPhone(v); return e ? one('SELECT * FROM users WHERE email=?', e) : p ? one('SELECT * FROM users WHERE phone=?', p) : null; };
const slow = () => fail(429, 'ลองบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่');

/* ---------- เส้นทาง API: [เมธอด, รูปแบบ, สิทธิ์, ฟังก์ชัน] ---------- */
const R = [];
const on = (method, pattern, access, fn) => R.push({ method, access, fn, re: new RegExp('^/api' + pattern.replace(/:id/g, '(\\d+)') + '$') });

on('GET', '/boot', 'any', ({ u }) => ({ app: publicApp(), user: me(u), clips: feed(u) }));
on('GET', '/clips', 'any', ({ u }) => feed(u));

on('POST', '/signup', 'any', async ({ b, req, res }) => {
  if (A.limited('su:' + ip(req), 10, 36e5)) throw slow();
  const name = text(b.name, 40, 'ชื่อ', 1), { email, phone } = contacts(b), pass = password(b.password);
  if (b.consent !== true) throw fail(400, 'กรุณายอมรับนโยบายความเป็นส่วนตัวก่อนสมัคร');
  const hash = await A.hashPass(pass);
  let id;
  try { id = Number(run('INSERT INTO users(name,email,phone,pass,created_at,last_seen) VALUES(?,?,?,?,?,?)', name, email, phone, hash, Date.now(), Date.now()).lastInsertRowid); } catch (e) { throw taken(e); }
  const u = one('SELECT * FROM users WHERE id=?', id);
  N.notifyAdmin('signup', u); // ส่งเฉพาะชื่อ เบอร์ อีเมล และรหัสสมาชิก ไม่มีรหัสผ่าน
  res.setHeader('set-cookie', A.cookie(A.openSession(id), https(req)));
  return { user: me(u), clips: feed(u) };
});
on('POST', '/login', 'any', async ({ b, req, res }) => {
  const who = String(b.identity || '').trim().toLowerCase().slice(0, 200), k = `li:${ip(req)}:${A.normPhone(who) || who}`;
  if (A.limited(k, 8, 9e5) || A.limited('li:' + ip(req), 60, 9e5)) throw slow();
  const u = byIdentity(who), ok = await A.checkPass(String(b.password || '').slice(0, 200), u?.pass || A.DUMMY);
  if (!u || !ok) throw fail(401, 'อีเมล เบอร์โทร หรือรหัสผ่านไม่ถูกต้อง');
  if (u.status !== 'active') throw fail(403, 'บัญชีนี้ถูกระงับ กรุณาติดต่อแอดมิน');
  A.clearLimit(k);
  res.setHeader('set-cookie', A.cookie(A.openSession(u.id), https(req)));
  return { user: me(u), clips: feed(u) };
});
on('POST', '/logout', 'any', ({ req, res }) => { A.closeSession(req); res.setHeader('set-cookie', A.cookie('', https(req))); return { ok: true }; });
on('POST', '/forgot', 'any', ({ b, req }) => {
  if (A.limited('fg:' + ip(req), 5, 36e5)) throw slow();
  const u = byIdentity(b.identity);
  if (u?.role === 'member' && u.status === 'active' && !A.limited('fgu:' + u.id, 2, 36e5)) N.notifyAdmin('reset', u);
  return { ok: true };
});

on('POST', '/clips/:id/view', 'any', ({ id, req }) => { liveClip(id); if (!A.limited(`v:${ip(req)}:${id}`, 1, 6e5)) run('UPDATE clips SET views=views+1 WHERE id=?', id); return { ok: true }; });
for (const t of ['like', 'save']) on('POST', `/clips/:id/${t}`, 'user', ({ id, u, b }) => {
  liveClip(id);
  b.on ? run(`INSERT OR IGNORE INTO ${t}s VALUES(?,?)`, u.id, id) : run(`DELETE FROM ${t}s WHERE user_id=? AND clip_id=?`, u.id, id);
  return { on: !!b.on, likes: one('SELECT count(*) n FROM likes WHERE clip_id=?', id).n };
});
const COMMENT = "SELECT m.id,m.body,m.created_at,m.user_id,u.name,u.role FROM comments m JOIN users u ON u.id=m.user_id";
on('GET', '/clips/:id/comments', 'any', ({ id }) => { liveClip(id); return all(`${COMMENT} WHERE clip_id=? ORDER BY m.id DESC LIMIT 200`, id); });
on('POST', '/clips/:id/comments', 'user', ({ id, u, b }) => {
  liveClip(id);
  if (!getSetting('app').comments) throw fail(403, 'ปิดความคิดเห็นอยู่');
  if (A.limited('cm:' + u.id, 12, 6e4)) throw slow();
  const r = run('INSERT INTO comments(user_id,clip_id,body,created_at) VALUES(?,?,?,?)', u.id, id, text(b.body, 500, 'ความคิดเห็น', 1), Date.now());
  return one(`${COMMENT} WHERE m.id=?`, r.lastInsertRowid);
});
on('DELETE', '/comments/:id', 'user', ({ id, u }) => {
  if (!run('DELETE FROM comments WHERE id=? AND (user_id=? OR ?)', id, u.id, u.role === 'admin' ? 1 : 0).changes) throw fail(404, 'ไม่พบความคิดเห็นนี้');
  return { ok: true };
});

on('PATCH', '/me', 'user', async ({ u, b, req }) => {
  const name = text(b.name, 40, 'ชื่อ', 1), { email, phone } = contacts(b);
  if (u.role === 'admin' && !email) throw fail(400, 'บัญชีแอดมินต้องมีอีเมล');
  if (email !== u.email || phone !== u.phone) await confirm(u, b.password, req);
  try { run('UPDATE users SET name=?,email=?,phone=? WHERE id=?', name, email, phone, u.id); } catch (e) { throw taken(e); }
  return me(one('SELECT * FROM users WHERE id=?', u.id));
});
async function confirm(u, pass, req) {
  if (A.limited('pw:' + u.id, 8, 9e5)) throw slow();
  if (!await A.checkPass(String(pass || '').slice(0, 200), u.pass)) throw fail(403, 'รหัสผ่านปัจจุบันไม่ถูกต้อง');
  A.clearLimit('pw:' + u.id);
}
on('POST', '/me/password', 'user', async ({ u, b, req }) => {
  await confirm(u, b.current, req);
  run('UPDATE users SET pass=?,must_change=0 WHERE id=?', await A.hashPass(password(b.password)), u.id);
  A.closeOthers(req, u.id);
  return { ok: true };
});
on('DELETE', '/me', 'user', async ({ u, b, req, res }) => {
  if (u.role === 'admin') throw fail(400, 'ลบบัญชีแอดมินไม่ได้');
  await confirm(u, b.password, req);
  dropMember(u.id);
  res.setHeader('set-cookie', A.cookie('', https(req)));
  return { ok: true };
});
const dropMember = id => { run('DELETE FROM notices WHERE user_id=?', id); run('DELETE FROM users WHERE id=?', id); };

/* ---------- แอดมินเท่านั้น ---------- */
const notices = () => all('SELECT * FROM notices ORDER BY id DESC LIMIT 100').map(n => ({ ...n, body: JSON.parse(n.body) }));
on('GET', '/admin/overview', 'admin', () => ({
  stats: one(`SELECT (SELECT count(*) FROM users WHERE role='member') members,(SELECT count(*) FROM users WHERE role='member' AND created_at>?) week,
    (SELECT count(*) FROM clips WHERE state<>'empty') clips,(SELECT coalesce(sum(views),0) FROM clips) views,(SELECT count(*) FROM likes) likes`, Date.now() - 7 * 864e5),
  notices: notices(), unread: one('SELECT count(*) n FROM notices WHERE read=0').n, convert: M.hasFfmpeg, maxMB: M.MAX_VIDEO / 1048576 }));
on('POST', '/admin/notices/read', 'admin', () => { run('UPDATE notices SET read=1 WHERE read=0'); return { ok: true }; });

on('GET', '/admin/clips', 'admin', () => all(`SELECT ${COLS} FROM clips c WHERE state<>'empty' ORDER BY c.sort,c.id`));
const meta = b => [text(b.title, 100, 'ชื่อคลิป', 1), text(b.description, 1000, 'คำบรรยาย'), text(b.category, 40, 'หมวด'), b.status === 'hidden' ? 'hidden' : 'published'];
on('POST', '/admin/clips', 'admin', ({ b }) => ({ id: Number(run('INSERT INTO clips(title,description,category,status,sort,created_at) VALUES(?,?,?,?,(SELECT coalesce(max(sort),0)+1 FROM clips),?)', ...meta(b), Date.now()).lastInsertRowid) }));
on('PATCH', '/admin/clips/:id', 'admin', ({ id, b }) => { clip(id); run('UPDATE clips SET title=?,description=?,category=?,status=?,sample=0 WHERE id=?', ...meta(b), id); N.push('clips'); return { ok: true }; });
on('PUT', '/admin/clips/:id/video', 'admin', async ({ id, req }) => {
  clip(id);
  const f = await M.receive(req, ['mp4', 'mov', 'webm'], M.MAX_VIDEO), c = one('SELECT * FROM clips WHERE id=?', id);
  if (!c) { M.removeFile(f); throw fail(404, 'คลิปนี้ถูกลบไปแล้ว'); }
  if (c.file) { M.removeFile(c.file); M.removeFile(c.poster); }
  run('UPDATE clips SET file=?,poster=NULL,state=?,sample=0 WHERE id=?', f, M.hasFfmpeg ? 'processing' : 'ready', id);
  return { ok: true };
});
on('PUT', '/admin/clips/:id/poster', 'admin', async ({ id, req }) => {
  clip(id);
  const f = await M.receive(req, ['jpg', 'png', 'webp'], 8 * 1048576), old = clip(id).poster;
  run('UPDATE clips SET poster=? WHERE id=?', f, id); M.removeFile(old); N.push('clips');
  return { ok: true };
});
on('POST', '/admin/clips/:id/finish', 'admin', ({ id }) => { clip(id); M.hasFfmpeg ? M.processClip(id) : N.push('clips'); return { ok: true }; });
on('DELETE', '/admin/clips/:id', 'admin', ({ id }) => { const c = clip(id); run('DELETE FROM clips WHERE id=?', id); M.removeFile(c.file); M.removeFile(c.poster); N.push('clips'); return { ok: true }; });
on('POST', '/admin/clips/order', 'admin', ({ b }) => {
  if (!Array.isArray(b.ids) || !b.ids.every(Number.isInteger)) throw fail(400, 'ลำดับไม่ถูกต้อง');
  db.exec('BEGIN'); try { b.ids.forEach((id, i) => run('UPDATE clips SET sort=? WHERE id=?', i + 1, id)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  N.push('clips'); return { ok: true };
});

const members = () => all("SELECT id,name,email,phone,status,created_at,last_seen FROM users WHERE role='member' ORDER BY id DESC").map(m => ({ ...m, code: N.memberCode(m.id) }));
on('GET', '/admin/members', 'admin', members);
on('PATCH', '/admin/members/:id', 'admin', ({ id, b }) => { member(id); const s = b.status === 'suspended' ? 'suspended' : 'active'; run('UPDATE users SET status=? WHERE id=?', s, id); if (s === 'suspended') run('DELETE FROM sessions WHERE user_id=?', id); return { status: s }; });
on('POST', '/admin/members/:id/reset', 'admin', async ({ id }) => {
  member(id); const p = A.tempPass();
  run('UPDATE users SET pass=?,must_change=1 WHERE id=?', await A.hashPass(p), id); run('DELETE FROM sessions WHERE user_id=?', id);
  return { password: p };
});
on('DELETE', '/admin/members/:id', 'admin', ({ id }) => { member(id); dropMember(id); return { ok: true }; });
on('GET', '/admin/members.csv', 'admin', ({ res }) => {
  const q = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="members.csv"', 'cache-control': 'no-store' });
  res.end('\ufeff' + [['รหัสสมาชิก', 'ชื่อ', 'เบอร์โทร', 'อีเมล', 'สถานะ', 'วันที่สมัคร'], ...members().map(m => [m.code, m.name, m.phone, m.email, m.status === 'active' ? 'ใช้งาน' : 'ระงับ', new Date(m.created_at).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })])].map(r => r.map(q).join(',')).join('\r\n'));
});

const maskNotify = () => { const n = getSetting('notify'); return { ...n, telegramToken: '', smtpPass: '', hasTelegram: !!n.telegramToken, hasSmtp: !!n.smtpPass }; };
on('GET', '/admin/settings', 'admin', () => ({ app: publicApp(), notify: maskNotify() }));
on('PUT', '/admin/settings', 'admin', ({ b }) => {
  if (b.app) {
    const cats = [...new Set((Array.isArray(b.app.categories) ? b.app.categories : []).map(c => text(c, 40, 'หมวด')).filter(Boolean))].slice(0, 30);
    setSetting('app', { name: text(b.app.name, 40, 'ชื่อแอพ', 1), tagline: text(b.app.tagline, 120, 'คำโปรย'), about: text(b.app.about, 1500, 'เกี่ยวกับ'), contact: text(b.app.contact, 200, 'ช่องทางติดต่อ'), categories: cats, comments: !!b.app.comments });
    N.push('clips');
  }
  if (b.notify) {
    const o = getSetting('notify'), n = b.notify, s = (k, l) => text(n[k], 300, l), secret = (k, clear) => n[clear] ? '' : s(k, 'รหัส').replace(/\s/g, '') || o[k];
    if (n.emailTo && !A.normEmail(n.emailTo)) throw fail(400, 'อีเมลปลายทางไม่ถูกต้อง');
    setSetting('notify', { telegramToken: secret('telegramToken', 'clearTelegram'), telegramChat: s('telegramChat', 'Chat ID'), smtpHost: s('smtpHost', 'เซิร์ฟเวอร์อีเมล') || 'smtp.gmail.com', smtpPort: Number(n.smtpPort) || 465, smtpUser: s('smtpUser', 'อีเมลผู้ส่ง'), smtpPass: secret('smtpPass', 'clearSmtp'), emailTo: s('emailTo', 'อีเมลปลายทาง') });
  }
  return { app: publicApp(), notify: maskNotify() };
});
on('POST', '/admin/settings/test', 'admin', async () => {
  const r = await N.deliver(`${getSetting('app').name}: ทดสอบการแจ้งเตือน`, 'ถ้าเห็นข้อความนี้ แปลว่าการแจ้งเตือนพร้อมใช้งานแล้ว');
  if (!Object.keys(r).length) throw fail(400, 'ยังไม่ได้ตั้งค่า Telegram หรืออีเมล');
  return r;
});

/* ---------- เซิร์ฟเวอร์ ---------- */
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2', png: 'image/png', svg: 'image/svg+xml' };
const files = new Map();
for (const f of fs.readdirSync(PUB, { recursive: true })) if (TYPES[f.split('.').pop()]) { const body = fs.readFileSync(path.join(PUB, f)); files.set('/' + f.split(path.sep).join('/'), { body, etag: `"${crypto.createHash('sha1').update(body).digest('hex').slice(0, 16)}"` }); }

async function json(req) {
  let s = 0; const parts = [];
  for await (const c of req) { if ((s += c.length) > 65536) throw fail(413, 'ข้อมูลใหญ่เกินไป'); parts.push(c); }
  if (!s) return {};
  try { const v = JSON.parse(Buffer.concat(parts)); return v && typeof v === 'object' ? v : {}; } catch { throw fail(400, 'ข้อมูลไม่ถูกต้อง'); }
}
const send = (res, code, v) => { if (res.headersSent) return; const b = JSON.stringify(v); res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(b) }); res.end(b); };

async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), p = url.pathname;
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'same-origin'); res.setHeader('x-frame-options', 'DENY');
  if (https(req)) res.setHeader('strict-transport-security', 'max-age=31536000');
  if (p === '/healthz') return res.end('ok');
  if (p.startsWith('/media/')) return M.serveMedia(req, res, p.slice(7));
  if (p === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', connection: 'keep-alive' });
    res.write('retry: 4000\n\n');
    return N.subscribe(res, A.userOf(req)?.role === 'admin');
  }
  if (p.startsWith('/api/')) {
    const r = R.find(r => r.method === req.method && r.re.test(p));
    if (!r) throw fail(404, 'ไม่พบเส้นทางนี้');
    if (req.method !== 'GET' && req.headers['x-jon'] !== '1') throw fail(403, 'คำขอไม่ถูกต้อง'); // กันการสั่งงานข้ามเว็บ (CSRF)
    const u = A.userOf(req);
    if (r.access !== 'any' && !u) throw fail(401, 'กรุณาเข้าสู่ระบบก่อน');
    if (r.access === 'admin' && u.role !== 'admin') throw fail(403, 'เฉพาะแอดมินเท่านั้น');
    const raw = req.method === 'PUT' && /\/(video|poster)$/.test(p), b = raw || req.method === 'GET' ? {} : await json(req);
    const out = await r.fn({ req, res, u, b, id: Number(r.re.exec(p)[1]) });
    if (out !== undefined) send(res, 200, out);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'ไม่รองรับ');
  if (p === '/manifest.webmanifest') {
    const a = getSetting('app');
    res.writeHead(200, { 'content-type': 'application/manifest+json' });
    return res.end(JSON.stringify({ name: a.name, short_name: a.name, description: a.tagline, lang: 'th', start_url: '/', display: 'standalone', background_color: '#fdfbfb', theme_color: '#fdfbfb', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }));
  }
  const f = files.get(p === '/' ? '/index.html' : p);
  if (!f) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('ไม่พบหน้านี้'); }
  const ext = p === '/' ? 'html' : p.split('.').pop(), h = { 'content-type': TYPES[ext], etag: f.etag, 'cache-control': ext === 'woff2' ? 'public, max-age=31536000' : 'no-cache' };
  if (ext === 'html') h['content-security-policy'] = "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
  if (req.headers['if-none-match'] === f.etag) return res.writeHead(304, h).end();
  res.writeHead(200, h); res.end(req.method === 'HEAD' ? undefined : f.body);
}
const server = http.createServer((req, res) => handle(req, res).catch(e => {
  const code = Number.isInteger(e.code) ? e.code : 500;
  if (code === 500 && e.code !== 'ECONNRESET' && e.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(e);
  if (code === 413) res.setHeader('connection', 'close');
  send(res, code, { error: code === 500 ? 'ระบบขัดข้อง กรุณาลองใหม่' : e.message });
}));
server.requestTimeout = 60 * 6e4; // เผื่ออัพโหลดไฟล์ใหญ่บนเน็ตช้า
server.listen(Number(process.env.PORT) || 3000, () => console.log(`เปิดแอพแล้วที่ http://localhost:${server.address().port}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { try { db.close(); } catch {} process.exit(0); });
