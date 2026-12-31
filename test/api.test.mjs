import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http'; import net from 'node:net'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jon-')), PORT = 4100 + (process.pid % 800), BASE = `http://127.0.0.1:${PORT}`;
let srv, log = '', tg = [], mails = [], tgS, smtp;
const client = () => { let ck = ''; return async (m, p, b, h = {}) => { const raw = Buffer.isBuffer(b), r = await fetch(BASE + p, { method: m, headers: { 'x-jon': '1', ...(ck && { cookie: ck }), ...h }, body: b && (raw ? b : JSON.stringify(b)) }); const s = r.headers.get('set-cookie'); if (s) ck = s.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t, h: r.headers }; }; };
const until = async (f, ms = 15000) => { const e = Date.now() + ms; while (Date.now() < e) { const v = await f(); if (v) return v; await new Promise(r => setTimeout(r, 80)); } throw new Error('หมดเวลารอ\n' + log); };
before(async () => {
  tgS = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; tg.push({ url: q.url, ...JSON.parse(b) }); r.end('{"ok":true}'); }).listen(0);
  smtp = net.createServer(s => { let data = false, buf = ''; s.on('error', () => {}); s.write('220 x\r\n'); s.on('data', d => { buf += d; if (data) { if (buf.includes('\r\n.\r\n')) { mails.push(buf); data = false; buf = ''; s.write('250 ok\r\n'); } return; } for (const l of buf.split('\r\n').slice(0, -1)) { if (/^EHLO/.test(l)) s.write('250-x\r\n250 AUTH PLAIN\r\n'); else if (/^AUTH/.test(l)) s.write('235 ok\r\n'); else if (/^DATA/.test(l)) { data = true; s.write('354 go\r\n'); } else s.write('250 ok\r\n'); } buf = ''; }); }).listen(0);
  srv = spawn('node', ['server.js'], { cwd: ROOT, env: { ...process.env, PORT, DATA_DIR: dir, ADMIN_EMAIL: 'boss@example.com', ADMIN_PASSWORD: 'boss-secret-1', TELEGRAM_API: `http://127.0.0.1:${tgS.address().port}`, SMTP_INSECURE: '1' } });
  srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
  await until(() => fetch(BASE + '/healthz').then(r => r.ok, () => false));
});
after(() => { srv.kill(); tgS.close(); smtp.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const admin = client(), ann = client(), guest = client();
const vid = (args) => { const f = path.join(dir, 't' + Math.random() + args.at(-1)); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=180x320:d=1:r=10', ...args.slice(0, -1), f]); return fs.readFileSync(f); };

test('ผู้ชมทั่วไปดูได้ แต่ทำอะไรของแอดมินไม่ได้', async () => {
  const b = await guest('GET', '/api/boot'); assert.equal(b.j.user, null); assert.equal(b.j.clips.length, 5); assert.equal(b.j.clips[0].category, 'วัยเด็ก');
  for (const [m, p] of [['GET', '/api/admin/overview'], ['POST', '/api/admin/clips'], ['PUT', '/api/admin/clips/1/video'], ['DELETE', '/api/admin/clips/1'], ['GET', '/api/admin/members'], ['GET', '/api/admin/members.csv'], ['PUT', '/api/admin/settings']]) assert.equal((await guest(m, p, m === 'GET' ? undefined : {})).s, 401, p);
  assert.equal((await guest('POST', '/api/clips/1/like', { on: true })).s, 401);
  const v = await fetch(`${BASE}/media/${b.j.clips[0].file}`, { headers: { range: 'bytes=0-99' } }); assert.equal(v.status, 206); assert.equal((await v.arrayBuffer()).byteLength, 100);
  assert.equal((await guest('GET', '/media/..%2fjon.db')).s, 404); assert.equal((await guest('GET', '/.env')).s, 404); assert.equal((await guest('GET', '/server.js')).s, 404);
});
test('แอดมินเข้าได้ และตั้งค่าแจ้งเตือน', async () => {
  assert.equal((await admin('POST', '/api/login', { identity: 'boss@example.com', password: 'wrong' })).s, 401);
  const r = await admin('POST', '/api/login', { identity: 'BOSS@example.com', password: 'boss-secret-1' }); assert.equal(r.j.user.role, 'admin'); assert.match(r.h.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  const s = await admin('PUT', '/api/admin/settings', { notify: { telegramToken: 'T0K', telegramChat: '42', smtpHost: '127.0.0.1', smtpPort: smtp.address().port, smtpUser: 'boss@example.com', smtpPass: 'app-pass-xyz' } }); assert.equal(s.j.notify.hasTelegram, true); assert.ok(!s.t.includes('T0K') && !s.t.includes('app-pass'));
  assert.deepEqual((await admin('POST', '/api/admin/settings/test', {})).j, { telegram: 'ok', email: 'ok' });
});
test('สมัครแล้วแอดมินได้ชื่อ เบอร์ อีเมล ทันทีทุกช่องทาง และไม่มีรหัสผ่านหลุดไปไหน', async () => {
  const token = (await fetch(BASE + '/api/login', { method: 'POST', headers: { 'x-jon': '1' }, body: JSON.stringify({ identity: 'boss@example.com', password: 'boss-secret-1' }) })).headers.get('set-cookie').split(';')[0];
  const read = async h => { const r = await fetch(BASE + '/api/events', { headers: h }), o = { t: '' }; (async () => { try { for await (const c of r.body) o.t += Buffer.from(c); } catch {} })(); return o; }, a = await read({ cookie: token }), g = await read({});
  assert.equal((await ann('POST', '/api/signup', { name: 'แอน', phone: '081-234-5678', password: 'ann-secret-9' })).s, 400);
  assert.equal((await ann('POST', '/api/signup', { name: 'แอน', password: 'ann-secret-9', consent: true })).s, 400);
  assert.equal((await ann('POST', '/api/signup', { name: 'แอน', phone: '0812345678', password: 'short', consent: true })).s, 400);
  const r = await ann('POST', '/api/signup', { name: 'แอน', phone: '081-234-5678', email: 'Ann@Example.com', password: 'ann-secret-9', consent: true, role: 'admin' }); assert.equal(r.s, 200); assert.equal(r.j.user.role, 'member');
  await until(() => a.t.includes('event: notice')); assert.ok(a.t.includes('0812345678') && a.t.includes('ann@example.com')); assert.ok(!g.t.includes('0812345678'));
  await until(() => tg.length === 2 && mails.length === 2); assert.match(tg[1].text, /เบอร์โทร: 0812345678\nอีเมล: ann@example.com\nรหัสสมาชิก: JON-0002/); assert.equal(tg[1].chat_id, '42');
  const o = await admin('GET', '/api/admin/overview'); assert.equal(o.j.unread, 1); assert.equal(o.j.stats.members, 1);
  const everything = [a.t, JSON.stringify(tg), mails.join(), Buffer.from(mails[1].split('\r\n\r\n').slice(1).join('').replace(/\s/g, ''), 'base64').toString(), o.t, (await admin('GET', '/api/admin/members')).t, log, fs.readFileSync(path.join(dir, 'jon.db'), 'latin1'), fs.readFileSync(path.join(dir, 'jon.db-wal'), 'latin1')].join(); assert.ok(!everything.includes('ann-secret-9'));
});
test('เข้าด้วยเบอร์หรืออีเมลก็ได้ และกันบัญชีซ้ำ', async () => {
  for (const identity of ['+66 81 234 5678', 'ann@example.com']) assert.equal((await client()('POST', '/api/login', { identity, password: 'ann-secret-9' })).s, 200, identity);
  assert.equal((await client()('POST', '/api/signup', { name: 'x', phone: '0812345678', password: 'whatever-1', consent: true })).s, 409);
  assert.equal((await client()('POST', '/api/signup', { name: 'x', email: 'boss@example.com', password: 'whatever-1', consent: true })).s, 409);
});
test('สมาชิกทำเรื่องของแอดมินไม่ได้ และกันคำสั่งข้ามเว็บ', async () => {
  assert.equal((await ann('POST', '/api/admin/clips', { title: 'x' })).s, 403); assert.equal((await ann('PUT', '/api/admin/clips/1/video', Buffer.from('x'))).s, 403); assert.equal((await ann('GET', '/api/admin/members')).s, 403);
  assert.equal((await ann('POST', '/api/clips/1/like', { on: true }, { 'x-jon': '' })).s, 403);
});
test('ถูกใจ บันทึก ความคิดเห็น', async () => {
  assert.equal((await ann('POST', '/api/clips/1/like', { on: true })).j.likes, 1); assert.equal((await ann('POST', '/api/clips/1/like', { on: true })).j.likes, 1); await ann('POST', '/api/clips/1/save', { on: true });
  const c = (await ann('GET', '/api/clips')).j[0]; assert.ok(c.liked && c.saved);
  const m = (await ann('POST', '/api/clips/1/comments', { body: '<b>คิดถึงบ้าน</b>' })).j; assert.equal(m.name, 'แอน'); assert.equal((await guest('GET', '/api/clips/1/comments')).j.length, 1);
  assert.equal((await admin('DELETE', '/api/comments/' + m.id)).s, 200);
});
test('อัพโหลด แปลงไฟล์ iPhone แก้ไข ซ่อน จัดลำดับ ลบ', async () => {
  const up = async (buf, title) => { const { id } = (await admin('POST', '/api/admin/clips', { title, category: 'ความรัก' })).j; const r = await admin('PUT', `/api/admin/clips/${id}/video`, buf); if (r.s !== 200) return r; await admin('POST', `/api/admin/clips/${id}/finish`, {}); return { id }; };
  assert.equal((await up(Buffer.from('<html>ไม่ใช่วิดีโอเลยนะ</html>'), 'ปลอม')).s, 415); assert.equal((await guest('GET', '/api/clips')).j.length, 5);
  const { id } = await up(vid(['-c:v', 'mpeg4', '.mov']), 'จาก iPhone'); const c = await until(async () => (await guest('GET', '/api/clips')).j.find(c => c.id === id));
  assert.match(c.file, /\.mp4$/); assert.ok(c.poster); assert.equal((await fetch(`${BASE}/media/${c.file}`)).status, 200);
  const files = fs.readdirSync(path.join(dir, 'media')); assert.ok(!files.some(f => f.endsWith('.mov') || f.startsWith('.up')));
  await admin('PATCH', '/api/admin/clips/' + id, { title: 'ชื่อใหม่', category: 'วัยเด็ก', status: 'hidden' }); assert.ok(!(await guest('GET', '/api/clips')).j.some(c => c.id === id)); assert.equal((await guest('GET', `/api/clips/${id}/comments`)).s, 404);
  await admin('PATCH', '/api/admin/clips/' + id, { title: 'ชื่อใหม่', status: 'published' }); const ids = (await admin('GET', '/api/admin/clips')).j.map(c => c.id); await admin('POST', '/api/admin/clips/order', { ids: [id, ...ids.filter(x => x !== id)] }); assert.equal((await guest('GET', '/api/clips')).j[0].title, 'ชื่อใหม่');
  assert.equal((await admin('DELETE', '/api/admin/clips/' + id)).s, 200); await until(() => !fs.existsSync(path.join(dir, 'media', c.file)));
});
test('ลืมรหัส: แอดมินออกรหัสชั่วคราว รหัสเดิมและเซสชันเดิมใช้ไม่ได้', async () => {
  await guest('POST', '/api/forgot', { identity: '0812345678' }); const n = (await admin('GET', '/api/admin/overview')).j.notices[0]; assert.equal(n.type, 'reset');
  const { password } = (await admin('POST', `/api/admin/members/${n.user_id}/reset`, {})).j; assert.equal((await ann('POST', '/api/clips/1/like', { on: true })).s, 401);
  assert.equal((await ann('POST', '/api/login', { identity: '0812345678', password: 'ann-secret-9' })).s, 401); const r = await ann('POST', '/api/login', { identity: '0812345678', password }); assert.equal(r.j.user.must_change, true);
  assert.equal((await ann('POST', '/api/me/password', { current: password, password: 'ann-new-pass' })).s, 200); assert.equal((await ann('GET', '/api/boot')).j.user.must_change, false);
});
test('ระงับ ส่งออก CSV และลบบัญชี', async () => {
  const m = (await admin('GET', '/api/admin/members')).j[0]; await admin('PATCH', '/api/admin/members/' + m.id, { status: 'suspended' }); assert.equal((await ann('POST', '/api/login', { identity: '0812345678', password: 'ann-new-pass' })).s, 403);
  await admin('PATCH', '/api/admin/members/' + m.id, { status: 'active' }); assert.match((await admin('GET', '/api/admin/members.csv')).t, /JON-0002","แอน","0812345678/);
  await ann('POST', '/api/login', { identity: '0812345678', password: 'ann-new-pass' }); assert.equal((await ann('DELETE', '/api/me', { password: 'x' })).s, 403); assert.equal((await ann('DELETE', '/api/me', { password: 'ann-new-pass' })).s, 200);
  assert.equal((await admin('GET', '/api/admin/members')).j.length, 0); assert.ok(!(await admin('GET', '/api/admin/overview')).t.includes('0812345678'));
});
test('จำกัดการเดารหัส', async () => { const x = client(); let s; for (let i = 0; i < 9; i++) s = (await x('POST', '/api/login', { identity: 'boss@example.com', password: 'guess' + i })).s; assert.equal(s, 429); });
