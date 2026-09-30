#!/usr/bin/env python3
"""Verify the new feature batch: lazy widgets, highlights, brightness, progress."""
import subprocess, time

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
        subprocess.run([ADB, "forward", "--remove", "tcp:9222"],
                       capture_output=True)   # drop stale forwards
        adb("forward", "tcp:9222", "localabstract:" + so)
    return so

# open reader via UI (ReaderActivity is not exported; MainActivity has no WebView)
import re
adb("shell", "am", "force-stop", "com.bookshelf.reader")
time.sleep(1)
adb("shell", "am", "start", "-n", "com.bookshelf.reader/.MainActivity")
time.sleep(4)
xml = adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
xml = adb("shell", "cat", "/sdcard/ui.xml")
m = re.search(r'text="Harry Potter[^"]*"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', xml)
if not m:
    m = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"[^>]*text="Harry Potter[^"]*"', xml)
if m:
    x = (int(m.group(1)) + int(m.group(3))) // 2
    y = (int(m.group(2)) + int(m.group(4))) // 2
    adb("shell", "input", "tap", str(x), str(y))
# wait for the devtools socket to appear
for _ in range(20):
    time.sleep(1.5)
    if fresh_socket():
        break

print("== 1. lazy playback: Diagon Alley (2 widgets), scroll to top ==")
js("loadChapter(7); 'ok'"); time.sleep(4); fresh_socket()
js("(function(){var w=document.getElementById('chapter').contentWindow; w.scrollTo(0,0); return 'top'})()")
time.sleep(1.5)
print("   at top:", js("(function(){var d=document.getElementById('chapter').contentDocument;var r=[];d.querySelectorAll('.hp-widget').forEach(function(x){var f=x.querySelector('iframe');var s='?';try{s=f.contentDocument.querySelector('video').paused?'paused':'playing'}catch(e){s='novideo'}r.push((f.contentWindow.location.href.split('/widgets/')[1]||'').split('.wdgt')[0]+':'+s)});return JSON.stringify(r)})()"))
print("   scroll to bottom:", js("(function(){var w=document.getElementById('chapter').contentWindow; w.scrollTo(0,9e9); return 'bottom'})()"))
time.sleep(2)
print("   at bottom:", js("(function(){var d=document.getElementById('chapter').contentDocument;var r=[];d.querySelectorAll('.hp-widget').forEach(function(x){var f=x.querySelector('iframe');var s='?';try{s=f.contentDocument.querySelector('video').paused?'paused':'playing'}catch(e){s='novideo'}r.push((f.contentWindow.location.href.split('/widgets/')[1]||'').split('.wdgt')[0]+':'+s)});return JSON.stringify(r)})()"))

print("== 2. global progress indicator ==")
print("  ", js("document.getElementById('page-indicator').textContent"))

print("== 3. brightness dimmer ==")
js("document.getElementById('btn-font').click(); 'open panel'"); time.sleep(0.5)
print("   panel hidden:", js("document.getElementById('aa-panel').hidden"))
js("var b=document.getElementById('brightness'); b.value=45; b.dispatchEvent(new Event('input')); 'set45'")
time.sleep(0.5)
print("   dimmer opacity:", js("document.getElementById('dimmer').style.opacity"))
js("var b=document.getElementById('brightness'); b.value=0; b.dispatchEvent(new Event('input')); 'reset0'")
js("document.getElementById('btn-font').click(); 'close panel'")

print("== 4. highlight: create via programmatic selection ==")
js("loadChapter(4); 'ch4'"); time.sleep(4); fresh_socket()
CREATE = ("(function(){var d=document.getElementById('chapter').contentDocument;"
          "var ps=d.body.querySelectorAll('p'); var p=null;"
          "for(var i=0;i<ps.length;i++){if(ps[i].textContent.trim().length>120){p=ps[i];break}}"
          "if(!p) return 'no para';"
          "var tn=p.firstChild; var r=d.createRange();"
          "r.setStart(tn, 0); r.setEnd(tn, Math.min(60, tn.nodeValue.length));"
          "var sel=d.getSelection(); sel.removeAllRanges(); sel.addRange(r);"
          "return 'selected: '+sel.toString().slice(0,40)})()")
print("  ", js(CREATE))
time.sleep(1.5)   # selectionchange debounce 650ms
print("   sel-bar visible:", js("!document.getElementById('sel-bar').hidden"))
js("document.querySelector('#sel-bar [data-selact=hl-g]').click(); 'green'")
time.sleep(3.5)   # rerender
fresh_socket()
print("   stored:", js("JSON.parse(localStorage.getItem('hp:harry-potter-and-the-sorcerer-s-stone:highlights')||'[]').length"))
print("   painted:", js("document.getElementById('chapter').contentDocument.querySelectorAll('.hp-hl').length"))
print("   painted text:", js("(function(){var h=document.getElementById('chapter').contentDocument.querySelector('.hp-hl'); return h?h.textContent.slice(0,40):'none'})()"))

print("== 5. persistence: reload chapter, highlight repaints ==")
js("loadChapter(5); 'away'"); time.sleep(3)
js("loadChapter(4); 'back'"); time.sleep(4); fresh_socket()
print("   painted after revisit:", js("document.getElementById('chapter').contentDocument.querySelectorAll('.hp-hl').length"))
print("   tap highlight -> bar:", js("(function(){var h=document.getElementById('chapter').contentDocument.querySelector('.hp-hl'); h.dispatchEvent(new MouseEvent('click',{bubbles:true})); return 'tapped'})()"))
time.sleep(0.5)
print("   bar visible:", js("!document.getElementById('sel-bar').hidden"))
print("== 6. note flow ==")
js("document.querySelector('#sel-bar [data-selact=note]').click(); 'note'")
time.sleep(0.5)
print("   overlay:", js("!document.getElementById('note-overlay').hidden"))
js("document.getElementById('note-text').value='Dursleys are awful'; document.getElementById('note-save').click(); 'saved'")
time.sleep(3.5); fresh_socket()
print("   note stored:", js("(function(){var a=JSON.parse(localStorage.getItem('hp:harry-potter-and-the-sorcerer-s-stone:highlights')); return JSON.stringify(a.map(function(h){return {note:h.note||null}}))})()"))
print("   note underline class:", js("document.getElementById('chapter').contentDocument.querySelectorAll('.hp-note').length"))
print("== 7. delete highlight ==")
js("(function(){var h=document.getElementById('chapter').contentDocument.querySelector('.hp-hl'); h.dispatchEvent(new MouseEvent('click',{bubbles:true})); return 'tap'})()")
time.sleep(0.5)
js("document.querySelector('#sel-bar [data-selact=del]').click(); 'del'")
time.sleep(3.5); fresh_socket()
print("   remaining stored:", js("JSON.parse(localStorage.getItem('hp:harry-potter-and-the-sorcerer-s-stone:highlights')||'[]').length"))
print("   remaining painted:", js("document.getElementById('chapter').contentDocument.querySelectorAll('.hp-hl').length"))
print("== 8. fatal errors during session ==")
print("   fatal:", js("document.getElementById('fatal').hidden ? 'none' : document.getElementById('fatal').textContent"))
