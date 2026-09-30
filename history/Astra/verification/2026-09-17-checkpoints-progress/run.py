"""Read-only phone probes. Artifacts stay beside this script; no app data writes."""
import datetime, hashlib, json, pathlib, subprocess, urllib.request

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ns = {}
client = (HERE.parents[0] / 'phone-cdp.py').read_text()
exec(client[:client.index('ws = WS(get_page_ws())')], ns)
pages = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json', timeout=8))
page = next(p for p in pages if p.get('url','').startswith('https://appassets.androidplatform.net/assets/engine/reader.html'))
ws = ns['WS'](page['webSocketDebuggerUrl'])
ws.sock.settimeout(20)
def evaluate(expression, seq):
    r = ws.call({'id':seq,'method':'Runtime.evaluate','params':{'expression':expression,'returnByValue':True,'awaitPromise':True}})['result']
    if 'exceptionDetails' in r:
        raise RuntimeError(json.dumps(r['exceptionDetails']))
    return r.get('result',{}).get('value')
try:
    engine = evaluate("fetch(new URL('reader.js',location.href)).then(r=>r.text())",1)
    local = (ROOT / 'Harry Potter - Hermes/Muse/HP-Library/reader.js').read_bytes()
    data = evaluate((HERE/'probe.js').read_text(),2)
    data['utc'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    data['installedEngineSha256'] = hashlib.sha256(engine.encode()).hexdigest()
    data['localEngineSha256'] = hashlib.sha256(local).hexdigest()
    data['installedMatchesLocal'] = data['installedEngineSha256'] == data['localEngineSha256']
    (HERE/'results.json').write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
    adb = ['/home/technothelon/Software/platform-tools-latest-linux/platform-tools/adb']
    (HERE/'meminfo.txt').write_bytes(subprocess.check_output(adb+['shell','dumpsys','meminfo','com.bookshelf.reader.parity'],timeout=20))
    (HERE/'screen.png').write_bytes(subprocess.check_output(adb+['exec-out','screencap','-p'],timeout=20))
    print(json.dumps(data,indent=2,ensure_ascii=False))
finally:
    ws.sock.close()
