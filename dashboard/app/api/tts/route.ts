import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { outDir } from '@/lib/server/workspace';
import { TTS_INSTALL, TTS_SETUP, ttsServerUrl } from '../../../../src/core/tts';

export const dynamic = 'force-dynamic';

const MAX_CHARS = 2000;
const MAX_CACHED = 2000;
const VOICE = process.env.HEX_TTS_VOICE || 'af_heart';

/** Only the dashboard's own pages may spend the voice (no cross-site POSTs). */
function crossSite(req: NextRequest): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return true;
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== req.headers.get('host');
  } catch {
    return true;
  }
}

/** Keep the cache bounded: past MAX_CACHED sentences, drop the oldest tenth. */
function prune(dir: string) {
  try {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    if (files.length <= MAX_CACHED) return;
    files
      .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => a.t - b.t)
      .slice(0, Math.ceil(MAX_CACHED / 10))
      .forEach(({ f }) => fs.rmSync(path.join(dir, f), { force: true }));
  } catch {
    /* best effort */
  }
}

/**
 * POST { text, speed } → the local voice's audio for one sentence, with per-word timing.
 * Proxies to the Kokoro helper `hex dashboard` started, and caches each sentence under
 * .hex/.cache/tts (the watcher ignores .cache), so listening again is instant.
 */
export async function POST(req: NextRequest) {
  // JSON only: a cross-site form or beacon cannot send it without a CORS preflight, which fails.
  if (!req.headers.get('content-type')?.includes('application/json'))
    return NextResponse.json({ error: 'expected JSON' }, { status: 415 });
  if (crossSite(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { text?: unknown; speed?: unknown };
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, MAX_CHARS) : '';
  const speed = Math.min(2, Math.max(0.5, Number(body.speed) || 1));
  if (!text) return NextResponse.json({ error: 'empty text' }, { status: 400 });

  const key = crypto.createHash('sha1').update(`${VOICE}|${speed}|${text}`).digest('hex');
  const cacheFile = path.join(outDir(), '.cache', 'tts', `${key}.json`);
  try {
    return new NextResponse(fs.readFileSync(cacheFile), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    /* not cached yet */
  }

  const url = ttsServerUrl();
  if (!url)
    return NextResponse.json(
      { error: 'no-voice', message: TTS_SETUP, command: TTS_INSTALL },
      { status: 503 },
    );
  let res: Response;
  try {
    res = await fetch(`${url}/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, speed }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    // Connection refused: the helper is still loading the model (first start downloads it).
    return NextResponse.json(
      { error: 'loading', message: 'The local voice is still loading. Try again in a moment.' },
      { status: 503 },
    );
  }
  const out = await res.text();
  if (!res.ok) return new NextResponse(out, { status: res.status });
  // The player always asks for 1× (speed is applied in the browser), so only that is cached.
  if (speed === 1)
    try {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      fs.writeFileSync(cacheFile, out);
      prune(path.dirname(cacheFile));
    } catch {
      /* a read-only checkout still plays, just uncached */
    }
  return new NextResponse(out, { headers: { 'Content-Type': 'application/json' } });
}
