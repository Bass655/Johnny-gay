#!/bin/sh
# ประกอบหน้าทดลอง (ไม่มีเซิร์ฟเวอร์) ลงโฟลเดอร์ที่ระบุ
set -e; cd "$(dirname "$0")/.."; O=$1; mkdir -p "$O/fonts" "$O/media"
cp public/app.js public/admin.js public/core.js public/style.css "$O/"; cp public/fonts/* "$O/fonts/"; cp public/seed/* "$O/media/"; cp demo/demo.js "$O/"
python3 - "$O" <<'P'
import sys,re
s=open('public/index.html').read()
s=re.sub(r'<link rel="(manifest|icon|apple-touch-icon)".*?>\n','',s)
s=s.replace('<title>นายจอน</title>','<title>นายจอน</title>\n<meta name="claude:search" content="แอพเลื่อนดูอนิเมชั่นแนวตั้งคล้าย TikTok เล่าชีวิตของนายจอนทีละช่วง ดูได้โดยไม่ล็อกอิน มีสมัครสมาชิก ถูกใจ บันทึก ความคิดเห็น ตั้งค่าธีมมืดสว่าง และหน้าแอดมินสำหรับอัพโหลดคลิปกับดูผู้สมัคร เป็นหน้าทดลอง ข้อมูลไม่ถูกบันทึก">')
s=s.replace('<body>','<body>\n<div id="demo"><span>หน้าทดลอง อย่าใช้รหัสจริง</span><button data-demo="admin">ลองเป็นแอดมิน</button><button data-demo="join" hidden>จำลองผู้สมัคร</button><button data-demo="guest" hidden>กลับเป็นผู้ชม</button></div>')
s=s.replace('<script type="module"','<script src="demo.js"></script>\n<script type="module"')
s=s.replace('</head>','<style>body{display:grid;grid-template-rows:auto minmax(0,1fr)}#app{height:auto;min-height:0}#demo{display:flex;align-items:center;gap:4px 14px;flex-wrap:wrap;padding:calc(env(safe-area-inset-top,0px) + 2px) 16px 2px;background:var(--soft);font-size:.875rem;color:var(--mute)}#demo span{margin-right:auto}#demo button{min-height:44px;color:var(--acc);font-weight:600}#demo:has([data-demo=admin][hidden]) .lnk{display:none}.stages{padding-top:8px}</style>\n</head>')
open(sys.argv[1]+'/index.html','w').write(s)
P
