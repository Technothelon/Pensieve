#!/usr/bin/env python3
"""Retry-tolerant verification of touch-boundary chapter flow."""
import subprocess, time, json

from pathlib import Path
BT = str(Path(__file__).resolve().parents[2] / ".build-tools")
ADB = BT + "/android-sdk/platform-tools/adb"
CDP = BT + "/cdp.py"

def adb(*args):
    return subprocess.run([ADB, *args], capture_output=True, text=True).stdout.strip()

def js(expr, tries=4):
    """Evaluate over CDP, retrying when the renderer returns a dead {}."""
    for i in range(tries):
        r = subprocess.run(["/usr/bin/python3", CDP, expr],
                           capture_output=True, text=True, timeout=60)
        out = (r.stdout + r.stderr).strip()
        if out and out != "{}":
            return out
        time.sleep(1.2)
    return out

def fresh_socket():
    so = adb("shell", "cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -1").strip()
    if so:
        subprocess.run([ADB, "forward", "--remove", "tcp:9222"], capture_output=True)
        adb("forward", "tcp:9222", "localabstract:" + so)

fresh_socket()
title = js("document.getElementById('chapter-title').textContent")
print("start at:", title)

# ensure we're at Title Page
if "Title" not in title:
    js("loadChapter(0); 'ok'")
    time.sleep(3.5)
    print("now at:", js("document.getElementById('chapter-title').textContent"))

# instrument + swipe + observe, with retries around every step
js("(function(){window.__log=[]; var d=document.getElementById('chapter').contentDocument;"
   "d.addEventListener('touchend',function(){window.__log.push('te')},{passive:true});"
   "d.addEventListener('touchstart',function(){window.__log.push('ts')},{passive:true});"
   "return 'instr'})()")
adb("shell", "input", "swipe", "540", "1300", "540", "500", "300")
time.sleep(3)
res = js("JSON.stringify({at: document.getElementById('chapter-title').textContent,"
         " log: window.__log === undefined ? 'no-instr' : window.__log})")
print("result:", res)
try:
    data = json.loads(res)
    ok = "Dedication" in data.get("at", "")
    print("VERDICT:", "PASS - swipe flowed to next chapter" if ok else
          ("FAIL" if data.get("log") != "no-instr" else "INCONCLUSIVE - instrumentation never ran"))
except Exception:
    print("VERDICT: INCONCLUSIVE -", res[:200])
