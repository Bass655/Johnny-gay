import { scryptSync, randomBytes, randomInt, timingSafeEqual, createHash } from 'node:crypto';

const OPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (p, salt) => scryptSync(String(p).normalize('NFKC'), salt, 32, OPT);
export function hashPass(p) { const salt = randomBytes(16); return salt.toString('base64') + ':' + derive(p, salt).toString('base64'); }
export function checkPass(p, stored) { const [s, h] = stored.split(':'); return timingSafeEqual(derive(p, Buffer.from(s, 'base64')), Buffer.from(h, 'base64')); }

export const sha = t => createHash('sha256').update(t).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const randomName = () => randomBytes(10).toString('hex');
export const LIFE = 60 * 864e5;
export const cookie = (token, secure) => `jon=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? LIFE / 1000 : 0}${secure ? '; Secure' : ''}`;
export const readToken = req => /(?:^|;\s*)jon=([\w-]+)/.exec(req.headers.get('cookie') || '')?.[1];
export const normEmail = s => { s = String(s || '').trim().toLowerCase(); return s.length <= 200 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/.test(s) ? s : null; };
export const normPhone = s => {
  const d = String(s || '').trim().replace(/[\s().-]/g, '').replace(/^(\+66|0066)0?/, '0');
  return /^0\d{8,9}$/.test(d) || /^\+[1-9]\d{7,14}$/.test(d) ? d : null;
};
export const tempPass = () => Array.from({ length: 10 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[randomInt(31)]).join('');
