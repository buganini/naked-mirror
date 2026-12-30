#!/usr/bin/env python3
"""Serve the project for local development, telling the browser to cache nothing.

A plain `python3 -m http.server` lets the browser keep old copies of the scripts and the stylesheet, so
an edit may not show after a reload. (The deployed site does not need this: its URLs carry the commit.)

    python3 tools/serve.py [port]      # default 8731

When ONNX Runtime is installed for this Python (`make run` sees to that), the server also runs the pose
models it finds for the page (RTMW3D in `.cache/rtmw/`, NLF in `.cache/nlf/`), which is several times
faster than running them in the browser:

    GET  /infer               what can be run here: {"models": [...], "providers": [...]}
    POST /infer?model=<file>  body: the crop as RGBA bytes (288×384 for RTMW3D, 256×256 for NLF); answer:
                              133×3 keypoints then 133 scores, 32-bit floats; the backend used is in the
                              X-Provider header

It listens on 127.0.0.1 only, so the camera's frames never leave this computer.
"""
import json
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
# Each model: where its file is kept, the crop it is shown (width, height), and what is taken from and
# divided into each colour before it goes in. RTMW3D's 16-bit files are left out: they lose depth on a GPU
# (see NOTES.md). NLF's file is made by tools/convert-nlf.py and takes the colours as they are.
MODELS = {
    'rtmw3d-l-fp32.onnx': ('rtmw', (288, 384), [123.675, 116.28, 103.53], [58.395, 57.12, 57.375]),
    'nlf-s.onnx': ('nlf', (256, 256), [0, 0, 0], [1, 1, 1]),
}


def place(file):
    return ROOT / '.cache' / MODELS[file][0] / file

try:
    import numpy as np
    import onnxruntime as ort
except ImportError:
    ort = None

# Backends in the order tried. CoreML needs its newer model format to be fast; the CPU always works but
# manages only a few frames a second.
WANTED = [
    ('CoreMLExecutionProvider', {'ModelFormat': 'MLProgram', 'MLComputeUnits': 'ALL'}),
    ('CUDAExecutionProvider', {}),
    ('CPUExecutionProvider', {}),
]
sessions = {}
lock = threading.Lock()


def providers():
    have = ort.get_available_providers()
    return [(name, options) for name, options in WANTED if name in have]


def session(file):
    with lock:
        if file not in sessions:
            ort.set_default_logger_severity(3)
            made = ort.InferenceSession(str(place(file)), providers=providers())
            print(f'{file} on {made.get_providers()[0]}', flush=True)
            sessions[file] = (made, threading.Lock())
        return sessions[file]


def infer(file, rgba):
    made, one = session(file)
    _, (width, height), mean, spread = MODELS[file]
    pixels = np.frombuffer(rgba, np.uint8).reshape(height, width, 4)[:, :, :3].astype(np.float32)
    pixels = (pixels - np.array(mean, np.float32)) / np.array(spread, np.float32)
    with one:  # one frame at a time through a model
        answer = dict(zip([o.name for o in made.get_outputs()], made.run(None, {made.get_inputs()[0].name: pixels.transpose(2, 0, 1)[None]})))
    body = answer['keypoints'].astype('<f4').tobytes() + answer['scores'].astype('<f4').tobytes()
    return body, made.get_providers()[0].replace('ExecutionProvider', '')


class Fresh(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def answer(self, code, body, kind, **headers):
        self.send_response(code)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        for name, value in headers.items():
            self.send_header(name.replace('_', '-'), value)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if urlparse(self.path).path != '/infer':
            return super().do_GET()
        if not ort:
            return self.answer(404, b'ONNX Runtime is not installed', 'text/plain')
        found = sorted(file for file in MODELS if place(file).is_file())
        self.answer(200, json.dumps({'models': found, 'providers': [name for name, _ in providers()]}).encode(), 'application/json')

    def do_POST(self):
        url = urlparse(self.path)
        file = parse_qs(url.query).get('model', [''])[0]
        if url.path != '/infer' or not ort or file not in MODELS or not place(file).is_file():
            return self.answer(404, b'no such model here', 'text/plain')
        width, height = MODELS[file][1]
        if int(self.headers.get('Content-Length', 0)) != width * height * 4:
            return self.answer(400, f'expected {width}x{height} RGBA'.encode(), 'text/plain')
        try:
            body, provider = infer(file, self.rfile.read(width * height * 4))
        except Exception as error:  # the page falls back to running the model itself
            print(error, flush=True)
            return self.answer(500, str(error).encode(), 'text/plain')
        self.answer(200, body, 'application/octet-stream', X_Provider=provider)

    def log_message(self, format, *args):
        if '/infer' not in str(args[0] if args else ''):  # a line per frame would bury everything else
            super().log_message(format, *args)


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8731
    print(f'http://localhost:{port}/  (serving {ROOT}, nothing cached)')
    print('Pose models run here: ' + ', '.join(name for name, _ in providers()) if ort else 'Pose models run in the browser (no ONNX Runtime for this Python; `make run` installs it)', flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), partial(Fresh, directory=str(ROOT))).serve_forever()
