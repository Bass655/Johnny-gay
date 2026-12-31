import { $, $$, esc, icon, store, S, DEF, prefs, applyPrefs, setPref, api, toast, sheet, ask, onForm, passField, num, ago, media, act, live } from './core.js';
import { adminPage, onNotice } from './admin.js';

applyPrefs();
const F = { stage: '', cur: null, muted: false, blocked: false, sig: '' };
let view = 'feed', io;

/* ---------- เมนูและเส้นทาง ---------- */
const NAV = [['feed', 'home', 'หน้าแรก'], ['explore', 'explore', 'สำรวจ'], ['me', 'user', 'ของฉัน'], ['options', 'gear', 'ตั้งค่า']];
export function drawNav() {
  const items = S.user?.role === 'admin' ? [...NAV, ['admin', 'admin', 'แอดมิน']] : NAV;
  $('#nav').innerHTML = `<div class="brand">${esc(S.app.name)}<small>${esc(S.app.tagline)}</small></div>` + items.map(([k, i, l]) => `<a href="#${k}" ${view === k ? 'aria-current="page"' : ''}>${icon(i)}<span>${l}</span>${k === 'admin' && S.unread ? `<span class="badge" aria-label="แจ้งเตือนใหม่ ${S.unread} รายการ">${S.unread > 99 ? '99+' : S.unread}</span>` : ''}</a>`).join('')
    + `<div class="who">${S.user ? '' : `<button class="btn main wide" data-act="auth">เข้าสู่ระบบ</button>`}</div>`;
}
function route() {
  const h = location.hash.slice(1), m = /^c-(\d+)$/.exec(h);
  view = m ? 'feed' : ['explore', 'me', 'options', 'admin'].includes(h) ? h : 'feed';
  if (view === 'admin' && S.user?.role !== 'admin') view = 'feed';
  document.title = view === 'feed' ? S.app.name : `${{ explore: 'สำรวจ', me: 'ของฉัน', options: 'ตั้งค่า', admin: 'แอดมิน' }[view]} | ${S.app.name}`;
  drawNav();
  $('#feed').hidden = view !== 'feed'; $('#page').hidden = view === 'feed';
  if (view === 'feed') {
    if (m) { if (!list().some(c => c.id == m[1])) F.stage = ''; F.cur = +m[1]; drawFeed(); }
    else if (sig() !== F.sig || !$('.reel')) drawFeed(); else { jump(F.cur, true); play(); }
  } else { stopAll(); ({ explore, me: mePage, options, admin: adminPage })[view](); $('#page').scrollTop = 0; }
}
export const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };
addEventListener('hashchange', route);

/* ---------- ฟีด ---------- */
let shuffled = [];
function list() {
  let l = S.clips.filter(c => !F.stage || c.category === F.stage);
  if (prefs.order === 'new') l = l.toSorted((a, b) => b.id - a.id);
  if (prefs.order === 'shuffle') { for (const c of S.clips) if (!shuffled.includes(c.id)) shuffled.splice(Math.random() * (shuffled.length + 1) | 0, 0, c.id); l = l.toSorted((a, b) => shuffled.indexOf(a.id) - shuffled.indexOf(b.id)); }
  return l;
}
const sig = () => JSON.stringify([F.stage, prefs.order, prefs.captions, prefs.fit, prefs.next, !!S.user, S.app.comments, list().map(c => [c.id, c.file, c.poster, c.title, c.description, c.category])]);
const stages = () => { const has = new Set(S.clips.map(c => c.category)); return [...(S.app.categories || []).filter(c => has.has(c)), ...[...has].filter(c => c && !S.app.categories?.includes(c))]; };
const find = id => S.clips.find(c => c.id == id);
const railHTML = c => `<button data-act="like" aria-pressed="${!!c.liked}" aria-label="ถูกใจ">${icon('heart')}<span>${num(c.likes)}</span></button>
  ${S.app.comments ? `<button data-act="talk" aria-label="ความคิดเห็น">${icon('chat')}<span>${num(c.comments)}</span></button>` : ''}
  <button data-act="save" aria-pressed="${!!c.saved}" aria-label="บันทึก">${icon('save')}<span>${c.saved ? 'บันทึกแล้ว' : 'บันทึก'}</span></button>
  <button data-act="share" aria-label="แชร์">${icon('share')}<span>แชร์</span></button>
  <button data-act="sound" aria-label="เปิดปิดเสียง">${icon(F.muted ? 'off' : 'on')}<span>เสียง</span></button>`;
function drawFeed() {
  const l = list(), st = stages(); F.sig = sig(); io?.disconnect(); stopAll();
  $('#feed').innerHTML = `<div class="stages" role="group" aria-label="ช่วงชีวิต">${['', ...st].map(s => `<button data-act="stage" data-v="${esc(s)}" aria-pressed="${s === F.stage}">${esc(s || 'ทั้งหมด')}</button>`).join('')}</div>
  <div class="reel ${prefs.captions ? '' : 'nocap'}" tabindex="0" aria-label="คลิป เลื่อนขึ้นลงเพื่อเปลี่ยนตอน">${l.map(c => `<section class="clip ${prefs.fit === 'contain' ? 'fit' : ''}" data-id="${c.id}" aria-label="${esc(c.title)}">
    <div class="stage"><img class="back" alt="" ${c.poster ? `src="${esc(media(c.poster))}"` : ''} loading="lazy"><video playsinline preload="none" ${prefs.next ? '' : 'loop'} ${c.poster ? `poster="${esc(media(c.poster))}"` : ''}></video>
      <button class="tap" data-act="tap" aria-label="เล่นหรือหยุด">${icon('play')}</button>
      <div class="meta"><span>${esc(c.category)}</span><h2>${esc(c.title)}</h2>${c.description ? `<p data-act="more">${esc(c.description)}</p>` : ''}</div>
      <input class="seek" type="range" min="0" max="1000" value="0" aria-label="ตำแหน่งในคลิป"></div>
    <div class="rail">${railHTML(c)}</div></section>`).join('') || `<div class="none"><h2>ยังไม่มีตอนให้ดู</h2><p>เรื่องของจอนกำลังเดินทางมา กลับมาใหม่เร็วๆ นี้</p>${S.user?.role === 'admin' ? '<button class="btn main" data-act="upload">อัพโหลดคลิปแรก</button>' : ''}</div>`}</div>
  ${l.length > 1 ? `<div class="steps"><button data-act="prev" aria-label="ตอนก่อนหน้า">${icon('up')}</button><button data-act="nextclip" aria-label="ตอนถัดไป">${icon('down')}</button></div>` : ''}`;
  if (!l.some(c => c.id === F.cur)) F.cur = l[0]?.id ?? null;
  io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting && view === 'feed' && +e.target.dataset.id !== F.cur) { F.cur = +e.target.dataset.id; F.userPaused = false; play(); } }, { root: $('.reel'), threshold: .6 });
  jump(F.cur, true); $$('.clip').forEach(s => { wire(s); io.observe(s); }); play();
}
const sec = id => $(`.clip[data-id="${id}"]`);
function jump(id, now) { const s = sec(id); if (s) $('.reel').scrollTo({ top: s.offsetTop, behavior: now || prefs.calm ? 'instant' : 'smooth' }); }
function wire(s) {
  const v = $('video', s), k = $('.seek', s); let seen = 0, drag = false;
  v.addEventListener('loadedmetadata', () => { if (v.videoWidth / v.videoHeight > .8) s.classList.add('fit'); v.playbackRate = prefs.speed; });
  v.addEventListener('timeupdate', () => {
    if (!drag && v.duration) { k.value = v.currentTime / v.duration * 1000; k.style.setProperty('--p', k.value / 10 + '%'); }
    if (!seen && v.currentTime > 2) { seen = 1; const id = +s.dataset.id; api('POST', `/clips/${id}/view`, {}).catch(() => {}); store.set('history', [id, ...store.get('history', []).filter(x => x !== id)].slice(0, 60)); }
  });
  v.addEventListener('play', () => s.classList.remove('paused')); v.addEventListener('ended', () => { if (prefs.next) step(1) || (v.currentTime = 0, v.play()); });
  v.addEventListener('error', () => { if (v.getAttribute('src') && +s.dataset.id === F.cur) toast('เล่นคลิปนี้ไม่ได้ในเบราว์เซอร์นี้'); });
  k.addEventListener('pointerdown', () => drag = true); for (const e of ['pointerup', 'pointercancel']) k.addEventListener(e, () => drag = false);
  k.addEventListener('input', () => { k.style.setProperty('--p', k.value / 10 + '%'); if (v.duration) v.currentTime = k.value / 1000 * v.duration; });
}
async function play() {
  if (view !== 'feed') return;
  const ss = $$('.clip'), i = ss.findIndex(s => +s.dataset.id === F.cur);
  ss.forEach((s, j) => {
    const v = $('video', s), near = j === i || (!prefs.saver && Math.abs(j - i) === 1), src = media(find(s.dataset.id)?.file);
    if (near && src && !v.getAttribute('src')) { v.src = src; v.preload = j === i ? 'auto' : 'metadata'; }
    if (!near && v.getAttribute('src')) { v.pause(); v.removeAttribute('src'); v.load(); }
    if (j !== i) v.pause();
  });
  const v = ss[i] && $('video', ss[i]); if (!v) return;
  if (!prefs.autoplay || F.userPaused) return ss[i].classList.add('paused');
  start(v, ss[i]);
}
async function start(v, s) {
  v.muted = F.muted; v.playbackRate = prefs.speed;
  try { await v.play(); } catch (e) {
    if (e.name !== 'NotAllowedError') return;
    if (!v.muted) { F.muted = F.blocked = true; soundUI(); v.muted = true; try { await v.play(); return; } catch {} }
    s.classList.add('paused');
  }
}
function soundUI() {
  $$('[data-act=sound]').forEach(b => b.innerHTML = icon(F.muted ? 'off' : 'on') + '<span>เสียง</span>'); $('.pill.snd')?.remove();
  if (F.blocked && F.muted) $('#feed').insertAdjacentHTML('beforeend', `<button class="pill snd" data-act="sound">${icon('off')}แตะเพื่อเปิดเสียง</button>`);
}
const stopAll = () => $$('.clip video').forEach(v => v.pause());
function step(d) { const l = $$('.clip'), n = l[l.findIndex(s => +s.dataset.id === F.cur) + d]; if (n) jump(n.dataset.id); return !!n; }
act.prev = () => step(-1); act.nextclip = () => step(1);
act.stage = b => { F.stage = b.dataset.v; F.cur = null; F.userPaused = false; drawFeed(); $('.stages [aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); };
act.more = p => p.classList.toggle('open');
act.sound = () => { F.muted = !F.muted; F.blocked = false; $$('.clip video').forEach(v => v.muted = F.muted); soundUI(); };
let tapT;
act.tap = (b, e) => {
  const s = b.closest('.clip'), v = $('video', s);
  if (tapT && e.detail) { clearTimeout(tapT); tapT = 0; if (S.user) { const p = document.createElement('div'); p.className = 'pop'; p.innerHTML = icon('heart'); $('.stage', s).append(p); setTimeout(() => p.remove(), 800); } if (!find(s.dataset.id).liked) flip('like', s); return; }
  const toggle = () => { tapT = 0; if (v.paused) { F.userPaused = false; start(v, s); } else { F.userPaused = true; v.pause(); s.classList.add('paused'); } };
  if (e.detail) tapT = setTimeout(toggle, 230); else toggle();
};
async function flip(kind, s) {
  if (!S.user) return auth('in', kind === 'like' ? 'เข้าสู่ระบบเพื่อกดถูกใจ' : 'เข้าสู่ระบบเพื่อบันทึกคลิป');
  const c = find(s.dataset.id), key = kind + 'd', set = (on, n) => { c[key === 'liked' ? 'liked' : 'saved'] = on; if (kind === 'like') c.likes = n; $('.rail', s).innerHTML = railHTML(c); };
  const was = kind === 'like' ? c.liked : c.saved, n = c.likes; set(!was, n + (was ? -1 : 1));
  try { const r = await api('POST', `/clips/${c.id}/${kind}`, { on: !was }); set(r.on, r.likes); } catch (e) { set(was, n); toast(e.message); }
}
act.like = b => flip('like', b.closest('.clip')); act.save = b => flip('save', b.closest('.clip'));
act.share = async b => {
  const c = find(b.closest('.clip').dataset.id), url = location.href.split('#')[0] + '#c-' + c.id;
  if (window.JonApp && !window.DEMO) return window.JonApp.share(`${c.title} | ${S.app.name}`, url);
  if (navigator.share && !window.DEMO) return navigator.share({ title: `${c.title} | ${S.app.name}`, url }).catch(() => {});
  const d = sheet('แชร์ตอนนี้', `<p class="hint">คัดลอกลิงก์แล้วส่งให้เพื่อนได้เลย</p><div class="field"><input id="share-url" readonly value="${esc(url)}" aria-label="ลิงก์"></div><div class="row end"><button class="btn main" data-copy>คัดลอกลิงก์</button></div>`);
  $('[data-copy]', d).onclick = () => copy(url, $('#share-url', d));
};
export async function copy(t, input) { try { await navigator.clipboard.writeText(t); toast('คัดลอกแล้ว'); } catch { input?.select(); toast('กดค้างที่ข้อความเพื่อคัดลอก'); } }

/* ---------- ความคิดเห็น ---------- */
act.talk = async b => {
  const s = b.closest('.clip'), c = find(s.dataset.id), d = sheet('ความคิดเห็น', `<div class="talk"><p class="empty">กำลังโหลด</p></div>${S.user ? `<form class="say"><textarea id="say" name="body" rows="1" maxlength="500" required placeholder="เขียนถึงตอนนี้" aria-label="ความคิดเห็น"></textarea><button class="btn main" type="submit">ส่ง</button></form>` : `<div class="say"><button class="btn wide" data-act="auth">เข้าสู่ระบบเพื่อแสดงความคิดเห็น</button></div>`}`, 'side');
  let l = []; const box = $('.talk', d), draw = () => {
    c.comments = l.length; if (s.isConnected) $('.rail', s).innerHTML = railHTML(c);
    box.innerHTML = l.map(m => `<article data-id="${m.id}"><span class="ava s">${esc([...m.name][0])}</span><div><b>${esc(m.name)}</b>${m.role === 'admin' ? '<span class="tag">แอดมิน</span>' : ''}<small>${ago(m.created_at)}</small><p>${esc(m.body)}</p></div>${S.user && (S.user.id === m.user_id || S.user.role === 'admin') ? `<button class="icon" data-del aria-label="ลบความคิดเห็น">${icon('trash')}</button>` : ''}</article>`).join('') || '<div class="empty"><h3>ยังไม่มีใครเขียนถึงตอนนี้</h3><p>เป็นคนแรกได้เลย</p></div>';
  };
  box.addEventListener('click', async e => { const x = e.target.closest('[data-del]'); if (!x) return; const id = +x.closest('article').dataset.id; try { await api('DELETE', '/comments/' + id); l = l.filter(m => m.id !== id); draw(); } catch (er) { toast(er.message); } });
  if (S.user) onForm($('form', d), async (v, f) => { l = [await api('POST', `/clips/${c.id}/comments`, v), ...l]; f.reset(); draw(); box.scrollIntoView(); });
  try { l = await api('GET', `/clips/${c.id}/comments`); draw(); } catch (e) { box.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
};

/* ---------- สำรวจ ---------- */
const card = c => `<button class="card" data-act="open" data-id="${c.id}"><div>${c.poster ? `<img src="${esc(media(c.poster))}" alt="" loading="lazy">` : ''}</div><b>${esc(c.title)}</b><small>ดู ${num(c.views)} ครั้ง</small></button>`;
act.open = b => { F.stage = ''; F.userPaused = false; go('c-' + b.dataset.id); };
function explore() {
  $('#page').innerHTML = `<div class="wrap"><h1>ชีวิตของ${esc(S.app.name)}</h1><p class="lead">เลือกช่วงชีวิตที่อยากดู หรือไล่ตั้งแต่ต้น</p><div class="search">${icon('search')}<input id="q" type="search" placeholder="ค้นหาชื่อตอนหรือเรื่องราว" aria-label="ค้นหา"></div><div id="found"></div></div>`;
  const draw = () => {
    const q = $('#q').value.trim().toLowerCase(), hit = S.clips.filter(c => (c.title + ' ' + c.description + ' ' + c.category).toLowerCase().includes(q));
    const groups = [...stages(), ''].map(s => [s, S.clips.filter(c => c.category === s)]).filter(g => g[1].length);
    $('#found').innerHTML = !hit.length ? `<div class="empty"><h3>${q ? 'ไม่พบเรื่องที่ค้นหา' : 'ยังไม่มีตอนให้ดู'}</h3><p>${q ? 'ลองใช้คำที่สั้นลง' : ''}</p></div>` : q ? `<div class="grid">${hit.map(card).join('')}</div>`
      : `<div class="life">${groups.map(([s, l]) => `<section><h2>${esc(s || 'เรื่องอื่นๆ')}<small>${l.length} ตอน</small></h2><div class="strip">${l.map(card).join('')}</div></section>`).join('')}</div>`;
  };
  $('#q').oninput = draw; draw();
}

/* ---------- ของฉัน ---------- */
let meTab = 'liked';
function mePage() {
  const u = S.user, T = [['liked', 'ถูกใจ'], ['saved', 'บันทึกไว้'], ['history', 'ดูล่าสุด']]; if (!u) meTab = 'history';
  const l = meTab === 'history' ? store.get('history', []).map(find).filter(Boolean) : S.clips.filter(c => c[meTab]);
  $('#page').innerHTML = `<div class="wrap"><h1>ของฉัน</h1>${u ? `<div class="person"><span class="ava">${esc([...u.name][0])}</span><div><h2>${esc(u.name)}</h2><p>${esc([u.role === 'admin' ? 'แอดมิน' : u.code, u.phone, u.email].filter(Boolean).join(' · '))}</p></div></div><div class="row" style="margin-top:16px"><button class="btn small" data-act="profile">แก้ไขข้อมูล</button></div>`
    : `<p class="lead">กำลังดูแบบไม่ล็อกอิน สมัครไว้เพื่อเก็บตอนที่ชอบและร่วมพูดคุย</p><div class="row" style="margin-top:16px"><button class="btn main" data-act="auth" data-v="up">สมัครสมาชิก</button><button class="btn" data-act="auth">เข้าสู่ระบบ</button></div>`}
  <div class="tabs">${T.filter(t => u || t[0] === 'history').map(([k, n]) => `<button data-act="metab" data-v="${k}" aria-pressed="${k === meTab}">${n}</button>`).join('')}</div>
  ${l.length ? `<div class="grid">${l.map(card).join('')}</div>` : `<div class="empty"><h3>${{ liked: 'ยังไม่มีตอนที่ถูกใจ', saved: 'ยังไม่ได้บันทึกตอนไหน', history: 'ยังไม่ได้ดูตอนไหน' }[meTab]}</h3><p>${{ liked: 'แตะสองครั้งที่คลิปเพื่อกดถูกใจ', saved: 'กดบันทึกข้างคลิปเพื่อเก็บไว้ดูทีหลัง', history: 'ตอนที่ดูแล้วจะมาอยู่ตรงนี้' }[meTab]}</p><a class="btn" href="#feed">ไปดูเรื่องของจอน</a></div>`}</div>`;
}
act.metab = b => { meTab = b.dataset.v; mePage(); };

/* ---------- ตั้งค่า ---------- */
const seg = (k, l, o, sub = '') => `<div class="opt"><span>${l}${sub ? `<small>${sub}</small>` : ''}</span><div class="seg" role="group" aria-label="${l}">${o.map(([v, n]) => `<button data-act="pref" data-k="${k}" data-v='${JSON.stringify(v)}' aria-pressed="${prefs[k] === v}">${n}</button>`).join('')}</div></div>`;
const sw = (k, l, sub = '') => `<label class="opt"><span>${l}${sub ? `<small>${sub}</small>` : ''}</span><input class="sw" type="checkbox" role="switch" id="p-${k}" data-pref="${k}" ${prefs[k] ? 'checked' : ''}></label>`;
const link = (a, l, sub = '', cls = '') => `<button class="opt ${cls}" data-act="${a}"><span>${l}${sub ? `<small>${sub}</small>` : ''}</span>${icon('next')}</button>`;
function options() {
  const u = S.user;
  $('#page').innerHTML = `<div class="wrap narrow"><h1>ตั้งค่า</h1>
  <section class="set"><h2>หน้าตา</h2>${seg('theme', 'ธีม', [['auto', 'ตามเครื่อง'], ['light', 'สว่าง'], ['dark', 'มืด']])}
    <div class="opt"><span>สีหลัก</span><div class="dots">${[['wine', '#9c2445', 'ไวน์แดง'], ['blue', '#234e8f', 'น้ำเงิน'], ['jade', '#17624e', 'หยก'], ['ink', '#6b5d63', 'เทาหมึก']].map(([v, c, n]) => `<button data-act="pref" data-k="accent" data-v='"${v}"' aria-pressed="${prefs.accent === v}" aria-label="${n}" title="${n}" style="--c:${c}"><i></i></button>`).join('')}</div></div>
    ${seg('size', 'ขนาดตัวอักษร', [['s', 'เล็ก'], ['m', 'ปกติ'], ['l', 'ใหญ่']])}${sw('calm', 'ลดการเคลื่อนไหว', 'ปิดเอฟเฟกต์เลื่อนและเด้ง')}</section>
  <section class="set"><h2>การเล่น</h2>${sw('autoplay', 'เล่นอัตโนมัติ', 'เริ่มเล่นทันทีเมื่อเลื่อนถึงคลิป')}${sw('next', 'ไปตอนถัดไปเอง', 'เมื่อจบคลิปจะเลื่อนให้ แทนการเล่นวน')}${sw('sound', 'เปิดเสียงตั้งแต่เริ่ม')}
    ${seg('speed', 'ความเร็ว', [[.75, '0.75'], [1, 'ปกติ'], [1.25, '1.25'], [1.5, '1.5']])}${seg('order', 'ลำดับเรื่อง', [['story', 'ตามชีวิต'], ['new', 'ใหม่ล่าสุด'], ['shuffle', 'สุ่ม']])}${seg('fit', 'การวางภาพ', [['cover', 'เต็มจอ'], ['contain', 'เห็นทั้งภาพ']])}
    ${sw('captions', 'แสดงคำบรรยายใต้ชื่อตอน')}${sw('saver', 'ประหยัดเน็ต', 'โหลดเฉพาะคลิปที่กำลังดู')}</section>
  <section class="set"><h2>บัญชี</h2>${u ? link('profile', 'ข้อมูลส่วนตัว', esc([u.name, u.phone, u.email].filter(Boolean).join(' · '))) + link('password', 'เปลี่ยนรหัสผ่าน') + link('logout', 'ออกจากระบบ') + (u.role === 'admin' ? '' : link('leave', 'ลบบัญชี', 'ลบข้อมูล ถูกใจ และความคิดเห็นทั้งหมด', 'bad')) : link('auth', 'เข้าสู่ระบบหรือสมัคร', 'ตอนนี้กำลังดูแบบไม่ล็อกอิน')}</section>
  <section class="set"><h2>ข้อมูลและความช่วยเหลือ</h2>${/Android/.test(navigator.userAgent) && !window.JonApp && !window.DEMO ? `<a class="opt" href="/nai-jon.apk" download><span>โหลดแอพ Android<small>ไฟล์ติดตั้งขนาดประมาณ 6 MB</small></span>${icon('next')}</a>` : ''}${installEv ? link('install', 'ติดตั้งลงหน้าจอหลัก') : ''}${link('wipe', 'ล้างประวัติการดู', 'เก็บอยู่ในเครื่องนี้เท่านั้น')}${link('privacy', 'นโยบายความเป็นส่วนตัว')}${link('about', 'เกี่ยวกับ' + esc(S.app.name))}${link('defaults', 'คืนค่าตั้งต้นทั้งหมด')}</section></div>`;
}
function redrawOptions() { const p = $('#page'), y = p.scrollTop; options(); p.scrollTop = y; }
act.pref = b => { const { k, v } = b.dataset; setPref(k, JSON.parse(v)); redrawOptions(); $(`[data-k="${k}"][aria-pressed=true]`)?.focus({ preventScroll: true }); };
document.addEventListener('change', e => { const k = e.target.dataset?.pref; if (!k) return; setPref(k, e.target.checked); if (k === 'sound') { F.muted = !prefs.sound; F.blocked = false; $('.pill.snd')?.remove(); soundUI(); } });
act.defaults = async () => { if (await ask('คืนค่าตั้งต้น', 'ธีม การเล่น และตัวเลือกทั้งหมดในเครื่องนี้จะกลับเป็นค่าเริ่มต้น', 'คืนค่า', false)) { for (const k in DEF) setPref(k, DEF[k]); F.muted = !prefs.sound; soundUI(); options(); toast('คืนค่าตั้งต้นแล้ว'); } };
act.wipe = () => { store.set('history', []); toast('ล้างประวัติการดูแล้ว'); };
act.about = () => sheet('เกี่ยวกับ' + S.app.name, `<div class="prose"><p style="white-space:pre-line">${esc(S.app.about)}</p>${S.app.contact ? `<p>ติดต่อ: ${esc(S.app.contact)}</p>` : ''}<p class="hint">เวอร์ชัน 1.0</p></div>`);
act.privacy = () => sheet('นโยบายความเป็นส่วนตัว', `<div class="prose"><h3>เราเก็บอะไรบ้าง</h3><p>ชื่อ เบอร์โทร และอีเมลที่คุณกรอกตอนสมัคร พร้อมวันที่สมัคร ตอนที่คุณกดถูกใจ บันทึก และความคิดเห็นของคุณ ถ้าดูแบบไม่ล็อกอิน เราไม่เก็บข้อมูลติดต่อใดๆ</p><h3>ใครเห็นข้อมูลนี้</h3><p>แอดมินได้รับแจ้งเมื่อมีผู้สมัคร และเห็นชื่อ เบอร์โทร กับอีเมลของคุณ เพื่อดูแลบัญชีและติดต่อกลับ สมาชิกคนอื่นเห็นเฉพาะชื่อเมื่อคุณแสดงความคิดเห็น</p><h3>รหัสผ่าน</h3><p>รหัสผ่านถูกเข้ารหัสทางเดียวก่อนเก็บ ไม่มีใครเปิดดูได้ รวมถึงแอดมิน</p><h3>สิทธิ์ของคุณ</h3><p>แก้ไขข้อมูลหรือลบบัญชีได้เองทุกเมื่อที่หน้าตั้งค่า เมื่อลบแล้วข้อมูลของคุณจะถูกลบออกจากระบบ</p>${S.app.contact ? `<p>สอบถามเพิ่มเติม: ${esc(S.app.contact)}</p>` : ''}</div>`);
let installEv; addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; if (view === 'options') redrawOptions(); });
act.install = async () => { await installEv?.prompt(); installEv = null; options(); };

/* ---------- บัญชี ---------- */
async function signedIn(r, msg) {
  S.user = r.user; S.clips = r.clips; $$('dialog[open]').forEach(d => d.close()); store.set('hello', 1); listen(); await loadUnread(); route(); toast(msg);
  if (r.user.must_change) act.password(null, null, true);
}
act.auth = b => auth(b.dataset.v || 'in');
export function auth(mode, why) {
  $$('dialog[open]').forEach(d => d.close()); stopAll();
  const up = mode === 'up', d = sheet(up ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ', `${why ? `<p class="hint">${why}</p>` : ''}<form novalidate>${up
    ? `<div class="field"><label for="f-name">ชื่อที่ใช้แสดง</label><input id="f-name" name="name" maxlength="40" autocomplete="nickname" required></div>
       <div class="field"><label for="f-phone">เบอร์โทร</label><input id="f-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="08x-xxx-xxxx"></div>
       <div class="field"><label for="f-email">อีเมล</label><input id="f-email" name="email" type="email" autocomplete="email"><small>กรอกเบอร์หรืออีเมลอย่างใดอย่างหนึ่ง หรือทั้งสองอย่างก็ได้</small></div>
       ${passField('password', 'ตั้งรหัสผ่าน', 'new-password', 'อย่างน้อย 8 ตัวอักษร และไม่ควรซ้ำกับแอพอื่น')}
       <label class="check"><input type="checkbox" id="f-consent" name="consent"><span>ยอมรับ <button type="button" class="link" data-act="privacy">นโยบายความเป็นส่วนตัว</button> และยินยอมให้แอดมินเห็นชื่อ เบอร์โทร และอีเมล</span></label>`
    : `<div class="field"><label for="f-identity">เบอร์โทรหรืออีเมล</label><input id="f-identity" name="identity" autocomplete="username" autocapitalize="none" required></div>${passField('password', 'รหัสผ่าน', 'current-password')}`}
    <p class="err" role="alert"></p><button class="btn main wide" type="submit" style="margin-top:14px">${up ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</button></form>
    <div class="row" style="justify-content:center;gap:0 20px;margin-top:8px">${up ? '' : '<button class="link" data-act="forgot">ลืมรหัสผ่าน</button>'}<button class="link" data-act="auth" data-v="${up ? 'in' : 'up'}">${up ? 'มีบัญชีแล้ว เข้าสู่ระบบ' : 'ยังไม่มีบัญชี สมัครเลย'}</button><button class="link" data-act="guest">ดูเฉยๆ ไม่ล็อกอิน</button></div>`);
  d.addEventListener('close', () => { if (view === 'feed' && !$('dialog[open]')) play(); });
  onForm($('form', d), async v => { const r = await api('POST', up ? '/signup' : '/login', up ? { ...v, consent: v.consent === 'on' } : v); await signedIn(r, up ? `ยินดีต้อนรับ ${r.user.name}` : `สวัสดี ${r.user.name}`); });
}
act.guest = () => { store.set('hello', 1); $$('dialog[open]').forEach(d => d.close()); if (view === 'feed') play(); };
act.forgot = () => {
  $$('dialog[open]').forEach(d => d.close());
  const d = sheet('ลืมรหัสผ่าน', `<p class="hint">กรอกเบอร์โทรหรืออีเมลที่ใช้สมัคร แอดมินจะได้รับแจ้งและติดต่อกลับพร้อมรหัสชั่วคราว</p><form><div class="field"><label for="f-identity">เบอร์โทรหรืออีเมล</label><input id="f-identity" name="identity" autocomplete="username" autocapitalize="none" required></div><p class="err" role="alert"></p><div class="row end"><button class="btn main" type="submit">แจ้งแอดมิน</button></div></form>`);
  onForm($('form', d), async v => { await api('POST', '/forgot', v); d.close(); toast('ถ้ามีบัญชีนี้อยู่ แอดมินได้รับแจ้งแล้ว'); });
};
act.logout = async () => { if (!await ask('ออกจากระบบ', 'ยังดูคลิปต่อได้โดยไม่ต้องล็อกอิน', 'ออกจากระบบ', false)) return; try { await api('POST', '/logout', {}); await signedOut('ออกจากระบบแล้ว'); } catch (e) { toast(e.message); } };
async function signedOut(msg) { $('#toasts').replaceChildren(); S.user = null; S.unread = 0; S.clips = await api('GET', '/clips'); listen(); route(); toast(msg); }
act.profile = () => {
  const u = S.user, d = sheet('ข้อมูลส่วนตัว', `<form novalidate><div class="field"><label for="f-name">ชื่อที่ใช้แสดง</label><input id="f-name" name="name" maxlength="40" value="${esc(u.name)}"></div><div class="field"><label for="f-phone">เบอร์โทร</label><input id="f-phone" name="phone" type="tel" value="${esc(u.phone)}" autocomplete="tel"></div><div class="field"><label for="f-email">อีเมล</label><input id="f-email" name="email" type="email" value="${esc(u.email)}" autocomplete="email"></div>${passField('password', 'รหัสผ่านปัจจุบัน', 'current-password', 'กรอกเฉพาะเมื่อเปลี่ยนเบอร์หรืออีเมล').replace(' required', '')}<p class="err" role="alert"></p><div class="row end"><button class="btn main" type="submit">บันทึก</button></div></form>`);
  onForm($('form', d), async v => { S.user = await api('PATCH', '/me', v); d.close(); route(); toast('บันทึกแล้ว'); });
};
act.password = (_, __, first) => {
  const d = sheet(first ? 'ตั้งรหัสผ่านใหม่ของคุณ' : 'เปลี่ยนรหัสผ่าน', `<p class="hint">${first ? 'คุณเข้าด้วยรหัสชั่วคราว กรุณาตั้งรหัสใหม่ที่มีแค่คุณรู้' : 'เครื่องอื่นที่ล็อกอินอยู่จะถูกออกจากระบบ'}</p><form>${passField('current', first ? 'รหัสชั่วคราว' : 'รหัสผ่านปัจจุบัน', 'current-password')}${passField('password', 'รหัสผ่านใหม่', 'new-password', 'อย่างน้อย 8 ตัวอักษร')}<p class="err" role="alert"></p><div class="row end"><button class="btn main" type="submit">บันทึกรหัสใหม่</button></div></form>`);
  onForm($('form', d), async v => { await api('POST', '/me/password', v); S.user.must_change = false; d.close(); toast('เปลี่ยนรหัสผ่านแล้ว'); });
};
act.leave = () => {
  const d = sheet('ลบบัญชี', `<p>ข้อมูลส่วนตัว ตอนที่ถูกใจ และความคิดเห็นของคุณจะถูกลบถาวร</p><form>${passField('password', 'ยืนยันด้วยรหัสผ่าน', 'current-password')}<p class="err" role="alert"></p><div class="row end"><button class="btn" type="button" data-act="close">ยกเลิก</button><button class="btn bad" type="submit">ลบบัญชี</button></div></form>`);
  onForm($('form', d), async v => { await api('DELETE', '/me', v); d.close(); await signedOut('ลบบัญชีแล้ว'); });
};
act.peek = b => { const i = b.previousElementSibling, h = i.type === 'password'; i.type = h ? 'text' : 'password'; b.innerHTML = icon(h ? 'shut' : 'eye'); b.setAttribute('aria-label', h ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'); };
act.close = b => b.closest('dialog').close();
function hello() {
  const p = S.clips.at(-1)?.poster;
  const d = sheet('', `<div class="hello">${p ? `<img src="${esc(media(p))}" alt="">` : ''}<h2>${esc(S.app.name)}</h2><p>${esc(S.app.tagline)}</p><button class="btn main wide" data-act="auth" data-v="up">สมัครสมาชิก</button><button class="btn wide" data-act="auth">เข้าสู่ระบบด้วยเบอร์หรืออีเมล</button><button class="btn wide" data-act="guest">ดูเฉยๆ ไม่ต้องล็อกอิน</button></div>`);
  d.addEventListener('close', () => { store.set('hello', 1); if (!$('dialog[open]')) play(); });
}

/* ---------- อัพเดทสด ---------- */
export async function refresh() {
  const known = new Set(S.clips.map(c => c.id)), r = await api('GET', '/boot').catch(() => null); if (!r) return;
  S.app = r.app; S.clips = r.clips; if (r.user?.id === S.user?.id) S.user = r.user; drawNav();
  if (view === 'feed') {
    if (sig() === F.sig) $$('.clip').forEach(s => { const c = find(s.dataset.id); if (c) $('.rail', s).innerHTML = railHTML(c); });
    else if (!$('.clip')) drawFeed();
    else if (!$('.pill.fresh')) $('#feed').insertAdjacentHTML('beforeend', `<button class="pill fresh" data-act="fresh">${r.clips.some(c => !known.has(c.id)) ? 'มีตอนใหม่ แตะเพื่อดู' : 'เรื่องมีการอัพเดท แตะเพื่อดู'}</button>`), F.fresh = r.clips.findLast(c => !known.has(c.id))?.id;
  } else if (view === 'explore' && !$('#q')?.value) explore();
}
act.fresh = () => { if (F.fresh) { F.stage = ''; F.cur = F.fresh; F.fresh = null; } drawFeed(); };
let lastNotice = null;
async function loadUnread(tell) {
  if (S.user?.role !== 'admin') return void (lastNotice = null);
  try { const r = await api('GET', '/admin/overview'), old = lastNotice; S.unread = r.unread; lastNotice = r.notices[0]?.id || 0; if (tell && old !== null) { drawNav(); r.notices.filter(n => n.id > old).reverse().forEach(n => onNotice(n, view === 'admin')); } } catch {}
}
let es, wait, beat = 0;
// บางเครือข่ายไม่ส่งข้อมูลสดมาให้ ถ้าเงียบเกินไปให้ถามเซิร์ฟเวอร์เองทุกนาที
if (!window.DEMO) setInterval(() => { if (document.hidden && S.user?.role !== 'admin' || Date.now() - beat < 6e4) return; refresh(); loadUnread(true); }, 6e4);
function listen() {
  es?.close(); es = window.DEMO ? window.DEMO.events() : live();
  es.addEventListener('beat', () => beat = Date.now());
  es.addEventListener('clips', () => { clearTimeout(wait); wait = setTimeout(async () => { await refresh(); dispatchEvent(new Event('jon:clips')); }, 250); });
  es.addEventListener('notice', e => { const n = JSON.parse(e.data); if (lastNotice !== null && n.id <= lastNotice) return; lastNotice = n.id; S.unread++; drawNav(); onNotice(n, view === 'admin'); });
}

/* ---------- เริ่ม ---------- */
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && act[b.dataset.act]) act[b.dataset.act](b, e); });
document.addEventListener('keydown', e => {
  if (view !== 'feed' || $('dialog[open]') || e.target.matches('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey) return;
  const s = sec(F.cur), k = { ArrowDown: () => step(1), ArrowUp: () => step(-1), m: act.sound, l: () => s && flip('like', s), ' ': () => s && !e.target.closest('button') && act.tap($('.tap', s), { detail: 0 }) }[e.key];
  if (k && !(e.key === ' ' && e.target.closest('button'))) { e.preventDefault(); k(); }
});
document.addEventListener('visibilitychange', () => document.hidden ? stopAll() : view === 'feed' && !$('dialog[open]') && play());
addEventListener('resize', () => view === 'feed' && jump(F.cur, true));
F.muted = !prefs.sound;
async function boot() {
  try { Object.assign(S, await api('GET', '/boot')); } catch (e) { $('#boot').innerHTML = `<div class="none"><h2>เปิดแอพไม่ได้</h2><p>${esc(e.message)}</p><button class="btn main" data-act="retry">ลองใหม่</button></div>`; return; }
  $('#boot').remove(); await loadUnread(); listen(); 
  const first = !S.user && !store.get('hello') && !location.hash;
  route(); if (first) { stopAll(); hello(); }
  if (S.user?.must_change) act.password(null, null, true);
}
act.retry = boot; boot();
addEventListener('jon:session', async () => { $('#toasts').replaceChildren(); $$('dialog[open]').forEach(d => d.close()); store.set('hello', 1); Object.assign(S, await api('GET', '/boot')); S.unread = 0; await loadUnread(); listen(); route(); });
if ('serviceWorker' in navigator && !window.DEMO) navigator.serviceWorker.register('sw.js').catch(() => {});
