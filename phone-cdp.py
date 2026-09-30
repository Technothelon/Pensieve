#!/usr/bin/env python3
"""Minimal CDP client for the app's debuggable WebView.
Usage: cdp.py "<js expression>"
Evaluates JS in the first page and prints the JSON result."""
import base64
import json
import os
import socket
import struct
import sys
import urllib.request

def get_page_ws():
    pages = json.load(urllib.request.urlopen("http://127.0.0.1:9228/json"))
    page = next(p for p in pages if p["type"] == "page")
    return page["webSocketDebuggerUrl"]

class WS:
    def __init__(self, url):
        host, port, path = self.parse(url)
        self.sock = socket.create_connection((host, port), timeout=8)
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall((
            f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\n"
            "Upgrade: websocket\r\nConnection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
        ).encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.sock.recv(4096)
        assert b"101" in buf.split(b"\r\n")[0], buf[:100]

    @staticmethod
    def parse(url):
        rest = url[len("ws://"):]
        hostport, path = rest.split("/", 1)
        host, port = hostport.split(":")
        return host, int(port), "/" + path

    def send(self, text):
        data = text.encode()
        mask = os.urandom(4)
        header = bytearray([0x81])  # FIN + text
        n = len(data)
        if n < 126: header.append(0x80 | n)
        elif n < 65536: header += bytes([0x80 | 126]) + struct.pack(">H", n)
        else: header += bytes([0x80 | 127]) + struct.pack(">Q", n)
        header += mask
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        self.sock.sendall(bytes(header) + masked)

    def recv_msg(self):
        def read(n):
            b = b""
            while len(b) < n:
                chunk = self.sock.recv(n - len(b))
                if not chunk: raise EOFError
                b += chunk
            return b
        while True:
            b1, b2 = read(2)
            opcode = b1 & 0x0F
            n = b2 & 0x7F
            if n == 126: n = struct.unpack(">H", read(2))[0]
            elif n == 127: n = struct.unpack(">Q", read(8))[0]
            payload = read(n)
            if opcode in (0x1, 0x0):  # text
                return payload.decode()

    def call(self, msg):
        self.send(json.dumps(msg))
        while True:
            resp = json.loads(self.recv_msg())
            if resp.get("id") == msg["id"]:
                return resp

ws = WS(get_page_ws())
r = ws.call({"id": 1, "method": "Runtime.evaluate",
             "params": {"expression": sys.argv[1], "returnByValue": True, "awaitPromise": True}})
result = r.get("result", {})
if "exceptionDetails" in result:
    print("EXC:", json.dumps(result["exceptionDetails"])[:500])
else:
    print(json.dumps(result.get("result", {}).get("value")))
