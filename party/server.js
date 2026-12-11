const express = require('express');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(process.env.PARTY_DIR || os.tmpdir(), 'fishpog-party');
const MAX_PARTY_BYTES = (+process.env.MAX_PARTY_MB || 800) * 1024 * 1024;
const MAX_TRACKS = 300;
const IDLE_MS = 12 * 3600 * 1000;
const EXTS = new Set(['.mp3', '.m4a', '.aac', '.ogg', '.opus', '.wav', '.flac']);
const VIDEO_EXTS = new Set(['.mp4', '.m4v']); // only the audio track is kept
const MAX_FILE_BYTES = (+process.env.MAX_FILE_MB || 500) * 1024 * 1024;
let FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
if (!process.env.FFMPEG_PATH) { try { FFMPEG = require('ffmpeg-static') || 'ffmpeg'; } catch { /* fall back to ffmpeg on PATH */ } }
const COVER_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const EMOJI = new Set(['🔥', '❤️', '😭', '🙌', '💀', '🤯']);

fs.rmSync(ROOT, { recursive: true, force: true });
fs.mkdirSync(ROOT, { recursive: true });

const parties = new Map();
const rid = (n) => crypto.randomBytes(n).toString('base64url');
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);

function publicState(p) {
  return {
    tracks: p.tracks.map((t) => ({ id: t.id, title: t.title, artist: t.artist, cover: !!t.cover })),
    current: p.current, playing: p.playing, pos: p.pos, at: p.at,
    gate: p.gate ? { n: p.gate.n, id: p.gate.id, ready: p.gate.ready.size, total: p.clients.size } : null,
    open: p.open, name: p.name, now: Date.now(),
    listeners: [...p.clients].map((c) => ({ n: c.nick || 'guest', h: c.isHost })),
  };
}
function broadcast(p) {
  const msg = JSON.stringify({ t: 'state', s: publicState(p) });
  for (const c of p.clients) if (c.readyState === 1) c.send(msg);
}
function emit(p, obj, except) {
  const msg = JSON.stringify(obj);
  for (const c of p.clients) if (c !== except && c.readyState === 1) c.send(msg);
}
function ffmpeg(args) {
  return new Promise((resolve) => {
    let err = '';
    const c = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    c.stderr.on('data', (d) => { err = (err + d).slice(-3000); });
    c.on('error', (e) => resolve({ code: -1, missing: e.code === 'ENOENT', err: String(e) }));
    c.on('close', (code) => resolve({ code, err }));
  });
}
// pulls the first audio stream out of a video file into an .m4a, copying it when possible
async function extractAudio(src, dst) {
  const base = ['-y', '-v', 'error', '-i', src, '-map', '0:a:0', '-vn', '-movflags', '+faststart'];
  let r = await ffmpeg([...base, '-c:a', 'copy', dst]);
  if (r.missing) return { missing: true };
  if (r.code !== 0) {
    if (/matches no streams|Stream map/i.test(r.err)) return { noAudio: true };
    fs.rmSync(dst, { force: true });
    r = await ffmpeg([...base, '-c:a', 'aac', '-b:a', '192k', dst]);
  }
  return r.code === 0 ? { ok: true } : { failed: true, err: r.err };
}
// Start gate: a track only starts from 0 once every listener has it downloaded (or GATE_MS passes),
// and then starts at one shared moment a few hundred ms ahead, so nobody is dropped in late and silent.
const GATE_MS = +process.env.GATE_MS || 8000;
const START_DELAY_MS = 350;
function openGate(p, g) {
  if (p.gate !== g) return;
  clearTimeout(g.timer);
  p.gate = null;
  p.playing = true; p.pos = 0; p.at = Date.now() + START_DELAY_MS;
  broadcast(p);
}
function checkGate(p) {
  const g = p.gate;
  if (!g) return;
  for (const c of p.clients) if (!g.ready.has(c)) return;
  openGate(p, g);
}
function stopGate(p) {
  if (p.gate) { clearTimeout(p.gate.timer); p.gate = null; }
}
function startGate(p) {
  stopGate(p);
  const t = p.tracks[p.current];
  if (!t) return;
  p.gateN = (p.gateN || 0) + 1;
  const g = { n: p.gateN, id: t.id, ready: new Set(), timer: null };
  g.timer = setTimeout(() => openGate(p, g), GATE_MS);
  p.gate = g;
  p.playing = false; p.pos = 0; p.at = Date.now();
}
const livePos = (p) => (p.playing ? p.pos + (Date.now() - p.at) / 1000 : p.pos);

const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public')));
app.get('/p/:id', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.post('/api/party', express.json(), (req, res) => {
  const id = rid(6);
  const host = rid(16);
  const dir = path.join(ROOT, id);
  fs.mkdirSync(dir);
  parties.set(id, {
    id, host, dir, name: clean(req.body && req.body.name, 40), tracks: [], bytes: 0, clients: new Set(),
    current: 0, playing: false, pos: 0, at: Date.now(), open: false, last: Date.now(),
  });
  res.json({ id, host });
});

app.get('/api/party/:id', (req, res) => {
  const p = parties.get(req.params.id);
  if (!p) return res.status(404).json({ error: 'gone' });
  res.json({ name: p.name, tracks: p.tracks.length });
});

app.put('/api/party/:id/track', (req, res) => {
  const p = parties.get(req.params.id);
  if (!p) return res.status(404).json({ error: 'no such party' });
  if (req.query.host !== p.host) return res.status(403).json({ error: 'not host' });
  const fname = path.basename(String(req.query.name || 'track'));
  const ext = path.extname(fname).toLowerCase();
  const isVideo = VIDEO_EXTS.has(ext);
  if (!EXTS.has(ext) && !isVideo) return res.status(415).json({ error: 'unsupported file type' });
  if (p.tracks.length >= MAX_TRACKS) return res.status(413).json({ error: 'too many tracks' });
  const file = `${rid(8)}${ext}`;
  const full = path.join(p.dir, file);
  const out = fs.createWriteStream(full);
  let size = 0, dead = false;
  const fail = (code, msg) => {
    if (dead) return;
    dead = true;
    req.unpipe(out); out.destroy(); fs.rm(full, () => {});
    if (!res.headersSent) res.set('Connection', 'close').status(code).json({ error: msg });
    req.resume();
  };
  req.on('data', (d) => {
    size += d.length;
    if (size > MAX_FILE_BYTES) fail(413, 'file too large');
    else if (!isVideo && p.bytes + size > MAX_PARTY_BYTES) fail(413, 'party storage full');
  });
  req.on('error', () => fail(400, 'upload failed'));
  req.on('aborted', () => fail(400, 'upload aborted'));
  req.pipe(out);
  out.on('error', () => fail(500, 'write failed'));
  out.on('finish', async () => {
    if (dead) return;
    dead = true;
    let stored = file, storedSize = size;
    const drop = (...names) => names.forEach((n) => fs.rm(path.join(p.dir, n), { force: true }, () => {}));
    if (isVideo) {
      const audio = rid(8) + '.m4a';
      const r = await extractAudio(full, path.join(p.dir, audio));
      if (r.missing) {
        console.warn('ffmpeg not found, keeping the video file as is');
      } else {
        drop(file);
        if (r.noAudio) { drop(audio); return res.status(422).json({ error: 'no audio track in that file' }); }
        if (!r.ok) { drop(audio); console.warn('ffmpeg failed:', r.err); return res.status(422).json({ error: "couldn't read the audio from that file" }); }
        stored = audio;
        try { storedSize = fs.statSync(path.join(p.dir, audio)).size; } catch { drop(audio); return res.status(500).json({ error: 'write failed' }); }
      }
    }
    if (p.bytes + storedSize > MAX_PARTY_BYTES) { drop(stored); return res.status(413).json({ error: 'party storage full' }); }
    p.bytes += storedSize;
    const id = rid(5);
    p.tracks.push({
      id,
      title: clean(req.query.title, 120) || fname.replace(/\.[^.]+$/, ''),
      artist: clean(req.query.artist, 120), file: stored, cover: null,
    });
    p.last = Date.now();
    broadcast(p);
    res.json({ ok: true, id });
  });
});

app.put('/api/party/:id/track/:tid/cover', express.raw({ type: () => true, limit: '6mb' }), (req, res) => {
  const p = parties.get(req.params.id);
  const t = p && p.tracks.find((x) => x.id === req.params.tid);
  if (!t) return res.status(404).json({ error: 'no such track' });
  if (req.query.host !== p.host) return res.status(403).json({ error: 'not host' });
  const ct = String(req.headers['content-type'] || '').split(';')[0];
  if (!COVER_TYPES[ct] || !Buffer.isBuffer(req.body) || !req.body.length) return res.status(415).json({ error: 'bad cover' });
  const file = rid(8) + COVER_TYPES[ct];
  fs.writeFile(path.join(p.dir, file), req.body, (err) => {
    if (err) return res.status(500).json({ error: 'write failed' });
    t.cover = { file, type: ct };
    broadcast(p);
    res.json({ ok: true });
  });
});

app.get('/api/party/:id/track/:tid', (req, res) => {
  const p = parties.get(req.params.id);
  const t = p && p.tracks.find((x) => x.id === req.params.tid);
  if (!t) return res.status(404).end();
  res.sendFile(path.join(p.dir, t.file), { headers: { 'Cache-Control': 'private, max-age=3600' } });
});
app.get('/api/party/:id/cover/:tid', (req, res) => {
  const p = parties.get(req.params.id);
  const t = p && p.tracks.find((x) => x.id === req.params.tid);
  if (!t || !t.cover) return res.status(404).end();
  res.sendFile(path.join(p.dir, t.cover.file), { headers: { 'Content-Type': t.cover.type, 'Cache-Control': 'private, max-age=3600' } });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://x');
  const p = parties.get(url.searchParams.get('party'));
  if (!p) { ws.send(JSON.stringify({ t: 'gone' })); return ws.close(); }
  ws.isHost = url.searchParams.get('host') === p.host;
  ws.nick = clean(url.searchParams.get('nick'), 20) || 'guest';
  ws.alive = true;
  ws.lastReact = 0;
  ws.on('pong', () => { ws.alive = true; });
  p.clients.add(ws);
  ws.send(JSON.stringify({ t: 'hello', host: ws.isHost }));
  emit(p, { t: 'join', n: ws.nick }, ws);
  broadcast(p);

  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ping') return ws.send(JSON.stringify({ t: 'pong', c: m.c, s: Date.now() }));
    p.last = Date.now();
    if (m.t === 'react') {
      if (!EMOJI.has(m.e) || Date.now() - ws.lastReact < 100) return;
      ws.lastReact = Date.now();
      return emit(p, { t: 'react', e: m.e, n: ws.nick });
    }
    if (m.t === 'ready') {
      const g = p.gate;
      if (g && m.id === g.id && m.n === g.n && !g.ready.has(ws)) {
        g.ready.add(ws);
        checkGate(p);
        if (p.gate) broadcast(p);
      }
      return;
    }
    if (m.t === 'ended') {
      if (m.i === p.current && p.playing) {
        if (p.current + 1 < p.tracks.length) { p.current++; startGate(p); }
        else { p.playing = false; p.pos = 0; p.at = Date.now(); }
        broadcast(p);
      }
      return;
    }
    if (!(ws.isHost || p.open)) return;
    const n = p.tracks.length;
    switch (m.t) {
      case 'play': {
        if (!n) return;
        const pos = Math.max(0, +m.pos || 0);
        if (pos < 0.5) startGate(p);
        else { stopGate(p); p.pos = pos; p.at = Date.now(); p.playing = true; }
        break;
      }
      case 'pause': stopGate(p); p.pos = Math.max(0, livePos(p)); p.at = Date.now(); p.playing = false; break;
      case 'seek': stopGate(p); p.pos = Math.max(0, +m.pos || 0); p.at = Date.now(); break;
      case 'select':
        if (!Number.isInteger(m.i) || m.i < 0 || m.i >= n) return;
        p.current = m.i; startGate(p); break;
      case 'move': {
        const { from, to } = m;
        if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= n || to >= n || from === to) return;
        const cur = p.tracks[p.current];
        p.tracks.splice(to, 0, p.tracks.splice(from, 1)[0]);
        p.current = Math.max(0, p.tracks.indexOf(cur));
        break;
      }
      case 'open': if (!ws.isHost) return; p.open = !!m.v; break;
      default: return;
    }
    broadcast(p);
  });
  ws.on('close', () => { p.clients.delete(ws); checkGate(p); broadcast(p); });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; ws.ping();
  }
  const now = Date.now();
  for (const [id, p] of parties) {
    if (!p.clients.size && now - p.last > IDLE_MS) {
      stopGate(p);
      fs.rm(p.dir, { recursive: true, force: true }, () => {});
      parties.delete(id);
    }
  }
}, 30000);

server.listen(PORT, () => console.log('party listening on', PORT));
