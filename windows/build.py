"""ประกอบชุด Windows: python3 windows/build.py <โฟลเดอร์ที่มี node.exe ffmpeg.exe ffprobe.exe NODE-LICENSE> <โฟลเดอร์ปลายทาง>"""
import sys, shutil, pathlib
root = pathlib.Path(__file__).resolve().parent.parent; src, out = map(pathlib.Path, sys.argv[1:3]); d = out / 'NaiJon'
(d / 'runtime').mkdir(parents=True); app = d / 'app'
shutil.copytree(root, app, ignore=lambda p, n: [x for x in n if pathlib.Path(p) == root and x in ('data', 'test', 'tools', 'demo', 'windows', '.git')])
for f in src.iterdir(): shutil.copy(f, d / 'runtime' / f.name)
shutil.copy(root / 'windows/launcher.mjs', d / 'runtime')
def bat(name):
    t = f'''@echo off
chcp 65001 >nul
title Nai Jon
cd /d "%~dp0"
if not exist "runtime\\node.exe" (
  echo.
  echo   Please extract the ZIP first: right-click the ZIP file, then choose Extract All
  echo.
  pause
  exit /b 1
)
"runtime\\node.exe" "runtime\\launcher.mjs"
if errorlevel 1 pause
'''
    (d / name).write_bytes(t.replace('\n', '\r\n').encode())
bat('OpenApp.bat')
(d / 'อ่านก่อน.txt').write_bytes(b'\xef\xbb\xbf' + (root / 'windows/README.txt').read_text().replace('\n', '\r\n').encode())
