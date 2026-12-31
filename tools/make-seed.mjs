// วาดคลิปตัวอย่างทั้ง 5 ตอนใหม่: node tools/make-seed.mjs [--stills โฟลเดอร์]  (ต้องมี playwright + ffmpeg)
import {createRequire} from 'node:module';import {spawn,execFileSync} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const here=path.dirname(fileURLToPath(import.meta.url)),out=path.join(here,'../public/seed'),FPS=24,SR=44100;
const b=await chromium.launch({args:['--allow-file-access-from-files']}),p=await b.newPage();p.on('pageerror',e=>{throw e});
await p.goto('file://'+path.join(here,'scenes.html'));await p.evaluate(()=>document.fonts.load('500 41px NST','จอน'));
const D=await p.evaluate('D'),names=await p.evaluate('names');
const frame=async(n,t,q=.93)=>Buffer.from(await p.evaluate(([n,t,q])=>{draw(n,t);return document.getElementById('c').toDataURL('image/jpeg',q).split(',')[1]},[n,t,q]),'base64');
const i=process.argv.indexOf('--stills');
if(i>0){for(const n of names)fs.writeFileSync(path.join(process.argv[i+1],n+'.jpg'),await frame(n,2.6));await b.close();process.exit()}
// ดนตรีสังเคราะห์: เสียงดีดสาย + บรรยากาศ
const songs={kite:{r:392,bpm:112,s:[0,2,4,7,9,12],amb:'wind'},bike:{r:349.2,bpm:100,s:[0,2,4,7,9,12],amb:'wind'},train:{r:293.7,bpm:84,s:[0,3,5,7,10,12],amb:'train'},rain:{r:329.6,bpm:72,s:[0,2,3,7,9,12],amb:'rain'},pier:{r:261.6,bpm:66,s:[0,2,4,7,9,12],amb:'sea'}};
function wav(n){const o=songs[n],N=SR*D,x=new Float32Array(N);let seed=names.indexOf(n)*991+17;const R=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
  const pluck=(at,f,g)=>{const L=Math.round(SR/f),buf=Float32Array.from({length:L},()=>R()*2-1);for(let k=1;k<L;k++)buf[k]=(buf[k]+buf[k-1])/2;for(let k=0,j=0;k<SR*2.4;k++){const v=buf[j];buf[j]=(v+buf[(j+1)%L])*.498;j=(j+1)%L;x[(Math.round(at*SR)+k)%N]+=v*g*Math.min(1,k/60)}};
  const beats=Math.round(D*o.bpm/60),bt=D/beats;let pos=2;
  for(let k=0;k<beats;k++){if(k%4===0)pluck(k*bt,o.r/2*2**(o.s[[0,3,4,2][(k/4)%4]]/12)/1,.34);if(k%2===0||R()>.45){pos=Math.max(0,Math.min(5,pos+Math.round(R()*4-2)));pluck(k*bt,o.r*2**(o.s[pos]/12),.3)}if(R()>.7)pluck((k+.5)*bt,o.r*2**(o.s[(pos+2)%6]/12),.17)}
  let lp=0;for(let k=0;k<N;k++){const t=k/SR,w=R()*2-1,a={wind:.02,rain:.3,sea:.05,train:.035}[o.amb];lp+=(w-lp)*a;let g={wind:.35+.25*Math.sin(t*2*Math.PI/5),rain:.13,sea:.3+.25*Math.sin(t*2*Math.PI/5),train:.5}[o.amb];x[k]+=lp*g;if(o.amb==='train'){const q=t%1.25,z=Math.exp(-q*28)+Math.exp(-Math.max(0,q-.22)*28)*(q>.22);x[k]+=lp*z*1.6}}
  let m=0;for(const v of x)m=Math.max(m,Math.abs(v));const h=Buffer.alloc(44+N*2);h.write('RIFF',0);h.writeUInt32LE(36+N*2,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(SR,24);h.writeUInt32LE(SR*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(N*2,40);for(let k=0;k<N;k++)h.writeInt16LE(x[k]/m*.7*32767|0,44+k*2);return h}
for(const n of names){const w=path.join(out,n+'.wav');fs.writeFileSync(w,wav(n));
  const f=spawn('ffmpeg',['-y','-v','error','-f','image2pipe','-c:v','mjpeg','-r',FPS,'-i','-','-i',w,'-c:v','libx264','-preset','slow','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k','-shortest','-movflags','+faststart',path.join(out,n+'.mp4')],{stdio:['pipe','inherit','inherit']});
  for(let k=0;k<FPS*D;k++)if(!f.stdin.write(await frame(n,k/FPS)))await new Promise(r=>f.stdin.once('drain',r));
  f.stdin.end();await new Promise((r,j)=>f.on('close',c=>c?j(Error('ffmpeg '+c)):r()));fs.unlinkSync(w);
  fs.writeFileSync(path.join(out,n+'.jpg'),await frame(n,5,.82));console.log(n,(fs.statSync(path.join(out,n+'.mp4')).size/1e6).toFixed(2)+'MB')}
await b.close();
