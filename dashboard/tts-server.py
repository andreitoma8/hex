#!/usr/bin/env python3
"""Warm local voice for Hex's Listen (the Model page read aloud, karaoke style).

Spawned by `hex dashboard` when Kokoro is installed (`pip install kokoro soundfile`):
loads the model ONCE, then serves `POST /speak` on 127.0.0.1:

    {"text": "One sentence.", "speed": 1.0}
 -> {"sample_rate": 24000, "duration": 1.9, "audio": "<base64 16-bit WAV>",
     "tokens": [{"text": "One", "start": 0.27, "end": 0.45}, ...]}

Token times are Kokoro's own per-word timestamps (English), so the dashboard can
light each word up as it is spoken. Everything stays on this machine: the text
never leaves it, and the model is freed when `hex dashboard` exits.

Usage: tts-server.py <port>
Env:   HEX_TTS_VOICE  (default "af_heart")
       HEX_TTS_DEVICE (default: cuda when available, else cpu)
"""
import base64
import io
import json
import os
import sys
import warnings
from http.server import BaseHTTPRequestHandler, HTTPServer

VOICE = os.environ.get("HEX_TTS_VOICE", "af_heart")
SAMPLE_RATE = 24000
MAX_CHARS = 2000


def main() -> int:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8865
    warnings.filterwarnings("ignore")
    try:
        import numpy as np
        import soundfile as sf
        import torch
        from kokoro import KPipeline
    except Exception as e:  # noqa: BLE001 — any import failure means "no voice"
        sys.stderr.write(f"hex-tts: Kokoro not available ({e})\n")
        return 1

    device = os.environ.get("HEX_TTS_DEVICE") or ("cuda" if torch.cuda.is_available() else "cpu")
    pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M", device=device)

    def speak(text: str, speed: float) -> dict:
        chunks, tokens, offset = [], [], 0.0
        for result in pipeline(text, voice=VOICE, speed=speed):
            if result.audio is None:
                continue
            audio = result.audio.detach().cpu().numpy() if hasattr(result.audio, "detach") else np.asarray(result.audio)
            for t in result.tokens or []:
                if t.start_ts is None or t.end_ts is None:
                    tokens.append({"text": t.text, "start": None, "end": None})
                else:
                    tokens.append({"text": t.text, "start": round(offset + t.start_ts, 3), "end": round(offset + t.end_ts, 3)})
            chunks.append(audio)
            offset += len(audio) / SAMPLE_RATE
        audio = np.concatenate(chunks) if chunks else np.zeros(1, dtype=np.float32)
        buf = io.BytesIO()
        sf.write(buf, audio, SAMPLE_RATE, format="WAV", subtype="PCM_16")
        return {
            "sample_rate": SAMPLE_RATE,
            "duration": round(len(audio) / SAMPLE_RATE, 3),
            "audio": base64.b64encode(buf.getvalue()).decode("ascii"),
            "tokens": tokens,
        }

    speak("Ready.", 1.0)  # warm up, so the first real sentence is quick

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):  # silence per-request logging
            pass

        def _json(self, code: int, payload: dict) -> None:
            body = json.dumps(payload).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path == "/health":
                self._json(200, {"ok": True, "voice": VOICE, "device": device})
            else:
                self._json(404, {"error": "not found"})

        def do_POST(self):
            if self.path != "/speak":
                self._json(404, {"error": "not found"})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                req = json.loads(self.rfile.read(length) or b"{}")
                text = str(req.get("text", "")).strip()[:MAX_CHARS]
                speed = min(2.0, max(0.5, float(req.get("speed", 1.0))))
                if not text:
                    self._json(400, {"error": "empty text"})
                    return
                self._json(200, speak(text, speed))
            except Exception as e:  # noqa: BLE001 — report, keep serving
                self._json(500, {"error": str(e)})

    server = HTTPServer(("127.0.0.1", port), Handler)
    sys.stderr.write(f"hex-tts: Kokoro voice '{VOICE}' ready on {device}, listening on 127.0.0.1:{port}\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
