const { spawn, execFile, execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app } = require('electron');

const RELEASES = 'https://github.com/yt-dlp/yt-dlp/releases';
const ENGINE_ZIP = 'yt-dlp_win.zip';
const TAR = path.join(process.env.SystemRoot || 'C:\Windows', 'System32', 'tar.exe');

function bundledBinDir() {
  return app.isPackaged ? path.join(process.resourcesPath, 'bin') : path.join(__dirname, '..', 'resources', 'bin');
}

function enginesRoot() {
  return path.join(app.getPath('userData'), 'engine');
}

function readVersion(dir) {
  try {
    return fs.readFileSync(path.join(dir, 'version.txt'), 'utf8').trim() || null;
  } catch {
    return null;
  }
}

function resolveEngine() {
  const bundledDir = path.join(bundledBinDir(), 'yt-dlp');
  let best = { dir: bundledDir, version: readVersion(bundledDir) };
  let names = [];
  try {
    names = fs.readdirSync(enginesRoot());
  } catch {}
  for (const name of names) {
    const dir = path.join(enginesRoot(), name);
    const version = readVersion(dir);
    if (!version || !fs.existsSync(path.join(dir, 'yt-dlp.exe'))) continue;
    if (!best.version || version > best.version) best = { dir, version };
  }
  return best;
}

let current = null;

function activeEngine() {
  if (!current) current = resolveEngine();
  return current;
}

function ytdlpPath() {
  return path.join(activeEngine().dir, 'yt-dlp.exe');
}

function engineVersion() {
  return activeEngine().version;
}

function childEnv() {
  return { ...process.env, ELECTRON_RUN_AS_NODE: '1', PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
}

function spawnYtdlp(args) {
  return spawn(ytdlpPath(), args, { env: childEnv(), windowsHide: true });
}

function killTree(proc) {
  if (!proc || proc.exitCode !== null || !proc.pid) return;
  try {
    execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } catch {
    try {
      proc.kill();
    } catch {}
  }
}

function collect(args, { timeout = 0, onSpawn } = {}) {
  return new Promise((resolve) => {
    const proc = spawnYtdlp(args);
    onSpawn?.(proc);
    const out = [];
    const err = [];
    let timer = null;
    if (timeout) timer = setTimeout(() => killTree(proc), timeout);
    proc.stdout.on('data', (d) => out.push(d));
    proc.stderr.on('data', (d) => err.push(d));
    proc.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout: '', stderr: String(e.message) });
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') });
    });
  });
}

async function download(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

function extract(zipPath, dest) {
  return new Promise((resolve, reject) => {
    execFile(TAR, ['-xf', zipPath, '-C', dest], { windowsHide: true }, (err) => (err ? reject(err) : resolve()));
  });
}

function cleanupEngines() {
  const keep = activeEngine().dir;
  let names = [];
  try {
    names = fs.readdirSync(enginesRoot());
  } catch {}
  for (const name of names) {
    const full = path.join(enginesRoot(), name);
    if (full === keep) continue;
    fs.rm(full, { recursive: true, force: true }, () => {});
  }
}

async function updateEngine() {
  try {
    const res = await fetch(`${RELEASES}/latest`, { redirect: 'manual' });
    const tag = (res.headers.get('location') || '').split('/tag/')[1];
    if (!tag) return { status: 'failed', message: 'Couldn’t check for updates' };
    const installed = engineVersion();
    if (installed && tag <= installed) return { status: 'current' };
    const [zip, sums] = await Promise.all([download(`${RELEASES}/download/${tag}/${ENGINE_ZIP}`), download(`${RELEASES}/download/${tag}/SHA2-256SUMS`)]);
    const line = sums
      .toString('utf8')
      .split(/\r?\n/)
      .find((l) => l.trim().split(/\s+/).pop() === ENGINE_ZIP);
    const expected = line ? line.trim().split(/\s+/)[0].toLowerCase() : null;
    if (!expected || crypto.createHash('sha256').update(zip).digest('hex') !== expected) {
      return { status: 'failed', message: 'The downloaded update didn’t pass verification' };
    }
    fs.mkdirSync(enginesRoot(), { recursive: true });
    const staging = path.join(enginesRoot(), `${tag}.partial`);
    const target = path.join(enginesRoot(), tag);
    const zipPath = path.join(os.tmpdir(), `pluck-${tag}-${crypto.randomUUID()}.zip`);
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true });
    fs.writeFileSync(zipPath, zip);
    try {
      await extract(zipPath, staging);
    } finally {
      fs.rm(zipPath, { force: true }, () => {});
    }
    fs.writeFileSync(path.join(staging, 'version.txt'), tag);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(staging, target);
    current = resolveEngine();
    return { status: 'updated', version: tag };
  } catch (err) {
    return { status: 'failed', message: String(err.message || err) };
  }
}
function commonArgs() {
  return [
    '--no-colors',
    '--encoding',
    'utf-8',
    '--ffmpeg-location',
    bundledBinDir(),
    '--no-js-runtimes',
    '--js-runtimes',
    `node:${process.execPath}`,
    '--socket-timeout',
    '30',
  ];
}

function prepareCookies(settings) {
  const source = settings.cookieSource;
  if (source && source.startsWith('browser:')) {
    return { args: ['--cookies-from-browser', source.slice(8)], done() {} };
  }
  const original = source === 'file' ? settings.cookieFile : null;
  if (!original || !fs.existsSync(original)) return { args: [], done() {} };
  const copy = path.join(os.tmpdir(), `pluck-cookies-${crypto.randomUUID()}.txt`);
  fs.copyFileSync(original, copy);
  return {
    args: ['--cookies', copy],
    done() {
      fs.rm(copy, { force: true }, () => {});
    },
  };
}

function normalizeUrl(input) {
  let text = String(input || '').trim();
  if (!text) throw friendly('invalid', 'Paste a link to get started.');
  if (/^[\w-]{11}$/.test(text)) text = `https://www.youtube.com/watch?v=${text}`;
  if (!/^https?:\/\//i.test(text)) text = `https://${text}`;
  let url;
  try {
    url = new URL(text);
  } catch {
    throw friendly('invalid', "That doesn't look like a valid link.");
  }
  const host = url.hostname.replace(/^www\.|^m\./, '');
  const isYouTube = /(^|\.)youtube\.com$|^youtu\.be$|^youtube-nocookie\.com$/.test(host);
  const listId = url.searchParams.get('list');
  let videoId = url.searchParams.get('v');
  if (host === 'youtu.be') videoId = url.pathname.slice(1).split('/')[0] || null;
  if (isYouTube && /^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)\/?$/.test(url.pathname)) {
    url.pathname = `${url.pathname.replace(/\/$/, '')}/videos`;
  }
  const listUrl = listId ? `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}` : null;
  return { url: url.toString(), isYouTube, videoId, listId, listUrl, mixed: Boolean(isYouTube && videoId && listId) };
}

function friendly(code, message, transient = false) {
  const err = new Error(message);
  err.code = code;
  err.transient = transient;
  return err;
}

function lastErrorLine(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .filter((l) => /^ERROR:/.test(l));
  return lines.length ? lines[lines.length - 1].replace(/^ERROR:\s*(\[[^\]]+\]\s*)?([\w-]{6,}:\s*)?/, '').trim() : '';
}

function classifyError(text) {
  const t = String(text || '');
  const rules = [
    [/could not copy .*cookie database|cookie database is locked|database is locked/i, 'cookies', 'That browser is locking its cookies while it’s open. Close it completely (check the system tray) and try again, or use Firefox.', false],
    [/Failed to decrypt with DPAPI|cannot decrypt v\d+ cookies|app.?bound|encrypted cookies/i, 'cookies', 'That browser encrypts its cookies in a way download tools can’t read. Use Firefox, or export a cookies.txt file.', false],
    [/could not find .*cookies database|could not find .*profile|failed to find .*profile/i, 'cookies', 'Couldn’t find a profile for that browser. Open it once and sign in to YouTube first.', false],
    [/Netscape format cookies file|cookies file .*not found|invalid cookies file|load cookies/i, 'cookies', 'That file isn’t a valid cookies.txt export.', false],
    [/not a bot|confirm you.?re not a bot|Sign in to confirm/i, 'auth', 'YouTube wants to confirm you’re not a bot before it allows this download.', false],
    [/age.?restricted|confirm your age|inappropriate for some users/i, 'auth', 'This video is age-restricted. YouTube only allows it with a signed-in browser.', false],
    [/members.?only|Join this channel/i, 'auth', 'This video is for channel members only.', false],
    [/Private video/i, 'unavailable', 'This video is private.', false],
    [/live event will begin|Premieres in|This live event/i, 'unavailable', 'This video hasn’t premiered yet.', false],
    [FORMAT_ERROR, 'format', 'This quality isn’t available for this video.', false],
    [/is not a valid URL|Unsupported URL/i, 'invalid', 'That link isn’t supported.', false],
    [/The playlist does not exist|playlist does not exist/i, 'unavailable', 'That playlist doesn’t exist or is private.', false],
    [/Video unavailable|not available|has been removed|account associated with this video has been terminated|This video has been removed/i, 'unavailable', 'This video is unavailable.', false],
    [/No space left|Errno 28/i, 'disk', 'Your disk is full. Free up some space and retry.', false],
    [/Permission denied|Errno 13|Access is denied/i, 'disk', 'Can’t write to the download folder. Choose another folder in Settings.', false],
    [/HTTP Error 429|Too Many Requests/i, 'rate', 'YouTube is rate-limiting requests. Waiting before retrying…', true],
    [/HTTP Error 403|Forbidden/i, 'http', 'YouTube refused the connection. Retrying…', true],
    [/getaddrinfo|Failed to resolve|timed out|Connection (reset|refused|aborted)|Remote end closed|IncompleteRead|EOF occurred|SSL|WinError 100(5[34]|60)|Unable to download|network|Read timed out|HTTP Error 5\d\d/i, 'network', 'Connection lost. Retrying…', true],
  ];
  for (const [re, code, message, transient] of rules) {
    if (re.test(t)) return { code, message, transient };
  }
  return { code: 'unknown', message: lastErrorLine(t) || 'Something went wrong.', transient: true };
}

function youtubeThumb(id, size = 'mqdefault') {
  return `https://i.ytimg.com/vi/${id}/${size}.jpg`;
}

const MP4_CODECS = ['avc1', 'av01', 'hev1', 'hvc1', 'vp09', 'vp9', 'vp8'];
const MKV_CODECS = ['av01', 'vp09', 'vp9', 'hev1', 'hvc1', 'avc1', 'vp8'];

function codecRank(order, vcodec) {
  const c = String(vcodec || '').toLowerCase();
  const i = order.findIndex((p) => c.startsWith(p));
  return i === -1 ? order.length : i;
}

function summarizeFormats(info) {
  const duration = info.duration || 0;
  const formats = (info.formats || []).filter((f) => f.format_id && !/storyboard|mhtml/i.test(`${f.format_note} ${f.protocol} ${f.ext}`));
  const sizeOf = (f) => (f ? f.filesize || f.filesize_approx || (f.tbr && duration ? (f.tbr * 1000 * duration) / 8 : 0) : 0);
  const audio = formats.filter((f) => f.vcodec === 'none' && f.acodec && f.acodec !== 'none');
  const byBitrate = (a, b) => (b.abr || b.tbr || 0) - (a.abr || a.tbr || 0);
  const bestAudio = [...audio].sort(byBitrate)[0] || null;
  const bestM4a = audio.filter((f) => f.ext === 'm4a').sort(byBitrate)[0] || bestAudio;
  const videos = formats.filter((f) => f.vcodec && f.vcodec !== 'none' && f.height);
  const groups = new Map();
  for (const f of videos) {
    const res = f.width ? Math.min(f.width, f.height) : f.height;
    if (!groups.has(res)) groups.set(res, []);
    groups.get(res).push(f);
  }
  const qualities = [...groups.entries()]
    .map(([res, list]) => {
      const fps = Math.max(...list.map((f) => f.fps || 0));
      const top = list.filter((f) => (f.fps || 0) === fps);
      const pick = (order) => [...top].sort((a, b) => codecRank(order, a.vcodec) - codecRank(order, b.vcodec) || sizeOf(a) - sizeOf(b))[0];
      const mp4 = pick(MP4_CODECS);
      const mkv = pick(MKV_CODECS);
      const withAudio = (v, a) => sizeOf(v) + (v.acodec && v.acodec !== 'none' ? 0 : sizeOf(a));
      return {
        height: res,
        fps: fps || null,
        hdr: list.some((f) => f.dynamic_range && f.dynamic_range !== 'SDR'),
        size: { mp4: Math.round(withAudio(mp4, bestM4a)) || null, mkv: Math.round(withAudio(mkv, bestAudio)) || null },
      };
    })
    .filter((q) => q.height >= 144)
    .sort((a, b) => b.height - a.height);
  return {
    qualities,
    audio: bestAudio ? { bitrate: Math.round(bestAudio.abr || bestAudio.tbr || 0) || null, size: Math.round(sizeOf(bestAudio)) || null, m4aSize: Math.round(sizeOf(bestM4a)) || null } : null,
  };
}

function pickThumbnail(info) {
  if (info.thumbnail) return info.thumbnail;
  const list = (info.thumbnails || []).filter((t) => t.url);
  return list.length ? list[list.length - 1].url : null;
}

function shapeVideo(info, meta) {
  const { qualities, audio } = summarizeFormats(info);
  return {
    kind: 'video',
    id: info.id,
    url: info.webpage_url || meta.url,
    title: info.title || info.id,
    channel: info.channel || info.uploader || null,
    duration: info.duration || null,
    viewCount: info.view_count || null,
    uploadDate: info.upload_date || null,
    thumbnail: pickThumbnail(info),
    isLive: Boolean(info.is_live || info.live_status === 'is_upcoming'),
    qualities,
    audio,
    playlist: meta.mixed ? { listId: meta.listId, url: meta.listUrl } : null,
  };
}

function shapePlaylist(info, meta) {
  const entries = (info.entries || [])
    .filter((e) => e && (e.id || e.url))
    .map((e, i) => {
      const title = e.title || e.id;
      const unavailable = /^\[(Private|Deleted) video\]$/.test(title) || e.availability === 'private';
      const isYt = meta.isYouTube || /youtube/i.test(e.ie_key || '');
      return {
        index: i + 1,
        id: e.id,
        url: isYt && e.id ? `https://www.youtube.com/watch?v=${e.id}` : e.url,
        title,
        channel: e.channel || e.uploader || null,
        duration: e.duration || null,
        thumbnail: isYt && e.id ? youtubeThumb(e.id) : (e.thumbnails || []).slice(-1)[0]?.url || null,
        available: !unavailable,
      };
    });
  return {
    kind: 'playlist',
    id: info.id,
    url: info.webpage_url || meta.url,
    title: info.title || 'Playlist',
    channel: info.channel || info.uploader || null,
    thumbnail: entries.find((e) => e.available)?.thumbnail || pickThumbnail(info),
    entries,
  };
}

const SPEED_PROFILES = {
  slow: { connections: 1, limit: '1M' },
  normal: { connections: 4, limit: null },
  fast: { connections: 12, limit: null },
};

const FORMAT_ERROR = /Requested format is not available|Only images are available|No video formats found/i;
const DASHY = ['--extractor-args', 'youtube:formats=dashy'];
const probeCache = new Map();

function rememberProbe(id, json, dashy) {
  probeCache.delete(id);
  probeCache.set(id, { json, dashy, at: Date.now() });
  while (probeCache.size > 25) probeCache.delete(probeCache.keys().next().value);
}

function takeProbeInfo(id) {
  const entry = probeCache.get(id);
  probeCache.delete(id);
  return entry || null;
}

let activeProbe = null;

function cancelProbe() {
  if (!activeProbe) return;
  activeProbe.cancelled = true;
  killTree(activeProbe.proc);
  activeProbe = null;
}

async function runProbe(meta, settings, dashy) {
  const cookies = prepareCookies(settings);
  const args = [...commonArgs(), ...cookies.args, ...(dashy ? DASHY : []), '-J', '--flat-playlist', '--no-warnings'];
  if (meta.mixed) args.push('--no-playlist');
  args.push(meta.url);
  const mine = { proc: null, cancelled: false };
  activeProbe = mine;
  const result = await collect(args, { timeout: 180000, onSpawn: (p) => (mine.proc = p) });
  if (activeProbe === mine) activeProbe = null;
  cookies.done(result.code === 0);
  if (mine.cancelled) throw friendly('cancelled', 'Cancelled');
  return result;
}

async function probe(input, settings) {
  const meta = normalizeUrl(input);
  cancelProbe();
  let dashy = true;
  let result = await runProbe(meta, settings, dashy);
  if (result.code !== 0 && FORMAT_ERROR.test(result.stderr)) {
    dashy = false;
    result = await runProbe(meta, settings, dashy);
  }
  if (result.code !== 0 || !result.stdout.trim()) {
    const err = classifyError(result.stderr);
    throw friendly(err.code, err.transient && err.code === 'network' ? 'Couldn’t reach YouTube. Check your connection and try again.' : err.message);
  }
  let info;
  try {
    info = JSON.parse(result.stdout);
  } catch {
    throw friendly('unknown', 'Couldn’t read the response from YouTube.');
  }
  if (info._type === 'playlist') {
    const shaped = shapePlaylist(info, meta);
    if (!shaped.entries.length) throw friendly('unavailable', 'This playlist is empty.');
    return shaped;
  }
  if (info.id && info.formats?.length) rememberProbe(info.id, result.stdout, dashy);
  return shapeVideo(info, meta);
}

function selectionArgs(options, pinned) {
  if (options.mode === 'audio') {
    const fmt = options.audioFormat;
    const sel = fmt === 'm4a' ? 'ba[ext=m4a]/ba/b' : fmt === 'opus' ? 'ba[acodec=opus]/ba/b' : 'ba/b';
    const args = ['-f', pinned ? `${pinned}/${sel}` : sel, '-x', '--audio-format', fmt, '--audio-quality', fmt === 'mp3' ? `${options.audioBitrate}K` : '0', '--embed-metadata'];
    if (fmt === 'mp3') args.push('--postprocessor-args', 'ExtractAudio+ffmpeg_o:-compression_level 7');
    if (fmt !== 'wav') args.push('--embed-thumbnail', '--convert-thumbnails', 'jpg');
    return args;
  }
  const res = options.quality === 'best' ? 'res' : `res:${options.quality}`;
  const sort = options.container === 'mp4' ? `${res},fps,vcodec:h264,acodec:aac` : `${res},fps`;
  const sel = 'bv*+ba/b';
  return [
    '-f',
    pinned ? `${pinned}/${sel}` : sel,
    '-S',
    sort,
    '--merge-output-format',
    options.container,
    '--remux-video',
    options.container,
  ];
}

function fetchInfo(url, cookieArgs, dashy) {
  let proc = null;
  const done = collect([...commonArgs(), ...cookieArgs, ...(dashy ? DASHY : []), '-J', '--no-playlist', '--no-warnings', url], {
    timeout: 120000,
    onSpawn: (p) => (proc = p),
  });
  return { done, proc: () => proc };
}

async function checkAccess(settings, url) {
  const cookies = prepareCookies(settings);
  const { code, stderr } = await collect(
    [...commonArgs(), ...cookies.args, '--simulate', '--no-warnings', '--no-playlist', '--print', 'id', url || 'https://www.youtube.com/watch?v=jNQXAC9IVRw'],
    { timeout: 120000 },
  );
  cookies.done();
  if (code === 0) return { ok: true };
  const err = classifyError(stderr);
  return { ok: false, code: err.code, message: err.message };
}

function speedArgs(profile) {
  const speed = SPEED_PROFILES[profile] || SPEED_PROFILES.normal;
  const args = ['--concurrent-fragments', String(speed.connections)];
  if (speed.limit) args.push('--limit-rate', speed.limit);
  return args;
}

function downloadArgs(job, item, { speed, dashy, infoFile, cookies }) {
  const width = Math.max(2, String(job.total || 1).length);
  const prefix = job.kind === 'playlist' ? `${String(item.index).padStart(width, '0')} - ` : '';
  return [
    ...commonArgs(),
    ...(infoFile ? [] : cookies),
    ...(dashy && !infoFile ? DASHY : []),
    ...speedArgs(speed),
    '--newline',
    '--progress',
    '--no-quiet',
    '--no-simulate',
    '--no-playlist',
    '--no-mtime',
    '--continue',
    '--retries',
    '10',
    '--fragment-retries',
    '10',
    '--retry-sleep',
    'exp=1:10',
    '--print',
    'before_dl:__PLUCK_FMT__%(format_id)s|%(filesize,filesize_approx)s',
    '--print',
    'after_move:__PLUCK_FILE__%(filepath)s',
    '--progress-template',
    'download:__PLUCK_P__%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s|%(progress.filename)s',
    ...selectionArgs(job.options, item.formatId),
    '-P',
    `home:${job.dir}`,
    '-o',
    `${prefix}%(title).150B [%(id)s].%(ext)s`,
    ...(infoFile ? ['--load-info-json', infoFile] : [item.url]),
  ];
}

module.exports = {
  bundledBinDir,
  checkAccess,
  classifyError,
  downloadArgs,
  fetchInfo,
  cleanupEngines,
  engineVersion,
  killTree,
  prepareCookies,
  probe,
  cancelProbe,
  spawnYtdlp,
  takeProbeInfo,
  updateEngine,
};
