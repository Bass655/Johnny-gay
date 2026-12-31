// ตัวเปิดแอพบน Windows: เปิดเซิร์ฟเวอร์ รอจนพร้อม แล้วเปิดเบราว์เซอร์ให้
import { spawn } from 'node:child_process'; import path from 'node:path'; import os from 'node:os'; import fs from 'node:fs'; import http from 'node:http';
const RT = import.meta.dirname, APP = path.join(RT, '..', 'app'), PORT = Number(process.env.PORT) || 3000, URL0 = `http://localhost:${PORT}`;
const say = (...l) => console.log(l.map(x => '  ' + x).join('\n') + '\n'), kids = [];
const open = u => process.env.NO_BROWSER || spawn('cmd', ['/c', 'start', '', u], { stdio: 'ignore', windowsHide: true }).on('error', () => {});
const isOurs = () => new Promise(ok => {
  const q = http.get({ host: '127.0.0.1', port: PORT, path: '/manifest.webmanifest', timeout: 2000 }, r => { let b = ''; r.on('data', d => b += d).on('end', () => { try { ok(JSON.parse(b).lang === 'th'); } catch { ok(false); } }); });
  q.on('error', () => ok(false)).on('timeout', () => q.destroy());
});
const stop = c => { for (const k of kids) k.kill(); process.exit(c); };
process.on('SIGINT', () => stop(0)); process.on('SIGHUP', () => stop(0));

console.log('\n  === นายจอน ===\n');
if (await isOurs()) { say('แอพเปิดอยู่แล้วในอีกหน้าต่าง กำลังพาไปที่แอพ'); open(URL0); await new Promise(r => setTimeout(r, 2500)); process.exit(0); }
{
  say('กำลังเปิดแอพ กรุณารอสักครู่');
  let err = '';
  // Windows ถือว่า Path กับ PATH เป็นตัวเดียวกัน จึงต้องเหลือไว้ตัวเดียว
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'path'));
  const s = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: APP, env: { ...env, PORT: String(PORT), Path: RT + path.delimiter + (process.env.Path || process.env.PATH || '') }, stdio: ['ignore', 'ignore', 'pipe'] });
  kids.push(s); s.stderr.on('data', d => { err += d; fs.appendFile(path.join(RT, '..', 'error-log.txt'), d, () => {}); });
  s.on('exit', () => { say(/EADDRINUSE/.test(err) ? `มีโปรแกรมอื่นใช้ช่อง ${PORT} อยู่ ปิดโปรแกรมนั้นแล้วลองใหม่` : 'แอพหยุดทำงาน ดูรายละเอียดในไฟล์ error-log.txt'); stop(1); });
  let ok = false; for (let i = 0; i < 120 && !(ok = await isOurs()); i++) await new Promise(r => setTimeout(r, 500));
  if (!ok) { say('เปิดแอพไม่สำเร็จ ดูรายละเอียดในไฟล์ error-log.txt'); stop(1); }
}
open(URL0);
const lan = Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address)).map(a => `http://${a.address}:${PORT}`);
say('เปิดแล้ว!', `ในคอมเครื่องนี้:  ${URL0}`, ...(lan.length ? [`ในมือถือที่ต่อ Wi-Fi เดียวกัน:  ${lan.join('  หรือ  ')}`] : []));

say('อย่าปิดหน้าต่างนี้ระหว่างใช้งาน ถ้าต้องการหยุดแอพให้ปิดหน้าต่างนี้');
setInterval(() => {}, 1e9);
