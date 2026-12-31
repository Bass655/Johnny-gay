import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { one, run } from './db.js';

const scrypt = promisify(crypto.scrypt), OPT = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };
export async function hashPass(p) {
  const salt = crypto.randomBytes(16);
  return salt.toString('base64') + ':' + (await scrypt(p.normalize('NFKC'), salt, 32, OPT)).toString('base64');
}
export async function checkPass(p, stored) {
  const [s, h] = stored.split(':');
  return crypto.timingSafeEqual(await scrypt(String(p).normalize('NFKC'), Buffer.from(s, 'base64'), 32, OPT), Buffer.from(h, 'base64'));
}
// ใช้เทียบเวลาไม่พบบัญชี เพื่อไม่ให้จับเวลาเดาได้ว่ามีบัญชีหรือไม่
export const DUMMY = await hashPass(crypto.randomBytes(12).toString('hex'));

const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const LIFE = 60 * 864e5;
export function openSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  run('INSERT INTO sessions VALUES(?,?,?)', sha(token), userId, Date.now() + LIFE);
  run('DELETE FROM sessions WHERE expires<?', Date.now());
  return token;
}
export const cookie = (token, secure) => `jon=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? LIFE / 1000 : 0}${secure ? '; Secure' : ''}`;
export const readToken = req => /(?:^|;\s*)jon=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
export function userOf(req) {
  const t = readToken(req);
  if (!t) return null;
  const u = one("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.status='active'", sha(t), Date.now());
  if (u && Date.now() - (u.last_seen || 0) > 6e4) run('UPDATE users SET last_seen=? WHERE id=?', Date.now(), u.id);
  return u || null;
}
export const closeSession = req => { const t = readToken(req); if (t) run('DELETE FROM sessions WHERE token=?', sha(t)); };
export const closeOthers = (req, id) => run('DELETE FROM sessions WHERE user_id=? AND token<>?', id, sha(readToken(req) || ''));

export const normEmail = s => { s = String(s || '').trim().toLowerCase(); return s.length <= 200 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/.test(s) ? s : null; };
export const normPhone = s => {
  const d = String(s || '').trim().replace(/[\s().-]/g, '').replace(/^(\+66|0066)0?/, '0');
  return /^0\d{8,9}$/.test(d) || /^\+[1-9]\d{7,14}$/.test(d) ? d : null;
};
export const tempPass = () => Array.from({ length: 10 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[crypto.randomInt(31)]).join('');

const hits = new Map();
setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (v.until < n) hits.delete(k); }, 6e4).unref();
/** คืน true เมื่อเกินจำนวนครั้งที่ให้ในช่วงเวลา */
export function limited(key, max, ms) {
  let h = hits.get(key);
  if (!h || h.until < Date.now()) hits.set(key, h = { n: 0, until: Date.now() + ms });
  return ++h.n > max;
}
export const clearLimit = key => hits.delete(key);
