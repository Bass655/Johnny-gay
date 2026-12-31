import nodemailer from 'nodemailer';
import { getSetting, one, run } from './db.js';

const streams = new Set();
export function subscribe(res, isAdmin) {
  const s = { res, isAdmin };
  streams.add(s);
  res.write('event: beat\ndata: 1\n\n');
  res.on('close', () => streams.delete(s));
}
export function push(event, data = {}, adminOnly = false) {
  for (const s of streams) if (!adminOnly || s.isAdmin) s.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
export const dropAdminStreams = () => { for (const s of streams) if (s.isAdmin) s.res.end(); };
setInterval(() => { for (const s of streams) s.res.write('event: beat\ndata: 1\n\n'); }, 25e3).unref();

export const memberCode = id => 'JON-' + String(id).padStart(4, '0');
const when = t => new Date(t).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });

/** บันทึกการแจ้งเตือน ส่งขึ้นหน้าแอดมินทันที แล้วส่งต่อ Telegram/อีเมลถ้าตั้งค่าไว้ */
export function notifyAdmin(type, user) {
  const at = Date.now(), body = { name: user.name, email: user.email, phone: user.phone, code: memberCode(user.id) };
  const { lastInsertRowid: id } = run('INSERT INTO notices(type,user_id,body,created_at) VALUES(?,?,?,?)', type, user.id, JSON.stringify(body), at);
  push('notice', { id: Number(id), type, user_id: user.id, body, read: 0, created_at: at }, true);
  const head = type === 'signup' ? 'มีสมาชิกใหม่' : 'สมาชิกขอรีเซ็ตรหัสผ่าน';
  const text = [head, '', `ชื่อ: ${user.name}`, `เบอร์โทร: ${user.phone || '-'}`, `อีเมล: ${user.email || '-'}`, `รหัสสมาชิก: ${body.code}`, `เวลา: ${when(at)}`,
    ...(type === 'signup' ? [] : ['', 'เปิดหน้าแอดมิน > สมาชิก แล้วกด "ตั้งรหัสใหม่"'])].join('\n');
  deliver(`${getSetting('app').name}: ${head}`, text).then(r => { for (const [k, v] of Object.entries(r)) if (v !== 'ok') console.error('แจ้งเตือนไม่สำเร็จ', k, v); });
}

/** คืนผลรายช่องทาง: 'ok' หรือข้อความผิดพลาด */
export async function deliver(subject, text) {
  const n = getSetting('notify'), out = {}, jobs = [];
  if (n.telegramToken && n.telegramChat) jobs.push((async () => {
    try {
      const r = await fetch(`${process.env.TELEGRAM_API || 'https://api.telegram.org'}/bot${n.telegramToken}/sendMessage`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: n.telegramChat, text }), signal: AbortSignal.timeout(15e3) });
      const j = await r.json().catch(() => ({}));
      out.telegram = j.ok ? 'ok' : j.description || 'HTTP ' + r.status;
    } catch (e) { out.telegram = 'เชื่อมต่อ Telegram ไม่ได้'; }
  })());
  if (n.smtpUser && n.smtpPass) jobs.push((async () => {
    try {
      const port = Number(n.smtpPort) || 465;
      await nodemailer.createTransport({ host: n.smtpHost, port, secure: port === 465, requireTLS: port !== 465 && !process.env.SMTP_INSECURE, auth: { user: n.smtpUser, pass: n.smtpPass }, connectionTimeout: 15e3, socketTimeout: 2e4 })
        .sendMail({ from: n.smtpUser, to: n.emailTo || one("SELECT email FROM users WHERE role='admin'")?.email, subject, text });
      out.email = 'ok';
    } catch (e) { out.email = e.code === 'EAUTH' ? 'อีเมลหรือรหัสผ่านแอพไม่ถูกต้อง' : e.message; }
  })());
  await Promise.all(jobs);
  return out;
}
