import { DurableObject } from 'cloudflare:workers';
import * as A from './auth.js';

const PART = 1024 * 1024, MB = 1048576, MAX_VIDEO = 200 * MB, MAX_TOTAL = 4500 * MB;
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const slow = () => fail(429, 'ลองบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่');
const memberCode = id => 'JON-' + String(id).padStart(4, '0');
const thai = t => new Date(t).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });
const DEFAULTS = {
  app: { name: 'นายจอน', tagline: 'เรื่องเล็กๆ ของชีวิตคนคนหนึ่ง', about: 'อนิเมชั่นสั้นที่เล่าชีวิตของนายจอนทีละช่วง ตั้งแต่วันที่วิ่งไล่ว่าว จนถึงวันที่นั่งตกปลาโดยไม่รีบไปไหน', contact: '', categories: ['วัยเด็ก', 'วัยเรียน', 'เข้าเมือง', 'ความรัก', 'บั้นปลาย'], comments: true },
  notify: { telegramToken: '', telegramChat: '' },
};
const SEED = [
  ['kite', 'ว่าวตัวแรก', 'วัยเด็ก', 'ว่าวตัวนี้พ่อทำให้จากไม้ไผ่กับกระดาษแก้ว จอนวิ่งจนรองเท้าขาดไปหนึ่งข้าง'],
  ['bike', 'สิบสองกิโลเมตร', 'วัยเรียน', 'ทางไปโรงเรียนผ่านทุ่งนา ต้นตาล และพระอาทิตย์ดวงเดิมที่ขึ้นตรงเวลากว่าจอนเสมอ'],
  ['train', 'ตั๋วเที่ยวเดียว', 'เข้าเมือง', 'แม่ใส่ข้าวเหนียวมาให้ในกระเป๋า จอนไม่กล้าเปิดกิน กลัวว่ากลิ่นจะทำให้อยากกลับบ้าน'],
  ['rain', 'ร่มคันเดียว', 'ความรัก', 'ป้ายรถเมล์ถึงหน้าหอเดินห้านาที คืนนั้นใช้เวลาไปครึ่งชั่วโมง'],
  ['pier', 'พรุ่งนี้มากันใหม่', 'บั้นปลาย', 'เจ้าถั่วไม่เคยบ่นเรื่องปลา มันแค่ชอบที่มีคนนั่งข้างๆ'],
];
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
function contacts(b) {
  const email = b.email ? A.normEmail(b.email) : null, phone = b.phone ? A.normPhone(b.phone) : null;
  if (b.email && !email) throw fail(400, 'รูปแบบอีเมลไม่ถูกต้อง');
  if (b.phone && !phone) throw fail(400, 'รูปแบบเบอร์โทรไม่ถูกต้อง');
  if (!email && !phone) throw fail(400, 'กรุณากรอกอีเมลหรือเบอร์โทรอย่างน้อยหนึ่งอย่าง');
  return { email, phone };
}
/** ดูชนิดไฟล์จากเนื้อไฟล์จริง ไม่เชื่อชื่อไฟล์ */
function kind(buf) {
  if (buf.byteLength < 16) return null;
  const b = new Uint8Array(buf, 0, 16), s = String.fromCharCode(...b), hex = [...b.slice(0, 4)].map(x => x.toString(16).padStart(2, '0')).join('');
  return s.slice(4, 8) === 'ftyp' ? (s.slice(8, 10) === 'qt' ? 'mov' : 'mp4') : hex === '1a45dfa3' ? 'webm' : hex.startsWith('ffd8') ? 'jpg' : hex === '89504e47' ? 'png' : s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP' ? 'webp' : null;
}

export class App extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.all = (q, ...a) => sql.exec(q, ...a).toArray();
    this.one = (q, ...a) => this.all(q, ...a)[0];
    this.run = this.all;
    this.hits = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', '{"event":"beat"}'));
    sql.exec(`
      CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL DEFAULT 'member', name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT UNIQUE,
        pass TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', must_change INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_seen INTEGER);
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS clips(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', file TEXT, poster TEXT,
        size INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'published', state TEXT NOT NULL DEFAULT 'empty', sort INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS uploads(name TEXT PRIMARY KEY, clip_id INTEGER NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS likes(user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, clip_id INTEGER REFERENCES clips(id) ON DELETE CASCADE, PRIMARY KEY(user_id,clip_id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS saves(user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, clip_id INTEGER REFERENCES clips(id) ON DELETE CASCADE, PRIMARY KEY(user_id,clip_id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, clip_id INTEGER NOT NULL REFERENCES clips(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, user_id INTEGER, body TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS hits(key TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS c_clip ON comments(clip_id); CREATE INDEX IF NOT EXISTS l_clip ON likes(clip_id);`);
    if (!this.raw('seeded')) {
      SEED.forEach(([f, t, c, d], i) => this.run("INSERT INTO clips(title,description,category,file,poster,state,sort,sample,created_at) VALUES(?,?,?,?,?,'ready',?,1,?)", t, d, c, `sample-${f}.mp4`, `sample-${f}.jpg`, i + 1, Date.now()));
      this.put('seeded', { at: Date.now() });
    }
    this.setupAdmin();
    this.dummy = A.hashPass(A.newToken()); // ใช้ถ่วงเวลาเมื่อไม่พบบัญชี กันการเดาว่าใครมีบัญชี
    this.routes();
  }

  /* ---------- ที่เก็บค่า ---------- */
  raw(k) { const v = this.one('SELECT value FROM settings WHERE key=?', k); return v && JSON.parse(v.value); }
  put(k, v) { this.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(v)); }
  setting(k) { return { ...DEFAULTS[k], ...this.raw(k) }; }

  /** บัญชีแอดมินมาจาก ADMIN_EMAIL / ADMIN_PASSWORD ถ้าแก้ค่าใน Cloudflare ภายหลัง บัญชีจะถูกรีเซ็ตตาม */
  setupAdmin() {
    const email = A.normEmail(this.env.ADMIN_EMAIL), pass = String(this.env.ADMIN_PASSWORD || ''), old = this.raw('admin_seed');
    this.needsSetup = !this.one("SELECT 1 x FROM users WHERE role='admin'");
    if (!email || email.endsWith('@example.com') || pass.length < 8 || pass === 'change-me-please') return;
    if (old && old.email === email && A.checkPass(pass, old.hash)) return;
    const hash = A.hashPass(pass), cur = this.one("SELECT id FROM users WHERE role='admin'"), clash = this.one("SELECT id FROM users WHERE email=? AND role<>'admin'", email);
    if (clash) this.run('UPDATE users SET email=NULL WHERE id=?', clash.id);
    if (cur) { this.run('UPDATE users SET email=?,pass=?,must_change=0 WHERE id=?', email, hash, cur.id); this.run('DELETE FROM sessions WHERE user_id=?', cur.id); this.sweep(); }
    else this.run("INSERT INTO users(role,name,email,pass,created_at) VALUES('admin','แอดมิน',?,?,?)", email, hash, Date.now());
    this.put('admin_seed', { email, hash }); this.needsSetup = false;
  }

  /* ---------- ตัวช่วย ---------- */
  /** นับการลองรหัสและการสมัคร เก็บลงฐานข้อมูลเพราะหน่วยความจำถูกล้างเมื่อแอพพัก */
  tries(key, max, ms) {
    const n = Date.now(); this.run('DELETE FROM hits WHERE until<?', n);
    return this.one('INSERT INTO hits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=n+1 RETURNING n', key, n + ms).n > max;
  }
  forgive(key) { this.run('DELETE FROM hits WHERE key=?', key); }
  limited(key, max, ms) {
    const n = Date.now(); if (this.hits.size > 5000) for (const [k, v] of this.hits) if (v.until < n) this.hits.delete(k);
    let h = this.hits.get(key); if (!h || h.until < n) this.hits.set(key, h = { n: 0, until: n + ms }); return ++h.n > max;
  }
  userOf(req) {
    const t = A.readToken(req); if (!t) return null;
    const u = this.one("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.status='active'", A.sha(t), Date.now());
    if (u && Date.now() - (u.last_seen || 0) > 6e5) this.run('UPDATE users SET last_seen=? WHERE id=?', Date.now(), u.id);
    return u || null;
  }
  open(id) { const t = A.newToken(); this.run('DELETE FROM sessions WHERE expires<?', Date.now()); this.run('INSERT INTO sessions VALUES(?,?,?)', A.sha(t), id, Date.now() + A.LIFE); return t; }
  me(u) { return u && { id: u.id, role: u.role, name: u.name, email: u.email, phone: u.phone, code: memberCode(u.id), must_change: !!u.must_change, created_at: u.created_at }; }
  feed(u) {
    const id = u?.id ?? 0;
    return this.all(`SELECT ${COLS},EXISTS(SELECT 1 FROM likes WHERE clip_id=c.id AND user_id=?) liked,EXISTS(SELECT 1 FROM saves WHERE clip_id=c.id AND user_id=?) saved FROM clips c WHERE ${LIVE} ORDER BY c.sort,c.id`, id, id);
  }
  byIdentity(v) { const e = A.normEmail(v), p = A.normPhone(v); return e ? this.one('SELECT * FROM users WHERE email=?', e) : p ? this.one('SELECT * FROM users WHERE phone=?', p) : null; }
  unique(fn) { try { return fn(); } catch (e) { throw /UNIQUE.*email/.test(e.message) ? fail(409, 'อีเมลนี้มีบัญชีอยู่แล้ว') : /UNIQUE.*phone/.test(e.message) ? fail(409, 'เบอร์นี้มีบัญชีอยู่แล้ว') : e; } }
  confirm(u, pass) { const k = 'pw:' + u.id; if (this.tries(k, 8, 9e5)) throw slow(); if (!A.checkPass(String(pass || '').slice(0, 200), u.pass)) throw fail(403, 'รหัสผ่านปัจจุบันไม่ถูกต้อง'); this.forgive(k); }
  /** ปิดช่องแจ้งเตือนของเครื่องที่ออกจากระบบหรือถูกยกเลิกเซสชันแล้ว */
  sweep() { for (const s of this.ctx.getWebSockets('admin')) if (!this.one('SELECT 1 x FROM sessions WHERE token=?', s.deserializeAttachment())) try { s.close(1000); } catch {} }
  box(name) { return this.env.MEDIA.get(this.env.MEDIA.idFromName(name)); }
  async removeFile(f) { f = f?.split('?')[0]; if (f && !f.startsWith('sample-')) await this.box(f).wipe(); }
  used() { return this.one('SELECT (SELECT coalesce(sum(size),0) FROM clips)+(SELECT coalesce(sum(size),0) FROM uploads) n').n; }
  push(event, data = {}, tag) { const m = JSON.stringify({ event, data }); for (const s of tag ? this.ctx.getWebSockets(tag) : this.ctx.getWebSockets()) try { s.send(m); } catch {} }
  notify(type, u) {
    const at = Date.now(), body = { name: u.name, email: u.email, phone: u.phone, code: memberCode(u.id) };
    const { id } = this.one('INSERT INTO notices(type,user_id,body,created_at) VALUES(?,?,?,?) RETURNING id', type, u.id, JSON.stringify(body), at);
    this.push('notice', { id, type, user_id: u.id, body, read: 0, created_at: at }, 'admin');
    const head = type === 'signup' ? 'มีสมาชิกใหม่' : 'สมาชิกขอรีเซ็ตรหัสผ่าน';
    this.ctx.waitUntil(this.deliver([`${this.setting('app').name}: ${head}`, '', `ชื่อ: ${u.name}`, `เบอร์โทร: ${u.phone || '-'}`, `อีเมล: ${u.email || '-'}`, `รหัสสมาชิก: ${body.code}`, `เวลา: ${thai(at)}`, ...(type === 'signup' ? [] : ['', 'เปิดหน้าแอดมิน > สมาชิก แล้วกด "ตั้งรหัสใหม่"'])].join('\n')));
  }
  async deliver(msg) {
    const n = this.setting('notify'); if (!n.telegramToken || !n.telegramChat) return null;
    try {
      const r = await fetch(`${this.env.TELEGRAM_API || 'https://api.telegram.org'}/bot${n.telegramToken}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: n.telegramChat, text: msg }), signal: AbortSignal.timeout(15e3) });
      const j = await r.json().catch(() => ({})); return j.ok ? 'ok' : j.description || 'HTTP ' + r.status;
    } catch { return 'เชื่อมต่อ Telegram ไม่ได้'; }
  }

  /* ---------- รับคำขอ ---------- */
  async fetch(req) {
    const url = new URL(req.url), p = url.pathname, out = new Headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin' });
    const json = (code, v) => { out.set('content-type', 'application/json; charset=utf-8'); return new Response(JSON.stringify(v), { status: code, headers: out }); };
    try {
      if (p === '/manifest.webmanifest') { const a = this.setting('app'); out.set('content-type', 'application/manifest+json'); return new Response(JSON.stringify({ name: a.name, short_name: a.name, description: a.tagline, lang: 'th', start_url: '/', display: 'standalone', background_color: '#fdfbfb', theme_color: '#fdfbfb', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }), { headers: out }); }
      const u = this.userOf(req);
      if (p === '/api/live') {
        if (req.headers.get('upgrade') !== 'websocket') throw fail(426, 'ต้องเชื่อมต่อแบบ WebSocket');
        const o = req.headers.get('origin'); if (o && new URL(o).host !== url.host) throw fail(403, 'คำขอไม่ถูกต้อง');
        const [client, server] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(server, [u?.role === 'admin' ? 'admin' : 'viewer']); server.serializeAttachment(u?.role === 'admin' ? A.sha(A.readToken(req)) : ''); server.send('{"event":"beat"}');
        return new Response(null, { status: 101, webSocket: client });
      }
      const r = this.R.find(r => r.method === req.method && r.re.test(p)); if (!r) throw fail(404, 'ไม่พบเส้นทางนี้');
      if (req.method !== 'GET' && req.headers.get('x-jon') !== '1') throw fail(403, 'คำขอไม่ถูกต้อง'); // กันการสั่งงานข้ามเว็บ (CSRF)
      if (r.access !== 'any' && !u) throw fail(401, 'กรุณาเข้าสู่ระบบก่อน');
      if (r.access === 'admin' && u.role !== 'admin') throw fail(403, 'เฉพาะแอดมินเท่านั้น');
      let b = {};
      if (req.method === 'PUT' && /\/(video|poster)$/.test(p)) { if (Number(req.headers.get('content-length')) > 9 * MB) throw fail(413, 'ข้อมูลใหญ่เกินไป'); b = await req.arrayBuffer(); if (b.byteLength > 9 * MB) throw fail(413, 'ข้อมูลใหญ่เกินไป'); }
      else if (req.method !== 'GET') { const t = await req.text(); if (t.length > 65536) throw fail(413, 'ข้อมูลใหญ่เกินไป'); if (t) try { b = JSON.parse(t); } catch { throw fail(400, 'ข้อมูลไม่ถูกต้อง'); } if (!b || typeof b !== 'object') b = {}; }
      const v = await r.fn({ req, url, u, b, id: Number(r.re.exec(p)[1]), ip: req.headers.get('cf-connecting-ip') || 'local', out, login: t => out.append('set-cookie', A.cookie(t, url.protocol === 'https:')) });
      return v instanceof Response ? v : json(200, v);
    } catch (e) { if (!e.status) console.error(e.stack || e); return json(e.status || 500, { error: e.status ? e.message : 'ระบบขัดข้อง กรุณาลองใหม่' }); }
  }
  webSocketMessage() {}
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {} }

  /* ---------- เส้นทาง API: [เมธอด, รูปแบบ, สิทธิ์, ฟังก์ชัน] ---------- */
  routes() {
    const { all, one, run } = this; this.R = [];
    const on = (method, pattern, access, fn) => this.R.push({ method, access, fn, re: new RegExp('^/api' + pattern.replace(/:id/g, '(\\d+)') + '$') });
    const liveClip = id => one(`SELECT id FROM clips c WHERE id=? AND ${LIVE}`, id) || (() => { throw fail(404, 'ไม่พบคลิปนี้'); })();
    const clip = id => one('SELECT * FROM clips WHERE id=?', id) || (() => { throw fail(404, 'ไม่พบคลิปนี้'); })();
    const member = id => one("SELECT * FROM users WHERE id=? AND role='member'", id) || (() => { throw fail(404, 'ไม่พบสมาชิกนี้'); })();
    const user = id => one('SELECT * FROM users WHERE id=?', id), signed = (u, login) => { login(this.open(u.id)); return { user: this.me(u), clips: this.feed(u) }; };
    const drop = id => { run('DELETE FROM notices WHERE user_id=?', id); run('DELETE FROM users WHERE id=?', id); };

    on('GET', '/boot', 'any', ({ u }) => ({ app: this.setting('app'), user: this.me(u), clips: this.feed(u), needsSetup: this.needsSetup }));
    on('GET', '/clips', 'any', ({ u }) => this.feed(u));
    on('POST', '/signup', 'any', ({ b, ip, login }) => {
      if (this.tries('su:' + ip, 10, 36e5)) throw slow();
      const name = text(b.name, 40, 'ชื่อ', 1), { email, phone } = contacts(b), pass = password(b.password);
      if (b.consent !== true) throw fail(400, 'กรุณายอมรับนโยบายความเป็นส่วนตัวก่อนสมัคร');
      const { id } = this.unique(() => one('INSERT INTO users(name,email,phone,pass,created_at,last_seen) VALUES(?,?,?,?,?,?) RETURNING id', name, email, phone, A.hashPass(pass), Date.now(), Date.now()));
      const u = user(id); this.notify('signup', u); // ส่งเฉพาะชื่อ เบอร์ อีเมล และรหัสสมาชิก ไม่มีรหัสผ่าน
      return signed(u, login);
    });
    on('POST', '/login', 'any', ({ b, ip, login }) => {
      const who = String(b.identity || '').trim().toLowerCase().slice(0, 200), k = `li:${ip}:${A.normPhone(who) || who}`;
      if (this.tries(k, 8, 9e5) || this.tries('li:' + ip, 60, 9e5)) throw slow();
      const u = this.byIdentity(who), ok = A.checkPass(String(b.password || '').slice(0, 200), u?.pass || this.dummy);
      if (!u || !ok) throw fail(401, this.needsSetup ? 'ยังไม่ได้ตั้งบัญชีแอดมิน กรุณาใส่ ADMIN_EMAIL และ ADMIN_PASSWORD ใน Cloudflare' : 'อีเมล เบอร์โทร หรือรหัสผ่านไม่ถูกต้อง');
      if (u.status !== 'active') throw fail(403, 'บัญชีนี้ถูกระงับ กรุณาติดต่อแอดมิน');
      this.forgive(k); return signed(u, login);
    });
    on('POST', '/logout', 'any', ({ req, login }) => { const t = A.readToken(req); if (t) run('DELETE FROM sessions WHERE token=?', A.sha(t)); this.sweep(); login(''); return { ok: true }; });
    on('POST', '/forgot', 'any', ({ b, ip }) => {
      if (this.tries('fg:' + ip, 5, 36e5)) throw slow();
      const u = this.byIdentity(b.identity); if (u?.role === 'member' && u.status === 'active' && !this.tries('fgu:' + u.id, 2, 36e5)) this.notify('reset', u);
      return { ok: true };
    });

    on('POST', '/clips/:id/view', 'any', ({ id, ip }) => { liveClip(id); if (!this.limited(`v:${ip}:${id}`, 1, 6e5)) run('UPDATE clips SET views=views+1 WHERE id=?', id); return { ok: true }; });
    for (const t of ['like', 'save']) on('POST', `/clips/:id/${t}`, 'user', ({ id, u, b }) => {
      liveClip(id); b.on ? run(`INSERT OR IGNORE INTO ${t}s VALUES(?,?)`, u.id, id) : run(`DELETE FROM ${t}s WHERE user_id=? AND clip_id=?`, u.id, id);
      return { on: !!b.on, likes: one('SELECT count(*) n FROM likes WHERE clip_id=?', id).n };
    });
    const COMMENT = 'SELECT m.id,m.body,m.created_at,m.user_id,u.name,u.role FROM comments m JOIN users u ON u.id=m.user_id';
    on('GET', '/clips/:id/comments', 'any', ({ id }) => { liveClip(id); return all(`${COMMENT} WHERE clip_id=? ORDER BY m.id DESC LIMIT 200`, id); });
    on('POST', '/clips/:id/comments', 'user', ({ id, u, b }) => {
      liveClip(id); if (!this.setting('app').comments) throw fail(403, 'ปิดความคิดเห็นอยู่'); if (this.limited('cm:' + u.id, 12, 6e4)) throw slow();
      return one(`${COMMENT} WHERE m.id=?`, one('INSERT INTO comments(user_id,clip_id,body,created_at) VALUES(?,?,?,?) RETURNING id', u.id, id, text(b.body, 500, 'ความคิดเห็น', 1), Date.now()).id);
    });
    on('DELETE', '/comments/:id', 'user', ({ id, u }) => { if (!one('DELETE FROM comments WHERE id=? AND (user_id=? OR ?=1) RETURNING id', id, u.id, u.role === 'admin' ? 1 : 0)) throw fail(404, 'ไม่พบความคิดเห็นนี้'); return { ok: true }; });

    on('PATCH', '/me', 'user', ({ u, b }) => {
      const name = text(b.name, 40, 'ชื่อ', 1), { email, phone } = contacts(b);
      if (u.role === 'admin' && !email) throw fail(400, 'บัญชีแอดมินต้องมีอีเมล'); if (email !== u.email || phone !== u.phone) this.confirm(u, b.password);
      this.unique(() => run('UPDATE users SET name=?,email=?,phone=? WHERE id=?', name, email, phone, u.id)); return this.me(user(u.id));
    });
    on('POST', '/me/password', 'user', ({ u, b, req }) => { this.confirm(u, b.current); run('UPDATE users SET pass=?,must_change=0 WHERE id=?', A.hashPass(password(b.password)), u.id); run('DELETE FROM sessions WHERE user_id=? AND token<>?', u.id, A.sha(A.readToken(req))); this.sweep(); return { ok: true }; });
    on('DELETE', '/me', 'user', ({ u, b, login }) => { if (u.role === 'admin') throw fail(400, 'ลบบัญชีแอดมินไม่ได้'); this.confirm(u, b.password); drop(u.id); login(''); return { ok: true }; });

    /* แอดมินเท่านั้น */
    on('GET', '/admin/overview', 'admin', () => ({
      stats: one(`SELECT (SELECT count(*) FROM users WHERE role='member') members,(SELECT count(*) FROM users WHERE role='member' AND created_at>?) week,(SELECT count(*) FROM clips WHERE state<>'empty') clips,(SELECT coalesce(sum(views),0) FROM clips) views,(SELECT count(*) FROM likes) likes`, Date.now() - 7 * 864e5),
      notices: all('SELECT * FROM notices ORDER BY id DESC LIMIT 100').map(n => ({ ...n, body: JSON.parse(n.body) })), unread: one('SELECT count(*) n FROM notices WHERE read=0').n, maxMB: MAX_VIDEO / MB, usedMB: this.used() / MB, totalMB: MAX_TOTAL / MB }));
    on('POST', '/admin/notices/read', 'admin', () => { run('UPDATE notices SET read=1 WHERE read=0'); return { ok: true }; });
    on('GET', '/admin/clips', 'admin', () => all(`SELECT ${COLS} FROM clips c WHERE state<>'empty' ORDER BY c.sort,c.id`));
    const meta = b => [text(b.title, 100, 'ชื่อคลิป', 1), text(b.description, 1000, 'คำบรรยาย'), text(b.category, 40, 'หมวด'), b.status === 'hidden' ? 'hidden' : 'published'];
    on('POST', '/admin/clips', 'admin', async ({ b }) => {
      const m = meta(b); // เก็บกวาดไฟล์ที่อัพโหลดค้างไว้เกินหนึ่งวัน
      for (const x of all('SELECT name FROM uploads WHERE created_at<?', Date.now() - 864e5)) { await this.removeFile(x.name); run('DELETE FROM uploads WHERE name=?', x.name); }
      run("DELETE FROM clips WHERE state='empty' AND created_at<?", Date.now() - 864e5);
      return { id: one('INSERT INTO clips(title,description,category,status,sort,created_at) VALUES(?,?,?,?,(SELECT coalesce(max(sort),0)+1 FROM clips),?) RETURNING id', ...m, Date.now()).id };
    });
    on('PATCH', '/admin/clips/:id', 'admin', ({ id, b }) => { clip(id); run('UPDATE clips SET title=?,description=?,category=?,status=?,sample=0 WHERE id=?', ...meta(b), id); this.push('clips'); return { ok: true }; });
    // วิดีโอส่งมาเป็นท่อน: ?at=ตำแหน่ง&size=ขนาดทั้งไฟล์&name=ชื่อที่ได้จากท่อนแรก
    on('PUT', '/admin/clips/:id/video', 'admin', async ({ id, b, url }) => {
      clip(id); const at = Number(url.searchParams.get('at')), size = Number(url.searchParams.get('size')); let name = url.searchParams.get('name');
      if (!Number.isSafeInteger(at) || !Number.isSafeInteger(size) || at < 0 || at % PART || !b.byteLength || at + b.byteLength > size || (at + b.byteLength < size && b.byteLength % PART)) throw fail(400, 'ข้อมูลไฟล์ไม่ถูกต้อง');
      if (at === 0) {
        if (size > MAX_VIDEO) throw fail(413, `ไฟล์ใหญ่เกิน ${MAX_VIDEO / MB} MB`);
        if (this.used() + size > MAX_TOTAL) throw fail(507, 'พื้นที่เก็บคลิปเต็มแล้ว ลบคลิปเก่าก่อนแล้วลองใหม่');
        const ext = kind(b); if (!['mp4', 'mov', 'webm'].includes(ext)) throw fail(415, 'รองรับเฉพาะไฟล์ MP4, MOV และ WebM');
        name = A.randomName() + '.' + ext; run('INSERT INTO uploads VALUES(?,?,?,?)', name, id, size, Date.now());
      } else { const up = one('SELECT * FROM uploads WHERE name=? AND clip_id=?', name, id); if (!up || up.size !== size) throw fail(400, 'การอัพโหลดนี้หมดอายุ กรุณาเริ่มใหม่'); }
      await this.box(name).write(at, b); return { name };
    });
    on('PUT', '/admin/clips/:id/poster', 'admin', async ({ id, b }) => {
      clip(id); const ext = kind(b); if (!['jpg', 'png', 'webp'].includes(ext)) throw fail(415, 'รองรับเฉพาะรูป JPG, PNG และ WebP'); if (b.byteLength > 8 * MB) throw fail(413, 'รูปใหญ่เกิน 8 MB');
      const f = A.randomName() + '.' + ext; await this.box(f).write(0, b); const old = one('SELECT poster FROM clips WHERE id=?', id)?.poster;
      run('UPDATE clips SET poster=? WHERE id=?', `${f}?s=${b.byteLength}`, id); await this.removeFile(old); this.push('clips'); return { ok: true };
    });
    on('POST', '/admin/clips/:id/finish', 'admin', async ({ id, b }) => {
      const up = one('SELECT * FROM uploads WHERE name=? AND clip_id=?', String(b.name || ''), id); if (!up) throw fail(400, 'ไม่พบไฟล์ที่อัพโหลด');
      if (await this.box(up.name).size() !== up.size) throw fail(400, 'ไฟล์มาไม่ครบ กรุณาอัพโหลดใหม่');
      const old = clip(id); run('DELETE FROM uploads WHERE name=?', up.name);
      run("UPDATE clips SET file=?,size=?,state='ready',sample=0,poster=NULL WHERE id=?", `${up.name}?s=${up.size}`, up.size, id);
      await this.removeFile(old.file); await this.removeFile(old.poster); this.push('clips'); return { ok: true };
    });
    on('DELETE', '/admin/clips/:id', 'admin', async ({ id }) => {
      const c = clip(id), ups = all('SELECT name FROM uploads WHERE clip_id=?', id); run('DELETE FROM uploads WHERE clip_id=?', id); run('DELETE FROM clips WHERE id=?', id); this.push('clips');
      for (const f of [c.file, c.poster, ...ups.map(x => x.name)]) await this.removeFile(f); return { ok: true };
    });
    on('POST', '/admin/clips/order', 'admin', ({ b }) => {
      if (!Array.isArray(b.ids) || b.ids.length > 5000 || !b.ids.every(Number.isInteger)) throw fail(400, 'ลำดับไม่ถูกต้อง');
      this.ctx.storage.transactionSync(() => b.ids.forEach((id, i) => run('UPDATE clips SET sort=? WHERE id=? AND sort<>?', i + 1, id, i + 1))); this.push('clips'); return { ok: true };
    });
    const members = () => all("SELECT id,name,email,phone,status,created_at,last_seen FROM users WHERE role='member' ORDER BY id DESC").map(m => ({ ...m, code: memberCode(m.id) }));
    on('GET', '/admin/members', 'admin', members);
    on('PATCH', '/admin/members/:id', 'admin', ({ id, b }) => { member(id); const s = b.status === 'suspended' ? 'suspended' : 'active'; run('UPDATE users SET status=? WHERE id=?', s, id); if (s === 'suspended') run('DELETE FROM sessions WHERE user_id=?', id); return { status: s }; });
    on('POST', '/admin/members/:id/reset', 'admin', ({ id }) => { member(id); const p = A.tempPass(); run('UPDATE users SET pass=?,must_change=1 WHERE id=?', A.hashPass(p), id); run('DELETE FROM sessions WHERE user_id=?', id); return { password: p }; });
    on('DELETE', '/admin/members/:id', 'admin', ({ id }) => { member(id); drop(id); return { ok: true }; });
    on('GET', '/admin/members.csv', 'admin', () => {
      const q = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
      return new Response('\ufeff' + [['รหัสสมาชิก', 'ชื่อ', 'เบอร์โทร', 'อีเมล', 'สถานะ', 'วันที่สมัคร'], ...members().map(m => [m.code, m.name, m.phone, m.email, m.status === 'active' ? 'ใช้งาน' : 'ระงับ', thai(m.created_at)])].map(r => r.map(q).join(',')).join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="members.csv"', 'cache-control': 'no-store' } });
    });
    const mask = () => { const n = this.setting('notify'); return { telegramToken: '', telegramChat: n.telegramChat, hasTelegram: !!n.telegramToken }; };
    on('GET', '/admin/settings', 'admin', () => ({ app: this.setting('app'), notify: mask() }));
    on('PUT', '/admin/settings', 'admin', ({ b }) => {
      if (b.app) {
        const cats = [...new Set((Array.isArray(b.app.categories) ? b.app.categories : []).map(c => text(c, 40, 'หมวด')).filter(Boolean))].slice(0, 30);
        this.put('app', { name: text(b.app.name, 40, 'ชื่อแอพ', 1), tagline: text(b.app.tagline, 120, 'คำโปรย'), about: text(b.app.about, 1500, 'เกี่ยวกับ'), contact: text(b.app.contact, 200, 'ช่องทางติดต่อ'), categories: cats, comments: !!b.app.comments }); this.push('clips');
      }
      if (b.notify) { const o = this.setting('notify'), n = b.notify; this.put('notify', { telegramToken: n.clearTelegram ? '' : text(n.telegramToken, 300, 'Token').replace(/\s/g, '') || o.telegramToken, telegramChat: text(n.telegramChat, 100, 'Chat ID') }); }
      return { app: this.setting('app'), notify: mask() };
    });
    on('POST', '/admin/settings/test', 'admin', async () => { const r = await this.deliver(`${this.setting('app').name}: ทดสอบการแจ้งเตือน\n\nถ้าเห็นข้อความนี้ แปลว่าการแจ้งเตือนพร้อมใช้งานแล้ว`); if (r === null) throw fail(400, 'ยังไม่ได้ตั้งค่า Telegram'); return { telegram: r }; });
  }
}
const COLS = `c.id,c.title,c.description,c.category,c.file,c.poster,c.status,c.state,c.sort,c.views,c.sample,c.created_at,(SELECT count(*) FROM likes WHERE clip_id=c.id) likes,(SELECT count(*) FROM comments WHERE clip_id=c.id) comments`;
const LIVE = "c.status='published' AND c.state='ready'";
