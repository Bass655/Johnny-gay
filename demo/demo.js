// หน้าทดลอง: จำลองเซิร์ฟเวอร์ไว้ในหน่วยความจำของหน้าเว็บ ทุกอย่างหายเมื่อปิดหน้า
{
const now = Date.now(), H = 36e5, bus = new EventTarget(), bad = (m, status = 400) => Object.assign(new Error(m), { status });
const app = { name: 'นายจอน', tagline: 'เรื่องเล็กๆ ของชีวิตคนคนหนึ่ง', about: 'อนิเมชั่นสั้นที่เล่าชีวิตของนายจอนทีละช่วง ตั้งแต่วันที่วิ่งไล่ว่าว จนถึงวันที่นั่งตกปลาโดยไม่รีบไปไหน', contact: '', categories: ['วัยเด็ก', 'วัยเรียน', 'เข้าเมือง', 'ความรัก', 'บั้นปลาย'], comments: true };
const notify = { telegramToken: '', telegramChat: '', smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpUser: '', smtpPass: '', emailTo: '', hasTelegram: false, hasSmtp: false };
let clips = [['kite', 'ว่าวตัวแรก', 'วัยเด็ก', 'ว่าวตัวนี้พ่อทำให้จากไม้ไผ่กับกระดาษแก้ว จอนวิ่งจนรองเท้าขาดไปหนึ่งข้าง'], ['bike', 'สิบสองกิโลเมตร', 'วัยเรียน', 'ทางไปโรงเรียนผ่านทุ่งนา ต้นตาล และพระอาทิตย์ดวงเดิมที่ขึ้นตรงเวลากว่าจอนเสมอ'], ['train', 'ตั๋วเที่ยวเดียว', 'เข้าเมือง', 'แม่ใส่ข้าวเหนียวมาให้ในกระเป๋า จอนไม่กล้าเปิดกิน กลัวว่ากลิ่นจะทำให้อยากกลับบ้าน'], ['rain', 'ร่มคันเดียว', 'ความรัก', 'ป้ายรถเมล์ถึงหน้าหอเดินห้านาที คืนนั้นใช้เวลาไปครึ่งชั่วโมง'], ['pier', 'พรุ่งนี้มากันใหม่', 'บั้นปลาย', 'เจ้าถั่วไม่เคยบ่นเรื่องปลา มันแค่ชอบที่มีคนนั่งข้างๆ']]
  .map(([f, title, category, description], i) => ({ id: i + 1, title, category, description, file: f + '.mp4', poster: f + '.jpg', status: 'published', state: 'ready', sample: 1, views: 0, likes: 0, comments: 0, liked: 0, saved: 0 }));
// ในแอพ Android เก็บคลิปตัวอย่างไว้ในหน่วยความจำ จะได้เลื่อนตำแหน่งได้แน่นอน
const ready = window.JonApp && Promise.all(clips.map(async c => { try { c.file = URL.createObjectURL(new Blob([await (await fetch('media/' + c.file)).arrayBuffer()], { type: 'video/mp4' })); } catch {} }));
let me = null, nid = 10, talk = {}, notices = [], users = [{ id: 1, role: 'admin', name: 'แอดมิน', email: 'admin@example.com', phone: null, code: 'JON-0001', status: 'active' }];
const fire = (t, d = {}) => setTimeout(() => bus.dispatchEvent(new MessageEvent(t, { data: JSON.stringify(d) })), 60);
const pub = u => u && (({ pass, ...r }) => r)(u), live = () => structuredClone(clips.filter(c => c.status === 'published' && c.state === 'ready'));
const tell = (type, u) => { const n = { id: ++nid, type, user_id: u.id, body: { name: u.name, email: u.email, phone: u.phone, code: u.code }, read: 0, created_at: Date.now() }; notices.unshift(n); if (me?.role === 'admin') fire('notice', n); };
const join = b => { const id = users.length ? Math.max(...users.map(u => u.id)) + 1 : 2, u = { id, role: 'member', name: b.name.trim(), phone: b.phone?.replace(/[\s-]/g, '') || null, email: b.email?.trim().toLowerCase() || null, pass: b.password, code: 'JON-' + String(id).padStart(4, '0'), status: 'active', created_at: Date.now(), last_seen: Date.now() }; users.push(u); tell('signup', u); return u; };
const who = v => { v = String(v || '').trim().toLowerCase(); return users.find(u => u.email === v || (u.phone && u.phone === v.replace(/[\s-]/g, ''))); };
async function call(m, p, b = {}) {
  await ready; await new Promise(r => setTimeout(r, 90)); const id = +(p.match(/\/(\d+)/)?.[1] || 0), k = m + ' ' + p.replace(/\d+/, '#'), c = clips.find(c => c.id === id), u = users.find(u => u.id === id), ok = { ok: true };
  switch (k) {
    case 'GET /boot': return { app: { ...app }, user: pub(me), clips: live() };
    case 'GET /clips': return live();
    case 'POST /signup': if (!b.name?.trim()) throw bad('กรุณากรอกชื่อ'); if (!b.phone && !b.email) throw bad('กรุณากรอกอีเมลหรือเบอร์โทรอย่างน้อยหนึ่งอย่าง'); if (b.phone && !/^\+?\d{9,14}$/.test(b.phone.replace(/[\s-]/g, ''))) throw bad('รูปแบบเบอร์โทรไม่ถูกต้อง'); if (b.email && !/^\S+@\S+\.\S+$/.test(b.email)) throw bad('รูปแบบอีเมลไม่ถูกต้อง'); if ((b.password || '').length < 8) throw bad('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร'); if (!b.consent) throw bad('กรุณายอมรับนโยบายความเป็นส่วนตัวก่อนสมัคร'); if (who(b.phone) || who(b.email)) throw bad('เบอร์หรืออีเมลนี้มีบัญชีอยู่แล้ว'); me = join(b); return { user: pub(me), clips: live() };
    case 'POST /login': { const x = who(b.identity); if (!x || x.role === 'admin' || x.pass !== b.password) throw bad('ในหน้าทดลอง เข้าได้เฉพาะบัญชีที่เพิ่งสมัครในหน้านี้ ถ้าอยากลองแอดมินให้กดปุ่มด้านบน'); if (x.status !== 'active') throw bad('บัญชีนี้ถูกระงับ กรุณาติดต่อแอดมิน'); me = x; return { user: pub(me), clips: live() }; }
    case 'POST /logout': me = null; return ok;
    case 'POST /forgot': { const x = who(b.identity); if (x?.role === 'member') tell('reset', x); return ok; }
    case 'POST /clips/#/view': if (c) c.views++; return ok;
    case 'POST /clips/#/like': if (!!c.liked !== b.on) c.likes += b.on ? 1 : -1; c.liked = b.on; return { on: b.on, likes: c.likes };
    case 'POST /clips/#/save': c.saved = b.on; return { on: b.on, likes: c.likes };
    case 'GET /clips/#/comments': return talk[id] || [];
    case 'POST /clips/#/comments': { if (!b.body?.trim()) throw bad('กรุณากรอกความคิดเห็น'); const x = { id: ++nid, body: b.body.trim(), created_at: Date.now(), user_id: me.id, name: me.name, role: me.role }; (talk[id] ||= []).unshift(x); c.comments++; return x; }
    case 'DELETE /comments/#': for (const q in talk) { const n = talk[q].length; talk[q] = talk[q].filter(x => x.id !== id); if (talk[q].length < n) clips.find(c => c.id == q).comments--; } return ok;
    case 'PATCH /me': if (!b.name?.trim()) throw bad('กรุณากรอกชื่อ'); if (!b.phone && !b.email) throw bad('กรุณากรอกอีเมลหรือเบอร์โทรอย่างน้อยหนึ่งอย่าง'); Object.assign(me, { name: b.name.trim(), phone: b.phone || null, email: b.email || null }); return pub(me);
    case 'POST /me/password': if (me.role === 'admin') throw bad('บัญชีแอดมินทดลองไม่มีรหัสผ่าน'); if (b.current !== me.pass) throw bad('รหัสผ่านปัจจุบันไม่ถูกต้อง'); if (b.password.length < 8) throw bad('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร'); me.pass = b.password; me.must_change = false; return ok;
    case 'DELETE /me': if (b.password !== me.pass) throw bad('รหัสผ่านไม่ถูกต้อง'); notices = notices.filter(n => n.user_id !== me.id); users = users.filter(x => x !== me); me = null; return ok;
    case 'GET /admin/overview': { const l = users.filter(u => u.role === 'member'), sum = f => clips.reduce((a, c) => a + c[f], 0); return { stats: { members: l.length, week: l.length, clips: clips.length, views: sum('views'), likes: sum('likes') }, notices: structuredClone(notices), unread: notices.filter(n => !n.read).length, convert: true, maxMB: 500 }; }
    case 'POST /admin/notices/read': notices.forEach(n => n.read = 1); return ok;
    case 'GET /admin/clips': return structuredClone(clips.filter(c => c.state !== 'empty'));
    case 'POST /admin/clips': { const x = { id: ++nid, ...b, file: '', poster: '', state: 'empty', views: 0, likes: 0, comments: 0 }; clips.push(x); return { id: x.id }; }
    case 'PATCH /admin/clips/#': Object.assign(c, { title: b.title, description: b.description, category: b.category, status: b.status, sample: 0 }); fire('clips'); return ok;
    case 'POST /admin/clips/#/finish': c.state = 'ready'; fire('clips'); return ok;
    case 'DELETE /admin/clips/#': clips = clips.filter(x => x !== c); fire('clips'); return ok;
    case 'POST /admin/clips/order': clips.sort((x, y) => b.ids.indexOf(x.id) - b.ids.indexOf(y.id)); fire('clips'); return ok;
    case 'GET /admin/members': return users.filter(u => u.role === 'member').map(pub).reverse();
    case 'PATCH /admin/members/#': u.status = b.status; return ok;
    case 'POST /admin/members/#/reset': u.pass = 'jon' + Math.random().toString(36).slice(2, 9); u.must_change = true; return { password: u.pass };
    case 'DELETE /admin/members/#': users = users.filter(x => x !== u); notices = notices.filter(n => n.user_id !== id); return ok;
    case 'GET /admin/settings': return { app: { ...app }, notify };
    case 'PUT /admin/settings': if (b.app) Object.assign(app, b.app, { categories: b.app.categories.map(s => s.trim()).filter(Boolean) }), fire('clips'); if (b.notify) throw bad('หน้าทดลองส่งแจ้งเตือนออกไปนอกหน้านี้ไม่ได้ ใช้ได้ในแอพจริง'); return { app: { ...app }, notify };
    case 'POST /admin/settings/test': throw bad('หน้าทดลองส่งแจ้งเตือนออกไปนอกหน้านี้ไม่ได้ ใช้ได้ในแอพจริง');
  }
  throw bad('ไม่มีในหน้าทดลอง');
}
window.DEMO = { call, events: () => ({ addEventListener: (t, f) => { bus['on_' + t] && bus.removeEventListener(t, bus['on_' + t]); bus.addEventListener(t, bus['on_' + t] = f); }, close() {} }),
  put: async (p, f, prog) => { for (let i = 1; i <= 10; i++) { await new Promise(r => setTimeout(r, 50)); prog(i / 10); } const c = clips.find(c => c.id === +p.match(/\d+/)[0]), url = URL.createObjectURL(f); if (p.endsWith('video')) { c.file = url; c.poster = ''; c.sample = 0; } else c.poster = url; return { ok: true }; } };
if (window.JonApp) { const b = document.createElement('button'); b.textContent = 'ใส่ลิงก์แอพจริง'; b.className = 'lnk'; b.onclick = () => window.JonApp.link(); document.getElementById('demo').append(b); }
const names = ['มะลิ ใจดี', 'ก้อง ภูผา', 'ฝน ริมน้ำ', 'ต้น สายลม']; let k = 0;
document.getElementById('demo').addEventListener('click', e => {
  const v = e.target.dataset.demo; if (!v) return;
  if (v === 'admin') { me = users[0]; }
  if (v === 'guest') me = null;
  if (v === 'join') { join({ name: names[k++ % 4], phone: '081555' + String(1000 + k), email: `viewer${k}@example.com`, password: 'x' }); return; }
  for (const b of document.querySelectorAll('[data-demo]')) b.hidden = (b.dataset.demo === 'admin') === (me?.role === 'admin');
  dispatchEvent(new Event('jon:session')); location.hash = v === 'admin' ? 'admin' : 'feed';
});
}
