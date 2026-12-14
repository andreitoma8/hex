/**
 * Local text-to-speech for Listen (the Model page read aloud). Like Diane's Whisper, it
 * runs on this machine only: `hex dashboard` starts a warm Kokoro helper
 * (dashboard/tts-server.py) when one is installed, and the dashboard talks to it over
 * 127.0.0.1. The audit text never leaves the machine.
 *
 * Engine: Kokoro (`pip install kokoro soundfile`), which reports when each word is
 * spoken, so the page can light words up as they are read.
 *
 * Node builtins only, so the dashboard can import it across the src/ ↔ dashboard/ line.
 */
import { execFileSync } from 'node:child_process';

export const TTS_SETUP =
  'Listening needs a local voice. Install Kokoro, then restart the dashboard:';
export const TTS_INSTALL = 'pip install kokoro soundfile';

/** A Python that can import Kokoro, or null. */
export interface TtsEngine {
  python: string;
}

/** True when `python` has kokoro and soundfile, without importing them (torch is slow). */
export function pythonHasKokoro(python: string): boolean {
  try {
    execFileSync(
      python,
      [
        '-c',
        'import importlib.util as u, sys; sys.exit(0 if u.find_spec("kokoro") and u.find_spec("soundfile") else 1)',
      ],
      { stdio: 'ignore', timeout: 10_000 },
    );
    return true;
  } catch {
    return false;
  }
}

/** Pythons to try, in order: HEX_TTS_PYTHON (a venv, say), then python3, then python. */
export function ttsCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
  return [env.HEX_TTS_PYTHON, 'python3', 'python'].filter((p): p is string => Boolean(p));
}

export function detectTts(
  env: NodeJS.ProcessEnv = process.env,
  has: (python: string) => boolean = pythonHasKokoro,
): TtsEngine | null {
  for (const python of ttsCandidates(env)) if (has(python)) return { python };
  return null;
}

/** The warm voice helper's base URL, if `hex dashboard` started one. */
export function ttsServerUrl(): string | null {
  return process.env.HEX_TTS_URL || null;
}
