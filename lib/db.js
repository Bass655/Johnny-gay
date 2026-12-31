import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA = path.resolve(process.env.DATA_DIR || 'data');
export const MEDIA = path.join(DATA, 'media');
fs.mkdirSync(MEDIA, { recursive: true });

export const db = new DatabaseSync(path.join(DATA, 'jon.db'));
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL DEFAULT 'member', name TEXT NOT NULL,
  email TEXT UNIQUE, phone TEXT UNIQUE, pass TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active',
  must_change INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_seen INTEGER);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS clips(
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '',
  file TEXT, poster TEXT, status TEXT NOT NULL DEFAULT 'published', state TEXT NOT NULL DEFAULT 'empty',
  sort INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS likes(user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, clip_id INTEGER REFERENCES clips(id) ON DELETE CASCADE, PRIMARY KEY(user_id,clip_id));
CREATE TABLE IF NOT EXISTS saves(user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, clip_id INTEGER REFERENCES clips(id) ON DELETE CASCADE, PRIMARY KEY(user_id,clip_id));
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  clip_id INTEGER NOT NULL REFERENCES clips(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, user_id INTEGER, body TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS c_clip ON comments(clip_id); CREATE INDEX IF NOT EXISTS l_clip ON likes(clip_id);
`);

const cache = new Map();
const st = sql => cache.get(sql) || (cache.set(sql, db.prepare(sql)), cache.get(sql));
export const all = (sql, ...a) => st(sql).all(...a);
export const one = (sql, ...a) => st(sql).get(...a);
export const run = (sql, ...a) => st(sql).run(...a);

const DEFAULTS = {
  app: { name: 'นายจอน', tagline: 'เรื่องเล็กๆ ของชีวิตคนคนหนึ่ง', about: 'อนิเมชั่นสั้นที่เล่าชีวิตของนายจอนทีละช่วง ตั้งแต่วันที่วิ่งไล่ว่าว จนถึงวันที่นั่งตกปลาโดยไม่รีบไปไหน',
    contact: '', categories: ['วัยเด็ก', 'วัยเรียน', 'เข้าเมือง', 'ความรัก', 'บั้นปลาย'], comments: true },
  notify: { telegramToken: '', telegramChat: '', smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpUser: '', smtpPass: '', emailTo: '' },
};
export const getSetting = k => ({ ...DEFAULTS[k], ...JSON.parse(one('SELECT value FROM settings WHERE key=?', k)?.value || '{}') });
export const setSetting = (k, v) => run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(v));

export function seedClips(dir) {
  if (one("SELECT 1 x FROM settings WHERE key='seeded'")) return;
  const S = [
    ['kite', 'ว่าวตัวแรก', 'วัยเด็ก', 'ว่าวตัวนี้พ่อทำให้จากไม้ไผ่กับกระดาษแก้ว จอนวิ่งจนรองเท้าขาดไปหนึ่งข้าง'],
    ['bike', 'สิบสองกิโลเมตร', 'วัยเรียน', 'ทางไปโรงเรียนผ่านทุ่งนา ต้นตาล และพระอาทิตย์ดวงเดิมที่ขึ้นตรงเวลากว่าจอนเสมอ'],
    ['train', 'ตั๋วเที่ยวเดียว', 'เข้าเมือง', 'แม่ใส่ข้าวเหนียวมาให้ในกระเป๋า จอนไม่กล้าเปิดกิน กลัวว่ากลิ่นจะทำให้อยากกลับบ้าน'],
    ['rain', 'ร่มคันเดียว', 'ความรัก', 'ป้ายรถเมล์ถึงหน้าหอเดินห้านาที คืนนั้นใช้เวลาไปครึ่งชั่วโมง'],
    ['pier', 'พรุ่งนี้มากันใหม่', 'บั้นปลาย', 'เจ้าถั่วไม่เคยบ่นเรื่องปลา มันแค่ชอบที่มีคนนั่งข้างๆ'],
  ];
  S.forEach(([f, t, c, d], i) => {
    if (!fs.existsSync(path.join(dir, f + '.mp4'))) return;
    for (const x of ['.mp4', '.jpg']) fs.copyFileSync(path.join(dir, f + x), path.join(MEDIA, 'sample-' + f + x));
    run("INSERT INTO clips(title,description,category,file,poster,state,sort,sample,created_at) VALUES(?,?,?,?,?,'ready',?,1,?)", t, d, c, `sample-${f}.mp4`, `sample-${f}.jpg`, i + 1, Date.now());
  });
  setSetting('seeded', { at: Date.now() });
}
