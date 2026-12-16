const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { app, net } = require('electron');

const REPOSITORY = 'Khaledhmd19/pluck';
const RELEASES_PAGE = `https://github.com/${REPOSITORY}/releases`;
const PUBLIC_KEY = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEsS9VzGFjQcSx+EV1c8aGF9euE2gIaT2nUAKYFjtn5X2UYsf505uH0ovCejnh09salDsbrsHPlj0xtv81kzqV2Q==';
const FEED = (process.env.PLUCK_UPDATE_FEED || RELEASES_PAGE).replace(/\/+$/, '');
const CHECK_EVERY = 6 * 60 * 60 * 1000;
const RETRY_AFTER = 20 * 60 * 1000;
const TICK_EVERY = 60 * 1000;
const FIRST_TICK = process.env.PLUCK_UPDATE_FEED ? 2000 : 15000;
const STALL_AFTER = 60 * 1000;
const MAX_MANIFEST = 1024 * 1024;
const DOWNLOAD_ATTEMPTS = 4;
const MAX_INSTALL_ATTEMPTS = 2;
const INSTALL_TIMEOUT = 5 * 60 * 1000;

const MESSAGES = {
  check: 'Couldn’t check for updates. Try again later.',
  unsafe: 'The update didn’t pass the safety check, so it wasn’t installed.',
  download: 'The download didn’t finish. Check your connection and try again.',
  install: 'The update didn’t install. Try again, or download it from the website.',
};

function updatesDir() {
  return path.join(app.getPath('userData'), 'updates');
}

function parseVersion(text) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(text));
  return match ? match.slice(1).map(Number) : null;
}

function compareVersions(a, b) {
  const x = parseVersion(a) || [0, 0, 0];
  const y = parseVersion(b) || [0, 0, 0];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

function readManifest(text) {
  try {
    const envelope = JSON.parse(text);
    const payload = Buffer.from(envelope.payload, 'base64');
    const key = crypto.createPublicKey({ key: Buffer.from(PUBLIC_KEY, 'base64'), format: 'der', type: 'spki' });
    const signature = Buffer.from(envelope.signature, 'base64');
    if (!crypto.verify('sha256', payload, { key, dsaEncoding: 'ieee-p1363' }, signature)) return null;
    const manifest = JSON.parse(payload.toString('utf8'));
    const valid =
      manifest.app === 'pluck' &&
      parseVersion(manifest.version) &&
      /^[A-Za-z0-9][A-Za-z0-9._-]*\.exe$/.test(manifest.file) &&
      Number.isSafeInteger(manifest.size) &&
      manifest.size > 0 &&
      /^[0-9a-f]{64}$/.test(manifest.sha256) &&
      Array.isArray(manifest.releases);
    return valid ? manifest : null;
  } catch {
    return null;
  }
}

function hashFile(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(file)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

function hashFileSync(file) {
  const hash = crypto.createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  try {
    let read;
    while ((read = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, read));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function canReplaceApp() {
  if (!app.isPackaged) return false;
  const probe = path.join(path.dirname(process.execPath), `.update-${process.pid}`);
  try {
    fs.writeFileSync(probe, '');
    fs.rmSync(probe, { force: true });
    return true;
  } catch {
    return false;
  }
}

function fileSize(file) {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}

function readRecord() {
  try {
    return JSON.parse(fs.readFileSync(path.join(updatesDir(), 'state.json'), 'utf8')) || {};
  } catch {
    return {};
  }
}

function reopenAfterInstall() {
  const { installer } = readRecord();
  if (!installer || Math.abs(Date.now() - installer.startedAt) > INSTALL_TIMEOUT) return false;
  try {
    process.kill(installer.pid, 0);
    fs.writeFileSync(path.join(updatesDir(), 'reopen'), '');
    return true;
  } catch {
    return false;
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Updater extends EventEmitter {
  constructor(getMode) {
    super();
    this.getMode = getMode;
    this.manifest = null;
    this.busy = null;
    this.retryAt = 0;
    this.record = readRecord();
    this.state = { version: app.getVersion(), status: 'idle', latest: null, progress: 0, releases: [], message: null, checkedAt: this.record.checkedAt || null, canInstall: canReplaceApp(), updatedFrom: null };
    const last = this.record.lastVersion;
    if (last !== this.state.version) {
      if (last && compareVersions(last, this.state.version) < 0) this.state.updatedFrom = last;
      this.saveRecord({ lastVersion: this.state.version });
    }
    try {
      this.useManifest(readManifest(fs.readFileSync(path.join(updatesDir(), 'update.json'), 'utf8')));
    } catch {}
    if (this.hasUpdate()) this.state.status = 'available';
    else this.clean();
  }

  start() {
    const tick = () => this.tick().catch((err) => console.error('Update check failed:', err));
    setTimeout(tick, FIRST_TICK);
    setInterval(tick, TICK_EVERY);
  }

  saveRecord(patch) {
    this.record = { ...this.record, ...patch };
    this.write('state.json', JSON.stringify(this.record));
  }

  write(name, text) {
    const target = path.join(updatesDir(), name);
    try {
      fs.mkdirSync(updatesDir(), { recursive: true });
      fs.writeFileSync(`${target}.tmp`, text);
      fs.renameSync(`${target}.tmp`, target);
    } catch (err) {
      console.error(`Failed to save ${name}:`, err);
    }
  }

  clean() {
    let names = [];
    try {
      names = fs.readdirSync(updatesDir());
    } catch {}
    for (const name of names) {
      if (/\.(exe|partial)$/.test(name)) fs.rm(path.join(updatesDir(), name), { force: true }, () => {});
    }
  }

  set(patch) {
    this.state = { ...this.state, ...patch };
    this.emit('state', this.state);
  }

  fail(message) {
    this.set({ status: 'failed', message });
    return false;
  }

  hasUpdate() {
    return Boolean(this.manifest) && compareVersions(this.manifest.version, app.getVersion()) > 0;
  }

  useManifest(manifest) {
    if (!manifest || (this.manifest && compareVersions(manifest.version, this.manifest.version) < 0)) return false;
    this.manifest = manifest;
    const current = app.getVersion();
    const releases = this.hasUpdate()
      ? manifest.releases.filter((r) => compareVersions(r.version, current) > 0 && compareVersions(r.version, manifest.version) <= 0)
      : manifest.releases.filter((r) => r.version === current);
    this.state = { ...this.state, latest: this.hasUpdate() ? manifest.version : null, releases };
    return true;
  }

  installerPath() {
    return path.join(updatesDir(), this.manifest.file);
  }

  exclusive(work) {
    if (this.busy) return this.busy;
    this.busy = work().finally(() => {
      this.busy = null;
    });
    return this.busy;
  }

  check() {
    return this.exclusive(async () => {
      const ready = this.state.status === 'ready';
      this.set({ status: 'checking', message: null });
      try {
        const text = await this.fetchManifest();
        const manifest = readManifest(text);
        if (!manifest) return this.fail(MESSAGES.unsafe);
        const before = this.manifest?.version;
        if (this.useManifest(manifest)) this.write('update.json', text);
        this.saveRecord({ checkedAt: Date.now() });
        const status = !this.hasUpdate() ? 'current' : ready && before === this.manifest.version ? 'ready' : 'available';
        this.set({ status, checkedAt: this.record.checkedAt });
        return true;
      } catch {
        return this.fail(MESSAGES.check);
      }
    });
  }

  async fetchManifest() {
    const res = await net.fetch(`${FEED}/latest/download/update.json`, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`Update check failed (${res.status})`);
    const chunks = [];
    let total = 0;
    for await (const chunk of res.body) {
      total += chunk.length;
      if (total > MAX_MANIFEST) throw new Error('Update information is too large');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  download() {
    return this.exclusive(async () => {
      if (!this.hasUpdate()) return false;
      const manifest = this.manifest;
      const target = this.installerPath();
      const partial = `${target}.${manifest.sha256.slice(0, 8)}.partial`;
      this.set({ status: 'downloading', progress: 0, message: null });
      try {
        fs.mkdirSync(updatesDir(), { recursive: true });
        if (fileSize(target) !== manifest.size || (await hashFile(target)) !== manifest.sha256) {
          for (let attempt = 1; ; attempt++) {
            try {
              await this.fetchFile(`${FEED}/download/v${manifest.version}/${manifest.file}`, partial, manifest.size);
              break;
            } catch (err) {
              if (attempt >= DOWNLOAD_ATTEMPTS) throw err;
              await wait(2000 * attempt);
            }
          }
          if ((await hashFile(partial)) !== manifest.sha256) {
            fs.rmSync(partial, { force: true });
            return this.fail(MESSAGES.unsafe);
          }
          fs.renameSync(partial, target);
        }
        this.set({ status: 'ready', progress: 1 });
        return true;
      } catch {
        return this.fail(MESSAGES.download);
      }
    });
  }

  async fetchFile(url, partial, size) {
    let offset = fileSize(partial);
    if (offset > size) offset = 0;
    if (offset === size) return;
    const abort = new AbortController();
    let stall = setTimeout(() => abort.abort(), STALL_AFTER);
    let file = null;
    try {
      const res = await net.fetch(url, { cache: 'no-store', signal: abort.signal, headers: offset ? { Range: `bytes=${offset}-` } : {} });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      if (res.status !== 206) offset = 0;
      file = await fs.promises.open(partial, offset ? 'a' : 'w');
      let reported = 0;
      for await (const chunk of res.body) {
        offset += chunk.length;
        if (offset > size) throw new Error('Unexpected download size');
        await file.writeFile(chunk);
        clearTimeout(stall);
        stall = setTimeout(() => abort.abort(), STALL_AFTER);
        if (Date.now() - reported < 150) continue;
        reported = Date.now();
        this.set({ progress: offset / size });
      }
      if (offset !== size) throw new Error('Incomplete download');
    } finally {
      clearTimeout(stall);
      if (file) await file.close();
    }
  }

  gaveUp() {
    return this.record.attemptVersion === this.manifest.version && this.record.attempts >= MAX_INSTALL_ATTEMPTS;
  }

  async tick() {
    const mode = this.getMode();
    if (mode === 'manual' || this.busy) return;
    const now = Date.now();
    const checkedAt = this.record.checkedAt || 0;
    if ((checkedAt > now || now - checkedAt > CHECK_EVERY) && now >= this.retryAt && !(await this.check())) this.retryAt = now + RETRY_AFTER;
    if (!this.hasUpdate()) return;
    if (mode === 'auto' && this.state.canInstall && !this.gaveUp() && this.state.status !== 'ready') {
      if (Date.now() < this.retryAt) return;
      if (!(await this.download())) {
        this.retryAt = Date.now() + RETRY_AFTER;
        return;
      }
    }
    if (this.record.notified === this.manifest.version) return;
    this.saveRecord({ notified: this.manifest.version });
    this.emit('announce', this.state);
  }

  installsOnQuit() {
    return this.getMode() === 'auto' && this.state.status === 'ready' && this.hasUpdate() && !this.gaveUp();
  }

  install(restart) {
    if (!this.state.canInstall || !this.hasUpdate() || this.state.status !== 'ready') return false;
    const { version, size, sha256 } = this.manifest;
    const target = this.installerPath();
    try {
      if (fileSize(target) !== size || hashFileSync(target) !== sha256) return this.fail(MESSAGES.unsafe);
      this.saveRecord({ attemptVersion: version, attempts: this.record.attemptVersion === version ? (this.record.attempts || 0) + 1 : 1 });
      const child = spawn(target, ['--updated', '/S', ...(restart ? ['--force-run'] : [])], { detached: true, stdio: 'ignore', cwd: updatesDir() });
      child.on('error', () => this.fail(MESSAGES.install));
      child.unref();
      if (!child.pid) return false;
      this.saveRecord({ installer: { pid: child.pid, startedAt: Date.now() } });
      this.set({ status: 'installing', message: null });
      return true;
    } catch {
      return this.fail(MESSAGES.install);
    }
  }
}

module.exports = { Updater, RELEASES_PAGE, reopenAfterInstall };
