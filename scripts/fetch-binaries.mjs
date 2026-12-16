import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync, rmSync, readdirSync, copyFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const binDir = join(root, 'resources', 'bin');
const force = process.argv.includes('--force');
const TAR = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');

const YTDLP_LATEST = 'https://github.com/yt-dlp/yt-dlp/releases/latest';
const YTDLP_ZIP = 'yt-dlp_win.zip';
const FFMPEG_BASE = 'https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest';
const FFMPEG_ZIP = 'ffmpeg-master-latest-win64-gpl-shared.zip';

async function download(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function expectedHash(sums, name) {
  const line = sums.split(/\r?\n/).find((l) => l.trim().endsWith(name) && l.trim().split(/\s+/).pop().replace(/^\*/, '') === name);
  if (!line) throw new Error(`No checksum listed for ${name}`);
  return line.trim().split(/\s+/)[0].toLowerCase();
}

async function latestYtDlpTag() {
  const res = await fetch(`${YTDLP_LATEST}`, { redirect: 'manual' });
  const tag = (res.headers.get('location') || '').split('/tag/')[1];
  if (!tag) throw new Error('Could not resolve the latest yt-dlp release');
  return tag;
}

async function fetchYtDlp() {
  rmSync(join(binDir, 'yt-dlp.exe'), { force: true });
  const target = join(binDir, 'yt-dlp');
  if (existsSync(join(target, 'yt-dlp.exe')) && existsSync(join(target, 'version.txt')) && !force) return console.log('yt-dlp present');
  const tag = await latestYtDlpTag();
  console.log(`Downloading yt-dlp ${tag}`);
  const base = `https://github.com/yt-dlp/yt-dlp/releases/download/${tag}`;
  const [zip, sums] = await Promise.all([download(`${base}/${YTDLP_ZIP}`), download(`${base}/SHA2-256SUMS`)]);
  if (sha256(zip) !== expectedHash(sums.toString('utf8'), YTDLP_ZIP)) throw new Error('yt-dlp checksum mismatch');
  const work = join(tmpdir(), `pluck-ytdlp-${Date.now()}`);
  mkdirSync(work, { recursive: true });
  const zipPath = join(work, YTDLP_ZIP);
  writeFileSync(zipPath, zip);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  execFileSync(TAR, ['-xf', zipPath, '-C', target], { stdio: 'inherit' });
  writeFileSync(join(target, 'version.txt'), tag);
  rmSync(work, { recursive: true, force: true });
  console.log(`yt-dlp ${tag} ok`);
}

async function fetchFfmpeg() {
  if (existsSync(join(binDir, 'ffmpeg.exe')) && existsSync(join(binDir, 'ffprobe.exe')) && !force) return console.log('ffmpeg present');
  console.log('Downloading ffmpeg');
  const [zip, sums] = await Promise.all([download(`${FFMPEG_BASE}/${FFMPEG_ZIP}`), download(`${FFMPEG_BASE}/checksums.sha256`)]);
  const want = expectedHash(sums.toString('utf8'), FFMPEG_ZIP);
  if (sha256(zip) !== want) throw new Error('ffmpeg checksum mismatch');
  const work = join(tmpdir(), `pluck-ffmpeg-${Date.now()}`);
  mkdirSync(work, { recursive: true });
  const zipPath = join(work, FFMPEG_ZIP);
  writeFileSync(zipPath, zip);
  execFileSync(TAR, ['-xf', zipPath, '-C', work], { stdio: 'inherit' });
  const top = readdirSync(work).find((d) => d.startsWith('ffmpeg-') && statSync(join(work, d)).isDirectory());
  const src = join(work, top, 'bin');
  for (const file of readdirSync(src)) {
    if (file === 'ffplay.exe') continue;
    if (file.endsWith('.exe') || file.endsWith('.dll')) copyFileSync(join(src, file), join(binDir, file));
  }
  const license = join(work, top, 'LICENSE.txt');
  if (existsSync(license)) copyFileSync(license, join(binDir, 'FFMPEG-LICENSE.txt'));
  rmSync(work, { recursive: true, force: true });
  console.log('ffmpeg ok');
}

mkdirSync(binDir, { recursive: true });
await fetchYtDlp();
await fetchFfmpeg();
const total = readdirSync(binDir, { recursive: true }).map((f) => statSync(join(binDir, f))).filter((s) => s.isFile()).reduce((n, s) => n + s.size, 0);
console.log(`resources/bin: ${(total / 1e6).toFixed(0)} MB`);
