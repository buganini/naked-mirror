#!/usr/bin/env python3
"""Serve the project for local development, telling the browser to cache nothing.

A plain `python3 -m http.server` lets the browser keep old copies of the scripts and the stylesheet, so
an edit may not show after a reload. (The deployed site does not need this: its URLs carry the commit.)

    python3 tools/serve.py [port]      # default 8731
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Fresh(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8731
    root = Path(__file__).resolve().parent.parent
    print(f'http://localhost:{port}/  (serving {root}, nothing cached)')
    ThreadingHTTPServer(('127.0.0.1', port), partial(Fresh, directory=str(root))).serve_forever()
