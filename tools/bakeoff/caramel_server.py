"""Local HTTP wrapper around Caramel-2 (Apache-2.0, Cloudy) for the TTS bake-off.

Streams 16-bit 48 kHz mono WAV as the model speaks, so run-tts.ts can time the
first audio byte the same way it does for the vendors. One request at a time:
the model is loaded once and is not thread-safe.

  ~/code/caramel-2/.venv/bin/python tools/bakeoff/caramel_server.py
  # then: pnpm bakeoff:tts --yes   (picks it up at http://127.0.0.1:5181)

CARAMEL_DIR points at the caramel-2 checkout (default ~/code/caramel-2).
"""

import json
import os
import struct
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import numpy as np

CARAMEL_DIR = Path(os.environ.get("CARAMEL_DIR", Path.home() / "code" / "caramel-2"))
sys.path.insert(0, str(CARAMEL_DIR))
from caramel import SAMPLE_RATE, VOICES, CaramelEngine  # noqa: E402

PORT = int(os.environ.get("CARAMEL_PORT", "5181"))
MAX_TEXT = 600


def wav_header(sample_rate: int) -> bytes:
    """WAV header with unknown length (0xFFFFFFFF); run-tts.ts fixes the sizes when it saves the file."""
    unknown = 0xFFFFFFFF
    return (
        b"RIFF" + struct.pack("<I", unknown) + b"WAVE"
        + b"fmt " + struct.pack("<IHHIIHH", 16, 1, 1, sample_rate, sample_rate * 2, 2, 16)
        + b"data" + struct.pack("<I", unknown)
    )


def to_pcm16(samples) -> bytes:
    x = np.clip(np.asarray(samples, dtype=np.float32).reshape(-1), -1.0, 1.0)
    return (x * 32767.0).astype("<i2").tobytes()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    engine: CaramelEngine

    def log_message(self, fmt, *args):  # keep text out of the log
        pass

    def _chunk(self, data: bytes) -> None:
        self.wfile.write(f"{len(data):X}\r\n".encode() + data + b"\r\n")
        self.wfile.flush()

    def do_GET(self):
        body = json.dumps({"ok": True, "voices": list(VOICES)}).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/tts":
            self.send_error(404)
            return
        length = int(self.headers.get("content-length", "0"))
        try:
            req = json.loads(self.rfile.read(min(length, 8192)))
            text = str(req["text"])[:MAX_TEXT]
            voice = str(req.get("voice", VOICES[0]))
            if voice not in VOICES:
                raise ValueError(f"voice must be one of {list(VOICES)}")
        except Exception as err:  # bad request body
            body = json.dumps({"error": str(err)}).encode()
            self.send_response(400)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        self.send_response(200)
        self.send_header("content-type", "audio/wav")
        self.send_header("transfer-encoding", "chunked")
        # One connection per request: the server is single-threaded, and an idle
        # keep-alive socket would block the next client until it times out.
        self.send_header("connection", "close")
        self.close_connection = True
        self.end_headers()
        first = True
        for samples in self.engine.stream(text, voice):
            data = to_pcm16(samples)
            if first:
                data = wav_header(SAMPLE_RATE) + data  # header goes with the first audio, not before it
                first = False
            self._chunk(data)
        self.wfile.write(b"0\r\n\r\n")
        self.wfile.flush()


def main() -> None:
    t0 = time.time()
    Handler.engine = CaramelEngine()
    for _ in Handler.engine.stream("Warming up.", VOICES[0]):
        pass
    sys.stdout.reconfigure(line_buffering=True)
    print(f"Caramel-2 loaded in {time.time() - t0:.1f} s, voices {list(VOICES)}")
    print(f"Listening on http://127.0.0.1:{PORT}/tts")
    HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
