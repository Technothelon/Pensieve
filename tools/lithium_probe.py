#!/usr/bin/env python3
"""Inspect Lithium (the gold standard) reader over its own CDP socket."""
import json, subprocess, sys, urllib.request, time

from pathlib import Path
BT = str(Path(__file__).resolve().parents[2] / ".build-tools")
ADB = BT + "/android-sdk/platform-tools/adb"
PORT = 9223

def adb(*args):
    return subprocess.run([ADB, *args], capture_output=True, text=True).stdout.strip()

def pages():
    with urllib.request.urlopen(f"http://localhost:{PORT}/json", timeout=10) as r:
        return json.load(r)

def cdp_eval(ws_url, expr, timeout=15):
    """Minimal CDP Runtime.evaluate over websocket (stdlib only)."""
    import base64, socket, struct, hashlib, os
    key = os.urandom(16)
    wskey = base64.b64encode(key).decode()
    host, path = ws_url.split("://", 1)[1].split("/", 1)
    path = "/" + path
    hostname, port = host.split(":")[0], int(host.split(":")[1]) if ":" in host else 80
    ip = socket.gethostbyname(hostname) if not hostname.replace(".", "").isdigit() else hostname
    s = socket.create_connection((ip, PORT if False else port), timeout=timeout)
    req = (f"GET {path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\n"
           f"Connection: Upgrade\r\nSec-WebSocket-Key: {wskey}\r\nSec-WebSocket-Version: 13\r\n\r\n")
    s.send(req.encode())
    resp = b""
    while b"\r\n\r\n" not in resp:
        resp += s.recv(4096)
    def send_msg(payload):
        data = payload.encode()
        header = bytearray([0x81])
        n = len(data)
        mask = os.urandom(4)
        if n < 126: header.append(0x80 | n)
        elif n < 65536: header.append(0x80 | 126); header += struct.pack(">H", n)
        else: header.append(0x80 | 127); header += struct.pack(">Q", n)
        header += mask
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        s.send(bytes(header) + masked)
    def recv_exact(n):
        buf = b""
        while len(buf) < n: buf += s.recv(min(65536, n - len(buf)))
        return buf
    def recv_msg():
        b1, b2 = recv_exact(2)[0:2]
        n = b2 & 0x7F
        if n == 126: n = struct.unpack(">H", recv_exact(2))[0]
        elif n == 127: n = struct.unpack(">Q", recv_exact(8))[0]
        return recv_exact(n).decode("utf-8", "replace")
    msgid = str(time.time())
    send_msg(json.dumps({"id": 1, "method": "Runtime.evaluate",
                         "params": {"expression": expr, "returnByValue": True}}))
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            m = json.loads(recv_msg())
            if m.get("id") == 1:
                r = m.get("result", {}).get("result", {})
                return r.get("value")
        except Exception as e:
            return f"<err {e}>"
    return "<timeout>"

if __name__ == "__main__":
    adb("forward", "--remove", f"tcp:{PORT}")
    so = adb("shell", "cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -1").strip()
    if not so:
        print("no lithium webview socket"); sys.exit(1)
    adb("forward", f"tcp:{PORT}", "localabstract:" + so)
    ps = [p for p in pages() if p.get("type") == "page"]
    if not ps:
        print("no page target"); sys.exit(1)
    expr = sys.argv[1]
    print(cdp_eval(ps[0]["webSocketDebuggerUrl"], expr))
