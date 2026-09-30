#!/usr/bin/env python3
"""Sweep all widget-bearing chapters in Pensieve reader over CDP."""
import subprocess, sys, time

from pathlib import Path
BT = str(Path(__file__).resolve().parents[2] / ".build-tools")
ADB = BT + "/android-sdk/platform-tools/adb"
CDP = BT + "/cdp.py"

def adb(*args):
    return subprocess.run([ADB, *args], capture_output=True, text=True).stdout.strip()

def js(expr):
    r = subprocess.run(["/usr/bin/python3", CDP, expr], capture_output=True, text=True, timeout=60)
    return (r.stdout + r.stderr).strip()

def fresh_socket():
    so = adb("shell", "cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -1").strip()
    if so:
        adb("forward", "tcp:9222", "localabstract:" + so)
    return so

PROBE = ("(function(){var d=document.getElementById('chapter').contentDocument;"
         "var ws=d.querySelectorAll('.hp-widget');var vids=[];"
         "ws.forEach(function(x){var f=x.querySelector('iframe');"
         "try{f.contentDocument.querySelectorAll('video').forEach(function(v){"
         "vids.push(v.paused?'paused':'playing')})}catch(e){vids.push('noaccess')}});"
         "return JSON.stringify({t:(document.getElementById('chapter-title').textContent||'').slice(0,26),"
         "widgets:ws.length,videos:vids.join(','),"
         "fatal:document.getElementById('fatal').hidden?null:document.getElementById('fatal').textContent})})()")

spines = [int(x) for x in sys.argv[1:]] or list(range(6, 18))
fresh_socket()
for i in spines:
    js(f"loadChapter({i}); 'ok'")
    time.sleep(3.5)
    fresh_socket()
    print(f"spine {i:>2}: {js(PROBE)}", flush=True)
