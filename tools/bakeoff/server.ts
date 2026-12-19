// Bake-off web server: the recording page (/), the reference-typing page
// (/refs) and the TTS listening test (/listen). Standalone on purpose: it is a
// tool for one week, not part of the product, and it must run on a phone over
// the LAN without Clerk.
//
//   pnpm bakeoff:record            # http://localhost:5180 (laptop mic)
//   pnpm bakeoff:record --https    # https://<LAN IP>:5180 for phones (self-signed)
//
// Every URL needs the access key printed at start-up (?k=...). Recordings are
// personal data: they stay in tools/bakeoff/data/ (git-ignored) and speakers
// can delete their own session from the page.

import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { args, DATA, readSession, RECORDINGS, referencePath, ROOT, SESSION_ID, writeJson, type SessionMeta } from './lib/data';
import { decodeWav, durationSec, speechBounds } from './lib/wav';
import { promptById, PROMPTS } from './prompts';
import { TTS_DIR } from './run-tts';
import { TTS_LINES } from './vendors/tts';

const PUBLIC = path.join(ROOT, 'public');
const MAX_WAV_BYTES = 4 * 1024 * 1024; // 45 s of 16 kHz mono is 1.4 MB
const SPEAKER = /^S\d{2,3}$/;
const TEXT_FIELD = /^[\p{L}\p{N} ,.'()/-]{0,60}$/u;

/** Persistent random key, so links stay valid across restarts. */
function storedKey(name: string): string {
  const file = path.join(DATA, `${name}.txt`);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const key = crypto.randomBytes(12).toString('base64url');
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(file, key + '\n', { mode: 0o600 });
  return key;
}

function same(given: unknown, expected: string): boolean {
  return typeof given === 'string' && given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

interface Keys {
  /** Shared with speakers and listeners: record and vote. */
  participant: string;
  /** Ritik only: read every recording and type references. */
  admin: string;
}

function lanAddresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
}

function selfSignedCert(): { key: Buffer; cert: Buffer } {
  const dir = path.join(DATA, 'certs');
  const keyFile = path.join(dir, 'key.pem');
  const certFile = path.join(dir, 'cert.pem');
  if (!fs.existsSync(certFile)) {
    fs.mkdirSync(dir, { recursive: true });
    const san = ['DNS:localhost', 'IP:127.0.0.1', ...lanAddresses().map((ip) => `IP:${ip}`)].join(',');
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30',
      '-keyout', keyFile, '-out', certFile, '-subj', '/CN=bakeoff.local', '-addext', `subjectAltName=${san}`,
    ], { stdio: 'ignore' });
  }
  return { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) };
}

function readBody(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      parts.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

function send(res: http.ServerResponse, status: number, body: unknown, type = 'application/json'): void {
  const data = type === 'application/json' ? JSON.stringify(body) : (body as Buffer | string);
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(data);
}

function nextSpeakerCode(): string {
  const used = fs.existsSync(RECORDINGS)
    ? fs.readdirSync(RECORDINGS).map((d) => Number(/^S(\d+)-/.exec(d)?.[1] ?? 0))
    : [];
  return `S${String(Math.max(0, ...used) + 1).padStart(2, '0')}`;
}

function recordedPrompts(sessionId: string): string[] {
  return PROMPTS.filter((p) => fs.existsSync(path.join(RECORDINGS, sessionId, `${p.id}.wav`))).map((p) => p.id);
}

function sessionPathOk(sessionId: string, promptId?: string): boolean {
  return SESSION_ID.test(sessionId) && (promptId === undefined || !!promptById(promptId));
}

/** Session secrets are only stored server-side, never listed. */
function sessionSecretOk(sessionId: string, given: unknown): boolean {
  const file = path.join(RECORDINGS, sessionId, 'secret.txt');
  return fs.existsSync(file) && same(given, fs.readFileSync(file, 'utf8').trim());
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse, keys: Keys): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://x');
  const given = url.searchParams.get('k') ?? req.headers['x-bakeoff-key'];
  const isAdmin = same(given, keys.admin);
  if (!isAdmin && !same(given, keys.participant)) {
    return send(res, 401, 'Missing or wrong access key. Use the link printed by the server.', 'text/plain; charset=utf-8');
  }
  const parts = url.pathname.split('/').filter(Boolean);
  const method = req.method ?? 'GET';
  const adminOnly = url.pathname === '/refs' || url.pathname === '/api/sessions' || parts[0] === 'audio' || (parts[0] === 'api' && parts[1] === 'reference');
  if (adminOnly && !isAdmin) return send(res, 403, { error: 'this page needs the admin link' });
  const secret = req.headers['x-session-secret'];

  // Pages
  const pages: Record<string, string> = { '': 'record.html', refs: 'refs.html', listen: 'listen.html' };
  if (method === 'GET' && parts.length <= 1 && (parts[0] ?? '') in pages) {
    return send(res, 200, fs.readFileSync(path.join(PUBLIC, pages[parts[0] ?? ''])), 'text/html; charset=utf-8');
  }

  if (method === 'GET' && url.pathname === '/api/prompts') return send(res, 200, PROMPTS);

  if (method === 'POST' && url.pathname === '/api/session') {
    const b = JSON.parse((await readBody(req, 4096)).toString()) as Record<string, unknown>;
    if (b.consent !== true) return send(res, 400, { error: 'consent is required' });
    const device = b.device === 'phone' ? 'phone' : b.device === 'laptop' ? 'laptop' : null;
    if (!device) return send(res, 400, { error: 'device must be laptop or phone' });
    const fields = ['region', 'firstLanguage', 'environment', 'micLabel'] as const;
    for (const f of fields) {
      if (b[f] !== undefined && (typeof b[f] !== 'string' || !TEXT_FIELD.test(b[f] as string))) {
        return send(res, 400, { error: `${f}: letters, numbers and simple punctuation only, up to 60 characters` });
      }
    }
    let speaker = typeof b.speaker === 'string' ? b.speaker.trim().toUpperCase() : '';
    if (speaker && !SPEAKER.test(speaker)) return send(res, 400, { error: 'speaker code looks like S07' });
    if (speaker && !fs.readdirSync(RECORDINGS).some((d) => d.startsWith(`${speaker}-`))) {
      return send(res, 404, { error: `no earlier session for ${speaker}` });
    }
    speaker ||= nextSpeakerCode();
    const sessionId = `${speaker}-${device}`;
    const existing = readSession(sessionId);
    if (existing && !sessionSecretOk(sessionId, secret)) {
      return send(res, 409, { error: `${sessionId} already exists. Continue on the browser that started it, or use another speaker code.` });
    }
    const now = new Date().toISOString();
    const meta: SessionMeta = {
      sessionId,
      speaker,
      device,
      region: String(b.region ?? ''),
      firstLanguage: String(b.firstLanguage ?? ''),
      environment: String(b.environment ?? ''),
      micLabel: typeof b.micLabel === 'string' ? b.micLabel : undefined,
      consentAt: existing?.consentAt ?? now,
      createdAt: existing?.createdAt ?? now,
    };
    writeJson(path.join(RECORDINGS, sessionId, 'session.json'), meta);
    const secretFile = path.join(RECORDINGS, sessionId, 'secret.txt');
    if (!existing) fs.writeFileSync(secretFile, crypto.randomBytes(16).toString('base64url') + '\n', { mode: 0o600 });
    return send(res, 200, { sessionId, speaker, secret: fs.readFileSync(secretFile, 'utf8').trim(), recorded: recordedPrompts(sessionId) });
  }

  if (method === 'DELETE' && parts[0] === 'api' && parts[1] === 'session' && parts[2] && sessionPathOk(parts[2])) {
    if (!isAdmin && !sessionSecretOk(parts[2], secret)) return send(res, 403, { error: 'only the browser that recorded this session can delete it' });
    fs.rmSync(path.join(RECORDINGS, parts[2]), { recursive: true, force: true });
    // Transcripts made from the session go too (results/<kind>/<system>/<session>/).
    for (const kind of ['stt', 'latency']) {
      const dir = path.join(DATA, 'results', kind);
      if (!fs.existsSync(dir)) continue;
      for (const system of fs.readdirSync(dir)) fs.rmSync(path.join(dir, system, parts[2]), { recursive: true, force: true });
    }
    return send(res, 200, { deleted: parts[2] });
  }

  if (method === 'PUT' && parts[0] === 'api' && parts[1] === 'recording' && parts.length === 4) {
    const [, , sessionId, promptId] = parts;
    if (!sessionPathOk(sessionId, promptId) || !readSession(sessionId)) return send(res, 404, { error: 'unknown session or prompt' });
    if (!sessionSecretOk(sessionId, secret)) return send(res, 403, { error: 'session secret missing; reload the page' });
    const body = await readBody(req, MAX_WAV_BYTES);
    let info;
    try {
      const pcm = decodeWav(body);
      if (pcm.sampleRate !== 16000) return send(res, 400, { error: `expected 16 kHz audio, got ${pcm.sampleRate}` });
      const prompt = promptById(promptId)!;
      const dur = durationSec(pcm);
      if (dur > prompt.maxSec + 5) return send(res, 400, { error: `recording is ${dur.toFixed(0)} s, limit ${prompt.maxSec} s` });
      const bounds = speechBounds(pcm);
      info = { durationSec: dur, speechSec: bounds ? bounds.endSec - bounds.startSec : 0 };
    } catch (err) {
      return send(res, 400, { error: err instanceof Error ? err.message : 'bad audio' });
    }
    fs.writeFileSync(path.join(RECORDINGS, sessionId, `${promptId}.wav`), body);
    return send(res, 200, { ok: true, ...info, warning: info.speechSec < 1 ? 'We could hardly hear any speech. Check the mic and try again.' : undefined });
  }

  if (method === 'GET' && url.pathname === '/api/sessions') {
    const sessions = fs.existsSync(RECORDINGS)
      ? fs.readdirSync(RECORDINGS).filter((d) => SESSION_ID.test(d)).sort().map((sessionId) => ({
          sessionId,
          recorded: recordedPrompts(sessionId),
          refs: PROMPTS.filter((p) => fs.existsSync(referencePath(sessionId, p.id))).map((p) => p.id),
        }))
      : [];
    return send(res, 200, sessions);
  }

  if (method === 'GET' && parts[0] === 'audio' && parts.length === 3) {
    const sessionId = parts[1];
    const promptId = parts[2].replace(/\.wav$/, '');
    const file = path.join(RECORDINGS, sessionId, `${promptId}.wav`);
    if (!sessionPathOk(sessionId, promptId) || !fs.existsSync(file)) return send(res, 404, { error: 'not found' });
    return send(res, 200, fs.readFileSync(file), 'audio/wav');
  }

  if (parts[0] === 'api' && parts[1] === 'reference' && parts.length === 4) {
    const [, , sessionId, promptId] = parts;
    if (!sessionPathOk(sessionId, promptId) || !readSession(sessionId)) return send(res, 404, { error: 'unknown session or prompt' });
    const file = referencePath(sessionId, promptId);
    if (method === 'GET') return send(res, 200, { text: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '' });
    if (method === 'PUT') {
      const text = (await readBody(req, 8192)).toString('utf8').trim();
      if (text) fs.writeFileSync(file, text + '\n');
      else fs.rmSync(file, { force: true });
      return send(res, 200, { ok: true });
    }
  }

  if (method === 'GET' && url.pathname === '/api/tts') {
    const all = fs.existsSync(TTS_DIR) ? fs.readdirSync(TTS_DIR).filter((d) => /^[a-z0-9-]+$/.test(d)).sort() : [];
    // The page compares the first two systems; real vendors win over the offline mocks.
    const real = all.filter((d) => !d.startsWith('mock-'));
    const systems = real.length >= 2 ? real : all;
    const clips: Record<string, Record<string, string>> = {};
    for (const s of systems) {
      clips[s] = {};
      for (const f of fs.readdirSync(path.join(TTS_DIR, s))) {
        const m = /^(t\d+)\.(mp3|wav)$/.exec(f);
        if (m) clips[s][m[1]] = f;
      }
    }
    return send(res, 200, { lines: TTS_LINES, clips });
  }

  if (method === 'GET' && parts[0] === 'tts' && parts.length === 3) {
    const [, system, file] = parts;
    if (!/^[a-z0-9-]+$/.test(system) || !/^t\d+\.(mp3|wav)$/.test(file)) return send(res, 404, { error: 'not found' });
    const full = path.join(TTS_DIR, system, file);
    if (!fs.existsSync(full)) return send(res, 404, { error: 'not found' });
    return send(res, 200, fs.readFileSync(full), file.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav');
  }

  if (method === 'POST' && url.pathname === '/api/vote') {
    const b = JSON.parse((await readBody(req, 2048)).toString()) as Record<string, unknown>;
    const id = /^[a-z0-9-]+$/;
    const choice = b.choice;
    if (
      typeof b.lineId !== 'string' || !/^t\d+$/.test(b.lineId) ||
      typeof b.a !== 'string' || !id.test(b.a) || typeof b.b !== 'string' || !id.test(b.b) ||
      (choice !== 'a' && choice !== 'b' && choice !== 'same') ||
      typeof b.listener !== 'string' || !/^[A-Za-z0-9]{1,12}$/.test(b.listener)
    ) {
      return send(res, 400, { error: 'bad vote' });
    }
    const vote = {
      at: new Date().toISOString(),
      listener: b.listener,
      lineId: b.lineId,
      a: b.a,
      b: b.b,
      choice,
      mispronouncedA: b.mispronouncedA === true,
      mispronouncedB: b.mispronouncedB === true,
    };
    fs.mkdirSync(DATA, { recursive: true });
    fs.appendFileSync(path.join(DATA, 'votes.jsonl'), JSON.stringify(vote) + '\n');
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'not found' });
}

function main() {
  const a = args();
  const port = Number(a.get('port') ?? 5180);
  const useHttps = a.has('https');
  const keys: Keys = { participant: storedKey('participant-key'), admin: storedKey('admin-key') };
  const key = keys.participant;
  fs.mkdirSync(RECORDINGS, { recursive: true });
  const handler = (req: http.IncomingMessage, res: http.ServerResponse) => {
    handle(req, res, keys).catch((err) => {
      console.error(err);
      if (!res.headersSent) send(res, 500, { error: 'server error' });
    });
  };
  const server = useHttps ? https.createServer(selfSignedCert(), handler) : http.createServer(handler);
  // Plain HTTP stays on localhost: browsers only allow the mic on https or localhost anyway.
  const hostname = useHttps ? '0.0.0.0' : '127.0.0.1';
  server.listen(port, hostname, () => {
    const scheme = useHttps ? 'https' : 'http';
    console.log(`Bake-off server on ${scheme}://localhost:${port}/?k=${key}`);
    if (useHttps) {
      for (const ip of lanAddresses()) console.log(`  phone (same Wi-Fi): ${scheme}://${ip}:${port}/?k=${key}`);
      console.log('  The certificate is self-signed: tap "Advanced" → "Proceed" once on each phone.');
    } else {
      console.log('  For phones, restart with --https.');
    }
    console.log(`  Listening test (share with listeners): /listen?k=${key}`);
    console.log(`  Admin, do not share: /refs?k=${keys.admin} (play recordings, type references)`);
  });
}

main();
