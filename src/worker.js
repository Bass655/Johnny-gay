// ทางเข้าของแอพ: ส่งคำขอ API ไปที่ App (ข้อมูลทั้งหมด) และดึงไฟล์คลิปจาก Media (หนึ่งไฟล์ต่อหนึ่งที่เก็บ)
import { DurableObject } from 'cloudflare:workers';
export { App } from './app.js';

const PART = 1024 * 1024; // เก็บไฟล์เป็นชิ้นละ 1 MB
const MIME = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export class Media extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; }
  ready() { this.sql.exec('CREATE TABLE IF NOT EXISTS parts(n INTEGER PRIMARY KEY, data BLOB NOT NULL)'); }
  /** บันทึกข้อมูลตั้งแต่ตำแหน่ง offset (ต้องลงตัวกับ PART) */
  write(offset, buf) {
    this.ready();
    for (let i = 0; i < buf.byteLength; i += PART) this.sql.exec('INSERT OR REPLACE INTO parts VALUES(?,?)', (offset + i) / PART, buf.slice(i, i + PART));
  }
  // อ่านอย่างเดียว ไม่สร้างตาราง: ชื่อไฟล์มั่วจะได้ไม่กินพื้นที่เก็บ
  look(q, ...a) { try { return this.sql.exec(q, ...a).toArray()[0]; } catch { return null; } }
  size() { return this.look('SELECT coalesce(sum(length(data)),0) n FROM parts')?.n ?? 0; }
  read(n) { return this.look('SELECT data FROM parts WHERE n=?', n)?.data ?? null; }
  async wipe() { await this.ctx.storage.deleteAll(); }
}

async function media(req, env, url) {
  const name = url.pathname.slice(7), m = /^(sample-)?[\w-]+\.(mp4|mov|webm|jpg|png|webp)$/.exec(name), none = () => new Response(null, { status: 404 });
  if (!m || !['GET', 'HEAD'].includes(req.method)) return none();
  let size, get;
  if (m[1]) { // คลิปตัวอย่างมากับแอพ ไม่กินพื้นที่เก็บ
    const r = await env.ASSETS.fetch(new URL('/seed/' + name.slice(7), url)); if (!r.ok) return none();
    const all = await r.arrayBuffer(); size = all.byteLength; get = async n => all.slice(n * PART, (n + 1) * PART);
  } else {
    size = Number(url.searchParams.get('s')); const box = env.MEDIA.get(env.MEDIA.idFromName(name));
    if (!Number.isSafeInteger(size) || size < 1) return none();
    get = n => box.read(n);
  }
  const h = new Headers({ 'content-type': MIME[m[2]], 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
  let start = 0, end = size - 1, status = 200;
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (r && (r[1] || r[2])) {
    if (r[1]) { start = +r[1]; if (r[2]) end = Math.min(end, +r[2]); } else start = Math.max(0, size - +r[2]);
    if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    end = Math.min(end, (Math.floor(start / PART) + 2) * PART - 1); // ตอบทีละไม่เกิน 2 ชิ้น เครื่องเล่นจะขอต่อเอง
    status = 206; h.set('content-range', `bytes ${start}-${end}/${size}`);
  }
  h.set('content-length', String(end - start + 1));
  if (req.method === 'HEAD') return new Response(null, { status, headers: h });
  let n = Math.floor(start / PART); const first = await get(n); if (!first) return none();
  let next = first; const { readable, writable } = new FixedLengthStream(end - start + 1), w = writable.getWriter();
  (async () => {
    for (; n * PART <= end; n++) {
      const buf = next || await get(n); next = null; if (!buf) throw new Error('ไฟล์ไม่ครบ');
      const a = Math.max(0, start - n * PART), b = Math.min(buf.byteLength, end - n * PART + 1);
      await w.write(new Uint8Array(buf, a, b - a));
    }
    await w.close();
  })().catch(e => w.abort(e).catch(() => {}));
  return new Response(readable, { status, headers: h });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/media/')) return media(req, env, url);
    if (url.pathname === '/healthz') return new Response('ok');
    if (url.pathname.startsWith('/api/') || url.pathname === '/manifest.webmanifest') return env.APP.get(env.APP.idFromName('main'), { locationHint: 'apac' }).fetch(req);
    return env.ASSETS.fetch(req);
  },
};
