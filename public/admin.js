import { $, $$, esc, icon, S, api, putFile, putVideo, toast, sheet, ask, onForm, num, ago, media, act } from './core.js';
import { drawNav, refresh, copy } from './app.js';

let tab = 'news', info = {}, clips = [], people = [];
const T = [['news', 'ภาพรวม'], ['clips', 'คลิป'], ['people', 'สมาชิก'], ['app', 'ตั้งค่าแอพ']];
export async function adminPage() {
  $('#page').innerHTML = `<div class="wrap"><div class="top"><h1>แอดมิน</h1><button class="btn main" data-act="upload">${icon('upload')}อัพโหลดคลิป</button></div><div class="tabs">${T.map(([k, n]) => `<button data-act="atab" data-v="${k}" aria-pressed="${k === tab}">${n}</button>`).join('')}</div><div id="panel"><p class="empty">กำลังโหลด</p></div></div>`;
  try { await ({ news, clips: clipTab, people: peopleTab, app: appTab })[tab](); } catch (e) { if ($('#panel')) $('#panel').innerHTML = `<div class="empty"><h3>โหลดไม่สำเร็จ</h3><p>${esc(e.message)}</p><button class="btn" data-act="atab" data-v="${tab}">ลองใหม่</button></div>`; }
}
act.atab = b => { tab = b.dataset.v; adminPage(); };
const on = t => tab === t && $('#panel') && !$('#page').hidden;
const contact = p => [p.phone && `<a href="tel:${esc(p.phone)}">${esc(p.phone)}</a>`, p.email && `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`].filter(Boolean).join(' · ') || '-';

/* ภาพรวม + การแจ้งเตือน */
async function news() {
  info = await api('GET', '/admin/overview'); if (!on('news')) return;
  const s = info.stats, ask1 = 'Notification' in window && !window.DEMO && Notification.permission === 'default';
  $('#panel').innerHTML = `<div class="nums">${[[s.members, 'สมาชิกทั้งหมด'], [s.week, 'สมัครใน 7 วัน'], [s.clips, 'คลิป'], [s.views, 'ยอดดู'], [s.likes, 'ถูกใจ'], ...(info.totalMB ? [[Math.round(info.usedMB / info.totalMB * 100), '% พื้นที่ที่ใช้']] : [])].map(([n, l]) => `<div><b>${num(n)}</b><span>${l}</span></div>`).join('')}</div>
  <div class="top" style="margin-top:20px"><h2>การแจ้งเตือน</h2>${ask1 ? `<button class="btn small" data-act="allow">${icon('bell')}เปิดแจ้งเตือนบนเครื่องนี้</button>` : ''}</div>
  <div class="list">${info.notices.map(n => `<article><div class="body"><h3>${n.type === 'signup' ? 'สมาชิกใหม่' : 'ขอรีเซ็ตรหัสผ่าน'}: ${esc(n.body.name)}</h3><p>${contact(n.body)}</p><p>${esc(n.body.code)} · ${n.read ? '' : '<span class="new">ใหม่</span> · '}${ago(n.created_at)}</p></div>${n.type === 'reset' ? `<button class="btn small" data-act="mreset" data-id="${n.user_id}" data-name="${esc(n.body.name)}">ตั้งรหัสใหม่</button>` : ''}</article>`).join('') || '<div class="empty"><h3>ยังไม่มีผู้สมัคร</h3><p>เมื่อมีคนสมัคร ชื่อ เบอร์ และอีเมลจะขึ้นตรงนี้ทันที</p></div>'}</div>`;
  if (info.unread) { await api('POST', '/admin/notices/read', {}); S.unread = 0; drawNav(); }
}
act.allow = async () => { const r = await Notification.requestPermission(); toast(r === 'granted' ? 'เปิดแจ้งเตือนแล้ว จะเด้งเมื่อเปิดแอพค้างไว้' : 'เบราว์เซอร์ไม่อนุญาตการแจ้งเตือน'); news(); };
export function onNotice(n, here) {
  const t = n.type === 'signup' ? 'มีสมาชิกใหม่' : 'มีคนขอรีเซ็ตรหัสผ่าน', d = [n.body.name, n.body.phone, n.body.email].filter(Boolean).join(' · ');
  toast(`${t}\n${d}`, 7000);
  try { const a = new AudioContext(), g = a.createGain(); g.connect(a.destination); [660, 880].forEach((f, i) => { const o = a.createOscillator(); o.frequency.value = f; o.connect(g); o.start(a.currentTime + i * .14); o.stop(a.currentTime + i * .14 + .16); }); g.gain.setValueAtTime(.08, a.currentTime); g.gain.linearRampToValueAtTime(0, a.currentTime + .32); setTimeout(() => a.close(), 600); } catch {}
  if ('Notification' in window && Notification.permission === 'granted' && document.hidden) try { new Notification(t, { body: d, icon: 'icon-192.png' }); } catch {}
  if (here && on('news')) news(); if (here && on('people')) peopleTab();
}

/* คลิป */
async function clipTab() { clips = await api('GET', '/admin/clips'); if (on('clips')) drawClips(); }
function drawClips() {
  $('#panel').innerHTML = (clips.some(c => c.sample) ? '<p class="note">คลิปที่มีป้าย "ตัวอย่าง" ใส่มาให้เห็นหน้าตาแอพ แก้ไข เปลี่ยนวิดีโอ หรือลบได้ตามต้องการ</p>' : '') + `<div class="list">${clips.map((c, i) => `<article data-id="${c.id}">${c.poster ? `<img class="thumb" src="${esc(media(c.poster))}" alt="">` : '<span class="thumb"></span>'}<div class="body"><h3>${esc(c.title)}${c.sample ? '<span class="tag">ตัวอย่าง</span>' : ''}${c.status === 'hidden' ? '<span class="tag">ซ่อนอยู่</span>' : ''}</h3><p>${esc(c.category || 'ไม่มีหมวด')}</p><p>ดู ${num(c.views)} · ถูกใจ ${num(c.likes)} · ความคิดเห็น ${num(c.comments)}</p></div>
    <div class="tools"><button class="icon" data-act="cmove" data-v="-1" aria-label="เลื่อนขึ้น" ${i ? '' : 'disabled'}>${icon('up')}</button><button class="icon" data-act="cmove" data-v="1" aria-label="เลื่อนลง" ${i < clips.length - 1 ? '' : 'disabled'}>${icon('down')}</button><button class="icon" data-act="chide" aria-label="${c.status === 'hidden' ? 'เผยแพร่' : 'ซ่อน'}" title="${c.status === 'hidden' ? 'เผยแพร่' : 'ซ่อน'}">${icon(c.status === 'hidden' ? 'shut' : 'eye')}</button><button class="icon" data-act="cedit" aria-label="แก้ไข">${icon('edit')}</button><button class="icon" data-act="cdel" aria-label="ลบ">${icon('trash')}</button></div></article>`).join('') || '<div class="empty"><h3>ยังไม่มีคลิป</h3><button class="btn main" data-act="upload">อัพโหลดคลิปแรก</button></div>'}</div>`;
}
addEventListener('jon:clips', () => { if (on('clips') && !$('dialog[open]')) clipTab().catch(() => {}); });
const got = b => clips.find(c => c.id == b.closest('article').dataset.id);
const tryDo = async f => { try { await f(); } catch (e) { toast(e.message); } };
act.cmove = b => tryDo(async () => { const c = got(b), i = clips.indexOf(c), d = +b.dataset.v; clips.splice(i, 1); clips.splice(i + d, 0, c); drawClips(); const again = $(`article[data-id="${c.id}"] [data-v="${d}"]`); (again.disabled ? $(`article[data-id="${c.id}"] [data-v="${-d}"]`) : again).focus(); await api('POST', '/admin/clips/order', { ids: clips.map(x => x.id) }); });
act.chide = b => tryDo(async () => { const c = got(b), status = c.status === 'hidden' ? 'published' : 'hidden'; await api('PATCH', '/admin/clips/' + c.id, { ...c, status }); toast(status === 'hidden' ? 'ซ่อนคลิปแล้ว' : 'เผยแพร่แล้ว'); clipTab(); });
act.cdel = async b => { const c = got(b); if (await ask('ลบคลิป', `"${c.title}" พร้อมยอดถูกใจและความคิดเห็นจะถูกลบถาวร`, 'ลบคลิป')) tryDo(async () => { await api('DELETE', '/admin/clips/' + c.id); toast('ลบแล้ว'); clipTab(); }); };
const catSel = (id, v) => `<select id="${id}" name="category"><option value="">ไม่มีหมวด</option>${[...new Set([...S.app.categories, ...(v ? [v] : [])])].map(c => `<option ${c === v ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`;
act.cedit = b => {
  const c = got(b), d = sheet('แก้ไขคลิป', `<form><div class="field"><label for="e-title">ชื่อตอน</label><input id="e-title" name="title" maxlength="100" required value="${esc(c.title)}"></div><div class="field"><label for="e-cat">ช่วงชีวิต</label>${catSel('e-cat', c.category)}</div><div class="field"><label for="e-desc">คำบรรยาย</label><textarea id="e-desc" name="description" rows="4" maxlength="1000">${esc(c.description)}</textarea></div>
  <div class="field"><label for="e-video">เปลี่ยนวิดีโอ (ไม่บังคับ)</label><input id="e-video" type="file" accept="video/*"></div><div class="field"><label for="e-poster">เปลี่ยนภาพปก (ไม่บังคับ)</label><input id="e-poster" type="file" accept="image/jpeg,image/png,image/webp"></div>
  <label class="opt"><span>เผยแพร่ให้ทุกคนเห็น</span><input class="sw" type="checkbox" role="switch" id="e-pub" name="pub" ${c.status === 'published' ? 'checked' : ''}></label><div class="bar" hidden><i></i></div><p class="err" role="alert"></p><div class="row end"><button class="btn main" type="submit">บันทึก</button></div></form>`);
  onForm($('form', d), async v => {
    const f = $('#e-video', d).files[0], p = $('#e-poster', d).files[0], bar = $('.bar', d); d.dataset.lock = 1;
    try {
      if (f) { bar.hidden = false; await sendVideo(c.id, f, (await shot(f)).blob, (t, x) => { $('i', bar).style.width = x * 100 + '%'; $('.err', d).textContent = `กำลัง${t} ${x * 100 | 0}% อย่าเพิ่งปิดหน้านี้`; }); $('.err', d).textContent = ''; }
      if (p) await putFile(`/admin/clips/${c.id}/poster`, p);
      await api('PATCH', '/admin/clips/' + c.id, { ...v, status: v.pub ? 'published' : 'hidden' });
    } finally { delete d.dataset.lock; }
    d.close(); toast('บันทึกแล้ว ผู้ชมเห็นทันที'); clipTab();
  });
};

/* อัพโหลด */
function shot(file) { // ดึงภาพปกจากวิดีโอในเครื่อง
  return new Promise(ok => {
    const v = document.createElement('video'), url = URL.createObjectURL(file); let done = false;
    const end = (blob, src) => { if (done) return; done = true; clearTimeout(t); if (!window.DEMO) URL.revokeObjectURL(url); v.removeAttribute('src'); ok({ blob, src }); }, t = setTimeout(end, 9000);
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.onerror = () => end();
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
    v.onseeked = () => { try { const k = Math.min(1, 720 / v.videoWidth), c = document.createElement('canvas'); c.width = v.videoWidth * k; c.height = v.videoHeight * k; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); c.toBlob(b => end(b, b && c.toDataURL('image/jpeg', .7)), 'image/jpeg', .85); } catch { end(); } };
    v.src = url;
  });
}
/** ย่อและแปลงเป็น MP4 (H.264) ในเครื่องนี้ก่อนส่ง เพื่อให้เล่นได้ทุกเครื่องและประหยัดพื้นที่ */
async function prepare(file, prog) {
  if (window.DEMO) return file;
  const M = await import('./vendor/mediabunny.js').catch(() => { throw new Error('โหลดตัวแปลงคลิปไม่ได้ กรุณาลองใหม่'); });
  const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS }); let ok = false;
  try {
    const v = await input.getPrimaryVideoTrack(), au = await input.getPrimaryAudioTrack(); if (!v) throw new Error('ไม่พบภาพในไฟล์นี้');
    const w = await v.getDisplayWidth(), h = await v.getDisplayHeight(), k = Math.min(1, 1080 / Math.min(w, h), 1920 / Math.max(w, h)), secs = await input.computeDuration();
    ok = await v.getCodec() === 'avc' && (!au || ['aac', 'mp3'].includes(await au.getCodec())) && /mp4|quicktime/i.test(await input.getMimeType());
    if (ok && k === 1 && file.size * 8 / secs < 5e6) return file; // พร้อมใช้อยู่แล้ว ไม่ต้องแปลงให้เสียความคมชัด
    const even = n => Math.max(2, Math.round(n * k / 2) * 2), output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() });
    const c = await M.Conversion.init({ input, output, tracks: 'primary', video: { width: even(w), height: even(h), fit: 'fill', codec: 'avc', bitrate: 3.5e6, keyFrameInterval: 2, forceTranscode: true }, audio: au && await au.getCodec() !== 'aac' && await M.canEncodeAudio('aac') ? { codec: 'aac', bitrate: 128e3 } : {} }); // เสียง AAC คัดลอกได้เลย
    if (!c.isValid || !c.utilizedTracks.some(t => t.type === 'video') || au && !c.utilizedTracks.some(t => t.type === 'audio')) throw new Error('แปลงไม่ได้');
    c.onProgress = prog; await c.execute(); const out = new Blob([output.target.buffer], { type: 'video/mp4' });
    return ok && out.size >= file.size ? file : out;
  } catch (e) {
    if (ok) return file; console.warn(e); throw new Error('เครื่องนี้แปลงคลิปนี้ไม่ได้ ลองใช้ Chrome รุ่นล่าสุด หรือบันทึกคลิปเป็น MP4 (H.264) ก่อน');
  } finally { input.dispose?.(); }
}
async function sendVideo(id, file, poster, prog) { // prog(ขั้น, 0-1)
  const f = await prepare(file, x => prog('แปลงคลิป', x)); if (f.size > (info.maxMB || 200) * 1048576) throw new Error(`คลิปยาวเกินไป หลังแปลงแล้วยังใหญ่เกิน ${info.maxMB || 200} MB`);
  await putVideo(id, f, x => prog('ส่งคลิป', x));
  if (poster) await putFile(`/admin/clips/${id}/poster`, poster).catch(() => toast('คลิปขึ้นแล้ว แต่ภาพปกส่งไม่สำเร็จ เพิ่มได้ที่ปุ่มแก้ไข'));
}
act.upload = async () => {
  try { info = await api('GET', '/admin/overview'); } catch {}
  $$('.clip video').forEach(v => v.pause());
  const q = []; let n = 0, busy = false;
  const d = sheet('อัพโหลดคลิป', `<label class="drop">${icon('upload')}<b>เลือกคลิปจากเครื่อง</b><span class="hint">เลือกได้หลายไฟล์พร้อมกัน แนวตั้ง 9:16 สวยที่สุด<br>ระบบย่อและแปลงคลิปให้ในเครื่องนี้ก่อนส่ง${info.totalMB ? `<br>ใช้พื้นที่ไป ${info.usedMB | 0} จาก ${info.totalMB} MB` : ''}</span><input id="u-files" type="file" accept="video/*,.mp4,.mov,.webm" multiple></label><form><div class="ups"></div><div class="send" hidden><label class="opt"><span>เผยแพร่ทันที<small>ปิดไว้ถ้าอยากเก็บเป็นฉบับร่างก่อน</small></span><input class="sw" type="checkbox" role="switch" id="u-pub" checked></label><p class="err" role="alert"></p><div class="row end"><button class="btn main" type="submit">อัพโหลด</button></div></div></form>`, 'big');
  const drop = $('.drop', d), warn = e => e.preventDefault();
  const add = files => { for (const f of files) {
    if (!/^video\//.test(f.type) && !/\.(mp4|mov|webm|m4v)$/i.test(f.name)) { toast(`${f.name} ไม่ใช่วิดีโอ`); continue; }
    if (f.size > 2e9) { toast(`${f.name} ใหญ่เกินกำหนด`); continue; }
    const k = ++n, el = document.createElement('div'), it = { f, el, thumb: shot(f) }; q.push(it); el.className = 'up';
    el.innerHTML = `<span class="ph"></span><div><div class="field"><label for="u-t${k}">ชื่อตอน</label><input id="u-t${k}" data-k="title" maxlength="100" value="${esc(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 100))}"></div><div class="field"><label for="u-c${k}">ช่วงชีวิต</label>${catSel('u-c' + k, S.app.categories[0])}</div><div class="field"><label for="u-d${k}">คำบรรยาย</label><textarea id="u-d${k}" data-k="description" rows="2" maxlength="1000"></textarea></div><div class="bar" hidden><i></i></div><div class="row" style="justify-content:space-between"><small class="hint st">${(f.size / 1048576).toFixed(1)} MB</small><button type="button" class="link rm">เอาออก</button></div></div>`;
    $('.rm', el).onclick = () => { q.splice(q.indexOf(it), 1); el.remove(); $('.send', d).hidden = !q.length; };
    it.thumb.then(({ src }) => { if (src) { const i = new Image(); i.src = src; i.alt = ''; $('.ph', el)?.replaceWith(i); } }); $('.ups', d).append(el);
  } $('.send', d).hidden = !q.length; };
  $('#u-files', d).onchange = e => { add(e.target.files); e.target.value = ''; };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over'); drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (!busy) add(e.dataTransfer.files); };
  onForm($('form', d), async () => {
    for (const { el } of q) if (!$('[data-k=title]', el).value.trim()) { $('[data-k=title]', el).focus(); throw new Error('กรุณาตั้งชื่อตอนให้ครบทุกคลิป'); }
    busy = true; d.dataset.lock = 1; addEventListener('beforeunload', warn); $('[data-act=close]', d).disabled = drop.hidden = true;
    let good = 0; const total = q.length, awake = await navigator.wakeLock?.request('screen').catch(() => null); // กันจอดับระหว่างแปลงและส่ง
    try { for (const it of [...q]) {
      const { el, f } = it, st = $('.st', el), bar = $('.bar', el); $('.rm', el).hidden = true; bar.hidden = false; el.scrollIntoView({ block: 'nearest' }); let id;
      try {
        ({ id } = await api('POST', '/admin/clips', { title: $('[data-k=title]', el).value, description: $('[data-k=description]', el).value, category: $('select', el).value, status: $('#u-pub', d).checked ? 'published' : 'hidden' }));
        await sendVideo(id, f, (await it.thumb).blob, (t, x) => { $('i', bar).style.width = x * 100 + '%'; st.textContent = `กำลัง${t} ${x * 100 | 0}% อย่าเพิ่งปิดหน้านี้`; });
        good++; q.splice(q.indexOf(it), 1); el.remove();
      } catch (e) { if (id) api('DELETE', '/admin/clips/' + id).catch(() => {}); st.textContent = e.message; $('i', bar).style.width = 0; $('.rm', el).hidden = false; }
    } } finally { busy = false; awake?.release(); delete d.dataset.lock; removeEventListener('beforeunload', warn); $('[data-act=close]', d).disabled = drop.hidden = false; }
    if (good < total) throw new Error(`สำเร็จ ${good} จาก ${total} คลิป กดอัพโหลดอีกครั้งเพื่อลองที่เหลือ`);
    d.close(); toast(`อัพโหลดแล้ว ${good} คลิป`); tab = 'clips'; location.hash === '#admin' ? adminPage() : location.hash = 'admin'; refresh();
  });
};

/* สมาชิก */
async function peopleTab() {
  people = await api('GET', '/admin/members'); if (!on('people')) return;
  const q = $('#mq')?.value || '';
  $('#panel').innerHTML = `<div class="search">${icon('search')}<input id="mq" type="search" placeholder="ค้นหาชื่อ เบอร์ อีเมล หรือรหัสสมาชิก" aria-label="ค้นหาสมาชิก" value="${esc(q)}"></div><div class="top"><span class="hint">ทั้งหมด ${people.length} คน</span>${people.length && !window.DEMO ? '<a class="btn small" href="/api/admin/members.csv" download>ดาวน์โหลด CSV</a>' : ''}</div><div class="list" id="ml"></div>`;
  const draw = () => { const s = $('#mq').value.trim().toLowerCase(), l = people.filter(p => [p.name, p.phone, p.email, p.code].join(' ').toLowerCase().includes(s));
    $('#ml').innerHTML = l.map(p => `<article data-id="${p.id}"><span class="ava s">${esc([...p.name][0])}</span><div class="body"><h3>${esc(p.name)}${p.status === 'suspended' ? '<span class="tag bad">ระงับอยู่</span>' : ''}</h3><p>${contact(p)}</p><p>${p.code} · สมัคร ${ago(p.created_at)}${p.last_seen ? ' · เข้าล่าสุด ' + ago(p.last_seen) : ''}</p></div><div class="tools"><button class="icon" data-act="mreset" data-id="${p.id}" data-name="${esc(p.name)}" aria-label="ตั้งรหัสใหม่" title="ตั้งรหัสใหม่">${icon('key')}</button><button class="icon" data-act="mban" aria-label="${p.status === 'suspended' ? 'ปลดระงับ' : 'ระงับ'}" title="${p.status === 'suspended' ? 'ปลดระงับ' : 'ระงับ'}">${icon('ban')}</button><button class="icon" data-act="mdel" aria-label="ลบสมาชิก" title="ลบสมาชิก">${icon('trash')}</button></div></article>`).join('') || `<div class="empty"><h3>${s ? 'ไม่พบสมาชิกที่ค้นหา' : 'ยังไม่มีสมาชิก'}</h3></div>`; };
  $('#mq').oninput = draw; draw();
}
const who = b => people.find(p => p.id == b.closest('article').dataset.id);
act.mreset = async b => {
  const { id, name } = b.dataset;
  if (!await ask('ตั้งรหัสใหม่', `รหัสเดิมของ ${name} จะใช้ไม่ได้ และจะได้รหัสชั่วคราวให้คุณส่งต่อ`, 'สร้างรหัสชั่วคราว', false)) return;
  tryDo(async () => { const r = await api('POST', `/admin/members/${id}/reset`, {}), d = sheet('รหัสชั่วคราว', `<p>ส่งรหัสนี้ให้ ${esc(name)} ระบบจะให้ตั้งรหัสใหม่เองเมื่อเข้าใช้ รหัสจะแสดงครั้งเดียว</p><p class="code">${esc(r.password)}</p><div class="row end"><button class="btn main" data-copy>คัดลอกรหัส</button></div>`); $('[data-copy]', d).onclick = () => copy(r.password); });
};
act.mban = async b => { const p = who(b), off = p.status === 'suspended'; if (off || await ask('ระงับสมาชิก', `${p.name} จะเข้าสู่ระบบไม่ได้จนกว่าจะปลดระงับ`, 'ระงับ')) tryDo(async () => { await api('PATCH', '/admin/members/' + p.id, { status: off ? 'active' : 'suspended' }); toast(off ? 'ปลดระงับแล้ว' : 'ระงับแล้ว'); peopleTab(); }); };
act.mdel = async b => { const p = who(b); if (await ask('ลบสมาชิก', `ข้อมูลและความคิดเห็นของ ${p.name} จะถูกลบถาวร`, 'ลบสมาชิก')) tryDo(async () => { await api('DELETE', '/admin/members/' + p.id); toast('ลบแล้ว'); peopleTab(); }); };

/* ตั้งค่าแอพ */
async function appTab() {
  const { app: a, notify: n } = await api('GET', '/admin/settings'); if (!on('app')) return;
  const f = (k, l, v, x = '') => `<div class="field"><label for="s-${k}">${l}</label><input id="s-${k}" name="${k}" value="${esc(v)}" ${x}></div>`;
  $('#panel').innerHTML = `<div style="max-width:620px"><form id="fa" class="set"><h2>ข้อมูลแอพ</h2>${f('name', 'ชื่อแอพ', a.name, 'maxlength="40" required')}${f('tagline', 'คำโปรย', a.tagline, 'maxlength="120"')}<div class="field"><label for="s-about">เกี่ยวกับ</label><textarea id="s-about" name="about" rows="4" maxlength="1500">${esc(a.about)}</textarea></div>${f('contact', 'ช่องทางติดต่อที่ให้ผู้ชมเห็น', a.contact, 'placeholder="เช่น LINE หรืออีเมล"')}
  <div class="field"><label for="s-cats">ช่วงชีวิต (หมวดคลิป)</label><textarea id="s-cats" name="categories" rows="6">${esc(a.categories.join('\n'))}</textarea><small>หนึ่งบรรทัดต่อหนึ่งช่วง เรียงตามลำดับชีวิต</small></div><label class="opt"><span>เปิดให้แสดงความคิดเห็น</span><input class="sw" type="checkbox" role="switch" id="s-comments" name="comments" ${a.comments ? 'checked' : ''}></label><p class="err" role="alert"></p><div class="row end"><button class="btn main" type="submit">บันทึกข้อมูลแอพ</button></div></form>
  <form id="fn" class="set"><h2>ส่งแจ้งเตือนไปนอกแอพ</h2><p class="hint">ทุกครั้งที่มีผู้สมัคร จะส่งชื่อ เบอร์ อีเมล และรหัสสมาชิกให้คุณ แม้ไม่ได้เปิดแอพอยู่</p>
  <details ${n.hasTelegram ? 'open' : ''}><summary>Telegram ${n.hasTelegram ? '<span class="tag">ตั้งค่าแล้ว</span>' : ''}</summary><div><ol class="guide"><li>ใน Telegram คุยกับ @BotFather พิมพ์ /newbot แล้วคัดลอก Token มาใส่</li><li>เปิดแชตกับบอทที่สร้าง แล้วกด Start</li><li>คุยกับ @userinfobot เพื่อดูเลข Id ของคุณ แล้วใส่ในช่อง Chat ID</li></ol>${f('telegramToken', 'Bot Token', '', `type="password" autocomplete="off" placeholder="${n.hasTelegram ? 'บันทึกไว้แล้ว เว้นว่างเพื่อใช้ค่าเดิม' : ''}"`)}${f('telegramChat', 'Chat ID', n.telegramChat, 'autocomplete="off"')}${n.hasTelegram ? '<label class="check"><input type="checkbox" id="s-ct" name="clearTelegram">เลิกใช้และลบ Token</label>' : ''}</div></details>
  <p class="err" role="alert"></p><div class="row end"><button class="btn" type="button" data-act="ntest">ส่งข้อความทดสอบ</button><button class="btn main" type="submit">บันทึกการแจ้งเตือน</button></div></form></div>`;
  onForm($('#fa'), async v => { const r = await api('PUT', '/admin/settings', { app: { ...v, categories: v.categories.split('\n'), comments: !!v.comments } }); S.app = r.app; drawNav(); toast('บันทึกแล้ว ผู้ชมเห็นทันที'); });
  onForm($('#fn'), async v => { await api('PUT', '/admin/settings', { notify: v }); toast('บันทึกแล้ว ลองกดส่งข้อความทดสอบ'); await appTab(); });
}
act.ntest = async b => { b.disabled = true; try { const r = await api('POST', '/admin/settings/test', {}); toast(r.telegram === 'ok' ? 'ส่งเข้า Telegram สำเร็จ' : 'Telegram: ' + r.telegram, 7000); } catch (e) { toast(e.message); } b.disabled = false; };
