export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const I = {
  home: '<path d="M4 11 12 4l8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.500a.5.5 0 0 1-.5-.5z"/>', explore: '<circle cx="12" cy="12" r="8.500"/><path d="m15.500 8.500-2 5-5 2 2-5z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20c.7-4 3.800-6 7.500-6s6.800 2 7.500 6"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  admin: '<path d="M12 3.500 19 6v5.500c0 4.300-2.900 7.400-7 9-4.100-1.600-7-4.700-7-9V6z"/><path d="m9 12 2.200 2.200L15.200 10"/>', heart: '<path d="M12 20S3.500 15.200 3.500 9.200A4.600 4.600 0 0 1 12 6.700a4.600 4.600 0 0 1 8.500 2.500C20.500 15.200 12 20 12 20z"/>',
  chat: '<path d="M12 4.500c4.700 0 8.500 3.100 8.500 7s-3.800 7-8.500 7c-1 0-2-.1-2.900-.4L4.500 20l1.300-3.600c-1.400-1.200-2.300-3-2.300-4.900 0-3.900 3.800-7 8.500-7z"/>', save: '<path d="M6.500 4h11v16L12 15.800 6.500 20z"/>',
  share: '<path d="M13 5.500 20 12l-7 6.500V14.500c-4.500 0-7 1.200-9 4 .4-5 3.500-8.600 9-9z"/>', on: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>', off: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', play: '<path d="M7 4.500v15l13-7.500z"/>', up: '<path d="m6 14.500 6-6 6 6"/>', down: '<path d="m6 9.500 6 6 6-6"/>', next: '<path d="m9.500 6 6 6-6 6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>', trash: '<path d="M4.500 7h15M9 7V4.500h6V7M6.500 7l1 13h9l1-13"/>', eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>',
  shut: '<path d="M4 4l16 16M9.500 5.800A9 9 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a17 17 0 0 1-3 3.700M6 8a16 16 0 0 0-3.500 4S6 18.500 12 18.500a9 9 0 0 0 4-.9"/>', upload: '<path d="M12 16V4.500M7 9l5-5 5 5M4.500 15v4.500h15V15"/>', key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.500-8.500M16 7l3 3"/>', ban: '<circle cx="12" cy="12" r="8.500"/><path d="m6 6 12 12"/>', bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4"/>',
};
export const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

const mem = {};
export const store = {
  get(k, d) { try { const v = localStorage.getItem('jon.' + k); return v ? JSON.parse(v) : mem[k] ?? d; } catch { return mem[k] ?? d; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem('jon.' + k, JSON.stringify(v)); } catch {} },
};
export const S = { app: {}, user: null, clips: [], unread: 0 };
export const DEF = { theme: 'auto', accent: 'wine', size: 'm', calm: false, autoplay: true, next: false, sound: true, speed: 1, order: 'story', captions: true, fit: 'cover', saver: false };
export const prefs = { ...DEF, ...store.get('prefs', {}) };
const dark = matchMedia('(prefers-color-scheme:dark)');
export function applyPrefs() {
  const r = document.documentElement, host = r.dataset.theme;
  r.dataset.mode = prefs.theme === 'auto' ? host || (dark.matches ? 'dark' : 'light') : prefs.theme;
  r.dataset.accent = prefs.accent; r.dataset.size = prefs.size; r.classList.toggle('calm', prefs.calm);
  $('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(r).getPropertyValue('--bg').trim());
  window.JonApp?.bars(getComputedStyle(r).getPropertyValue('--bg').trim());
}
dark.addEventListener('change', applyPrefs);
new MutationObserver(applyPrefs).observe(document.documentElement, { attributeFilter: ['data-theme'] });
export function setPref(k, v) { prefs[k] = v; store.set('prefs', prefs); applyPrefs(); }

export async function api(method, path, body) {
  if (window.DEMO) return window.DEMO.call(method, path, body);
  let r;
  try { r = await fetch('/api' + path, { method, headers: { 'x-jon': '1', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); } catch { throw new Error('เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่'); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(j?.error || 'ระบบขัดข้อง กรุณาลองใหม่'), { status: r.status });
  return j;
}
function put1(path, file, progress = () => {}) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('PUT', '/api' + path); x.setRequestHeader('x-jon', '1');
    x.upload.onprogress = e => progress(e.loaded / e.total);
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {} x.status < 300 ? ok(j) : no(Object.assign(new Error(j.error || 'อัพโหลดไม่สำเร็จ'), { status: x.status })); };
    x.onerror = () => no(new Error('การเชื่อมต่อหลุดระหว่างอัพโหลด'));
    x.send(file);
  });
}
export const putFile = (path, file, prog) => window.DEMO ? window.DEMO.put(path, file, prog) : put1(path, file, prog);
const CHUNK = 4 * 1048576;
/** ส่งวิดีโอทีละ 4 MB ถ้าเน็ตหลุดจะลองท่อนเดิมซ้ำเอง */
export async function putVideo(id, file, prog = () => {}) {
  if (window.DEMO) return window.DEMO.put(`/admin/clips/${id}/video`, file, prog);
  let name = '';
  for (let at = 0; at < file.size; at += CHUNK) {
    const part = file.slice(at, at + CHUNK);
    for (let go = 0; ; go++) try {
      ({ name } = await put1(`/admin/clips/${id}/video?at=${at}&size=${file.size}${name && '&name=' + name}`, part, x => prog((at + x * part.size) / file.size))); break;
    } catch (e) { if (go > 3 || e.status && e.status < 500 || e.status === 507) throw e; await new Promise(r => setTimeout(r, 1000 * 2 ** go)); }
  }
  await api('POST', `/admin/clips/${id}/finish`, { name });
}
/** ช่องรับข้อมูลสด ต่อใหม่เองเมื่อหลุด */
export function live() {
  const bus = new EventTarget(); let ws, t, n = 0, dead = false;
  const open = () => {
    ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/live');
    ws.onmessage = e => { n = 0; const m = JSON.parse(e.data); bus.dispatchEvent(new MessageEvent(m.event, { data: JSON.stringify(m.data ?? null) })); };
    ws.onclose = () => { if (!dead) t = setTimeout(open, Math.min(6e4, 1500 * 2 ** n++)); };
  };
  const ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25e3); open();
  return { addEventListener: (k, f) => bus.addEventListener(k, f), close() { dead = true; clearTimeout(t); clearInterval(ping); ws.close(); } };
}

export function toast(msg, ms = 3400) {
  const box = $('#toasts'), d = document.createElement('div'); d.textContent = msg;
  // ย้ายเข้าไปในหน้าต่างที่เปิดอยู่ ไม่งั้นจะถูกบัง
  ($$('dialog[open]').pop() || document.body).append(box); box.append(d); setTimeout(() => d.remove(), ms);
}
export function sheet(title, html, cls = '') {
  const d = document.createElement('dialog'); d.className = cls;
  d.innerHTML = `<div class="sheet" tabindex="-1" autofocus>${title ? `<header><h2>${esc(title)}</h2><button class="icon" data-act="close" aria-label="ปิด">${icon('x')}</button></header>` : ''}${html}</div>`;
  let downOut = false;
  d.addEventListener('pointerdown', e => downOut = e.target === d);
  d.addEventListener('click', e => { if (e.target === d && downOut && !d.dataset.lock) d.close(); });
  d.addEventListener('cancel', e => { if (d.dataset.lock) e.preventDefault(); });
  d.addEventListener('close', () => { if (d.contains($('#toasts'))) document.body.append($('#toasts')); d.remove(); });
  document.body.append(d); d.showModal(); return d;
}
export function ask(title, text, yes, bad = true) {
  return new Promise(r => {
    const d = sheet(title, `<p>${esc(text)}</p><div class="row end"><button class="btn" data-act="close">ยกเลิก</button><button class="btn ${bad ? 'bad' : 'main'}" data-yes>${esc(yes)}</button></div>`);
    let v = false; $('[data-yes]', d).onclick = () => { v = true; d.close(); }; d.addEventListener('close', () => r(v));
  });
}
/** ผูกฟอร์มกับฟังก์ชัน: กันกดซ้ำ และแสดงข้อผิดพลาดใต้ฟอร์ม */
export function onForm(f, fn) {
  f.addEventListener('submit', async e => {
    e.preventDefault(); const b = $('[type=submit]', f), er = $('.err', f); if (b.disabled) return;
    b.disabled = true; if (er) er.textContent = '';
    try { await fn(Object.fromEntries(new FormData(f)), f); } catch (x) { er ? er.textContent = x.message : toast(x.message); er?.scrollIntoView({ block: 'nearest' }); } finally { b.disabled = false; }
  });
}
export const passField = (name, label, ac, hint = '') => `<div class="field"><label for="f-${name}">${label}</label><div class="pw"><input id="f-${name}" name="${name}" type="password" autocomplete="${ac}" required ${ac === 'new-password' ? 'minlength="8"' : ''}><button type="button" class="icon" data-act="peek" aria-label="แสดงรหัสผ่าน">${icon('eye')}</button></div>${hint ? `<small>${hint}</small>` : ''}</div>`;
export const num = n => n < 1000 ? String(n) : new Intl.NumberFormat('th-TH', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
export function ago(t) {
  const s = (Date.now() - t) / 1000;
  return s < 60 ? 'เมื่อครู่' : s < 3600 ? `${s / 60 | 0} นาทีที่แล้ว` : s < 86400 ? `${s / 3600 | 0} ชั่วโมงที่แล้ว` : s < 604800 ? `${s / 86400 | 0} วันที่แล้ว` : new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
}
export const media = f => !f ? '' : /^(blob|data):/.test(f) ? f : 'media/' + f;
export const act = {};
