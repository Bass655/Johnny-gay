import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { MEDIA, one, run } from './db.js';
import { push } from './notify.js';

const exec = promisify(execFile);
export const hasFfmpeg = await exec('ffmpeg', ['-version']).then(() => true, () => false);
export const MAX_VIDEO = (Number(process.env.MAX_UPLOAD_MB) || 500) * 1048576;
export const fail = (code, msg) => Object.assign(new Error(msg), { code });

const kind = b => b.toString('latin1', 4, 8) === 'ftyp' ? (b.toString('latin1', 8, 10) === 'qt' ? 'mov' : 'mp4')
  : b.readUInt32BE(0) === 0x1a45dfa3 ? 'webm' : b.readUInt16BE(0) === 0xffd8 ? 'jpg' : b.readUInt32BE(0) === 0x89504e47 ? 'png'
  : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;

export function removeFile(f) { if (f) fs.rm(path.join(MEDIA, path.basename(f)), { force: true }, () => {}); }

/** รับไฟล์จาก request ลงดิสก์แบบสตรีม ตรวจชนิดจากเนื้อไฟล์จริง ไม่เชื่อชื่อไฟล์ */
export async function receive(req, types, max) {
  if (Number(req.headers['content-length']) > max) throw fail(413, `ไฟล์ใหญ่เกิน ${Math.round(max / 1048576)} MB`);
  const tmp = path.join(MEDIA, '.up-' + crypto.randomBytes(8).toString('hex'));
  let size = 0;
  try {
    await pipeline(req, new Transform({ transform(c, _, cb) { size += c.length; cb(size > max ? fail(413, `ไฟล์ใหญ่เกิน ${Math.round(max / 1048576)} MB`) : null, c); } }), fs.createWriteStream(tmp));
    const head = Buffer.alloc(16), fd = fs.openSync(tmp); fs.readSync(fd, head, 0, 16, 0); fs.closeSync(fd);
    const ext = size > 16 && kind(head);
    if (!types.includes(ext)) throw fail(415, types.includes('mp4') ? 'รองรับเฉพาะไฟล์ MP4, MOV และ WebM' : 'รองรับเฉพาะรูป JPG, PNG และ WebP');
    const name = crypto.randomBytes(10).toString('hex') + '.' + ext;
    fs.renameSync(tmp, path.join(MEDIA, name));
    return name;
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

let queue = Promise.resolve();
/** แปลงเป็น MP4 (H.264) เมื่อจำเป็น เพื่อให้คลิปจาก iPhone เล่นได้ทุกเครื่อง และทำภาพปกให้ถ้ายังไม่มี */
export function processClip(id) { queue = queue.then(() => work(id)).catch(e => console.error('ประมวลผลคลิปไม่สำเร็จ', id, e.message)); return queue; }
async function work(id) {
  const c = one('SELECT * FROM clips WHERE id=?', id);
  if (!c?.file || !hasFfmpeg) return;
  const src = path.join(MEDIA, c.file), still = () => one('SELECT file FROM clips WHERE id=?', id)?.file === c.file;
  let file = c.file;
  try {
    const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,pix_fmt', '-of', 'json', src]);
    const streams = JSON.parse(stdout).streams || [], v = streams.find(s => s.codec_type === 'video'), a = streams.find(s => s.codec_type === 'audio');
    if (!v) throw new Error('ไม่พบภาพวิดีโอในไฟล์');
    const okV = v.codec_name === 'h264' && v.pix_fmt === 'yuv420p', okA = !a || ['aac', 'mp3'].includes(a.codec_name);
    const fine = c.file.endsWith('.mp4') ? okV && okA : c.file.endsWith('.webm') && ['vp8', 'vp9'].includes(v.codec_name);
    if (!fine) {
      const out = crypto.randomBytes(10).toString('hex') + '.mp4';
      const args = ['-y', '-v', 'error', '-threads', '1', '-i', src, '-filter_threads', '1', '-map', '0:v:0', '-map', '0:a:0?', ...(okV ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-threads', '1', '-x264-params', 'rc-lookahead=8:sync-lookahead=0:bframes=2:ref=1', '-vf', "scale='if(gt(iw,ih),min(1920,iw),min(1080,iw))':-2,scale='trunc(iw/2)*2':'trunc(ih/2)*2'"]), '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', path.join(MEDIA, out)];
      try { await exec('ffmpeg', args, { maxBuffer: 1 << 24 }); } catch (e) { removeFile(out); throw e; }
      if (!still()) return removeFile(out);
      file = out;
    }
    if (!one('SELECT poster FROM clips WHERE id=?', id)?.poster) {
      const p = crypto.randomBytes(10).toString('hex') + '.jpg';
      await exec('ffmpeg', ['-y', '-v', 'error', '-threads', '1', '-i', path.join(MEDIA, file), '-filter_threads', '1', '-vf', "scale='min(720,iw)':-2,thumbnail=30", '-frames:v', '1', path.join(MEDIA, p)]).then(
        () => run('UPDATE clips SET poster=? WHERE id=? AND poster IS NULL', p, id).changes || removeFile(p), () => {});
    }
    if (still()) run("UPDATE clips SET file=?,state='ready' WHERE id=?", file, id);
    if (file !== c.file) removeFile(c.file);
  } catch (e) {
    if (still()) run("UPDATE clips SET state='failed' WHERE id=?", id);
    console.error('คลิป', id, e.message);
  }
  push('clips');
}

const MIME = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
export function serveMedia(req, res, name) {
  const f = path.join(MEDIA, path.basename(name)), type = MIME[f.split('.').pop()];
  let stat; try { stat = type && !path.basename(name).startsWith('.') && fs.statSync(f); } catch {}
  if (!stat) return res.writeHead(404).end();
  const h = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000, immutable' };
  let start = 0, end = stat.size - 1, code = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(end, +m[2]); } else start = Math.max(0, stat.size - +m[2]);
    if (start > end) return res.writeHead(416, { 'content-range': `bytes */${stat.size}` }).end();
    code = 206; h['content-range'] = `bytes ${start}-${end}/${stat.size}`;
  }
  h['content-length'] = end - start + 1;
  res.writeHead(code, h);
  if (req.method === 'HEAD') return res.end();
  pipeline(fs.createReadStream(f, { start, end }), res).catch(() => {});
}
