#!/usr/bin/env python3
"""Deep-dive widget internals: video presence/state + animation activity."""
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

# install rAF counters in every widget frame
INSTALL = ("(function(){var d=document.getElementById('chapter').contentDocument;"
           "d.querySelectorAll('.hp-widget iframe').forEach(function(f,i){"
           "try{f.contentWindow.__raf=0;"
           "var step=function(){f.contentWindow.__raf++;f.contentWindow.requestAnimationFrame(step)};"
           "f.contentWindow.requestAnimationFrame(step)}catch(e){}});return 'installed'})()")

PROBE = ("(function(){var out=[];var d=document.getElementById('chapter').contentDocument;"
         "d.querySelectorAll('.hp-widget').forEach(function(x){"
         "var f=x.querySelector('iframe');var e={};"
         "try{e.bundle=(f.contentWindow.location.href.split('/widgets/')[1]||'').split('.wdgt')[0]}catch(err){e.bundle='?'}"
         "try{var vs=f.contentDocument.querySelectorAll('video');e.vids=[].map.call(vs,function(v){return v.paused?'paused@'+Math.round(v.currentTime):'playing@'+Math.round(v.currentTime)})}catch(err){e.vids='noaccess'}"
         "try{e.anims=f.contentDocument.getAnimations?f.contentDocument.getAnimations().length:'n/a'}catch(err){e.anims='err'}"
         "e.raf=f.contentWindow.__raf;out.push(e)});"
         "return JSON.stringify(out)})()")

for i in [int(x) for x in sys.argv[1:]]:
    js(f"loadChapter({i}); 'ok'")
    time.sleep(4)
    fresh_socket()
    js(INSTALL)
    time.sleep(0.9)
    print(f"== spine {i}: {js(PROBE)}", flush=True)
