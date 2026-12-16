const { EventEmitter } = require('node:events');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const engine = require('./engine');
const { filePath } = require('./store');

const RETRY_DELAYS = [3000, 8000, 20000, 45000, 90000, 180000];
const MAX_ATTEMPTS = RETRY_DELAYS.length;
const EMIT_INTERVAL = 200;
const INFO_TTL = 4 * 60 * 60 * 1000;
const PREFETCH_LIMIT = 2;

function sanitizeFolder(name) {
  const clean = String(name || 'Playlist')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 100);
  return clean || 'Playlist';
}

function num(value) {
  if (value === undefined || value === null || value === 'NA' || value === 'None' || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function optionsKey(options) {
  return options.mode === 'audio' ? `a:${options.audioFormat}:${options.audioBitrate}` : `v:${options.quality}:${options.container}`;
}

class DownloadManager extends EventEmitter {
  constructor(store) {
    super();
    this.store = store;
    this.runs = new Map();
    this.prefetches = new Map();
    this.emitTimers = new Map();
    this.offline = false;
    this.retryTimer = null;
    this.jobs = store.loadJobs();
    this.resumedCount = 0;
    for (const job of this.jobs) {
      for (const item of job.items) {
        if (item.status === 'downloading') {
          item.status = 'queued';
          item.phase = null;
          item.speed = null;
          item.eta = null;
          if (!job.paused) this.resumedCount++;
        }
        item.retryAt = null;
        item.prefetchFailed = false;
      }
    }
  }

  get settings() {
    return this.store.settings;
  }

  list() {
    return this.jobs;
  }

  find(jobId) {
    return this.jobs.find((j) => j.id === jobId);
  }

  add(request) {
    const options = { ...request.options };
    const key = optionsKey(options);
    if (request.kind === 'video') {
      const existing = this.jobs.find(
        (j) =>
          j.kind === 'video' &&
          j.items[0]?.id === request.items[0]?.id &&
          optionsKey(j.options) === key &&
          j.items[0].status !== 'error' &&
          !(j.items[0].status === 'done' && (!j.items[0].filePath || !fs.existsSync(j.items[0].filePath))),
      );
      if (existing) return { job: existing, duplicate: true };
    }
    const baseDir = this.settings.downloadDir;
    const jobId = crypto.randomUUID();
    const cached = request.kind === 'video' ? engine.takeProbeInfo(request.items[0]?.id) : null;
    let infoFile = null;
    if (cached) {
      try {
        fs.mkdirSync(filePath('info'), { recursive: true });
        infoFile = filePath(path.join('info', `${jobId}.json`));
        fs.writeFileSync(infoFile, cached.json);
      } catch {
        infoFile = null;
      }
    }
    const job = {
      id: jobId,
      kind: request.kind,
      url: request.url,
      title: request.title,
      channel: request.channel || null,
      thumbnail: request.thumbnail || null,
      options,
      dir: request.kind === 'playlist' ? path.join(baseDir, sanitizeFolder(request.title)) : baseDir,
      total: request.total || request.items.length,
      paused: false,
      createdAt: Date.now(),
      finishedAt: null,
      items: request.items.map((it, i) => ({
        key: `${it.id || i}-${it.index ?? i + 1}`,
        id: it.id,
        index: it.index ?? i + 1,
        url: it.url,
        title: it.title,
        thumbnail: it.thumbnail || null,
        duration: it.duration || null,
        status: 'queued',
        phase: null,
        progress: 0,
        downloaded: 0,
        size: null,
        speed: null,
        eta: null,
        error: null,
        errorCode: null,
        attempts: 0,
        retryAt: null,
        formatId: null,
        filePath: null,
        infoFile,
        infoAt: cached ? cached.at : null,
        noDashy: cached ? !cached.dashy : false,
      })),
    };
    this.jobs.unshift(job);
    this.changed(job, true);
    this.pump();
    return { job, duplicate: false };
  }

  pause(jobId) {
    const job = this.find(jobId);
    if (!job) return;
    this.stopPrefetches(jobId);
    job.paused = true;
    for (const item of job.items) {
      if (item.status === 'queued') item.status = 'paused';
      item.retryAt = null;
    }
    for (const run of this.runsFor(jobId)) this.stopRun(run, 'pause');
    this.changed(job, true);
  }

  resume(jobId) {
    const job = this.find(jobId);
    if (!job) return;
    job.paused = false;
    job.finishedAt = null;
    for (const item of job.items) {
      if (item.status === 'paused') item.status = 'queued';
    }
    this.changed(job, true);
    this.pump();
  }

  pauseAll() {
    for (const job of this.jobs) if (this.isActive(job)) this.pause(job.id);
  }

  resumeAll() {
    for (const job of this.jobs) if (job.paused) this.resume(job.id);
  }

  retry(jobId, itemKey) {
    const job = this.find(jobId);
    if (!job) return;
    job.paused = false;
    job.finishedAt = null;
    for (const item of job.items) {
      if ((itemKey && item.key !== itemKey) || (item.status !== 'error' && item.status !== 'paused')) continue;
      item.status = 'queued';
      item.error = null;
      item.errorCode = null;
      item.attempts = 0;
      item.retryAt = null;
    }
    this.changed(job, true);
    this.pump();
  }

  retryAuthFailures() {
    for (const job of this.jobs) {
      if (job.items.some((i) => i.status === 'error' && i.errorCode === 'auth')) {
        for (const item of job.items) {
          if (item.status === 'error' && item.errorCode === 'auth') {
            item.status = job.paused ? 'paused' : 'queued';
            item.error = null;
            item.errorCode = null;
            item.attempts = 0;
          }
        }
        this.changed(job, true);
      }
    }
    this.pump();
  }

  async cancel(jobId) {
    const job = this.find(jobId);
    if (!job) return;
    this.stopPrefetches(jobId);
    const unfinished = job.items.filter((i) => i.status !== 'done');
    await Promise.all(this.runsFor(jobId).map((run) => this.stopRun(run, 'cancel')));
    job.items.forEach((item) => this.dropInfo(item));
    this.jobs = this.jobs.filter((j) => j.id !== jobId);
    this.emit('removed', jobId);
    this.store.saveJobs(() => this.jobs);
    this.removePartials(job, unfinished);
  }

  remove(jobId) {
    const job = this.find(jobId);
    if (!job) return;
    if (this.isActive(job) || job.paused) return this.cancel(jobId);
    job.items.forEach((item) => this.dropInfo(item));
    this.jobs = this.jobs.filter((j) => j.id !== jobId);
    this.emit('removed', jobId);
    this.store.saveJobs(() => this.jobs);
  }

  clearFinished() {
    const finished = this.jobs.filter((j) => !this.isActive(j) && !j.paused && j.items.every((i) => i.status === 'done'));
    this.jobs = this.jobs.filter((j) => !finished.includes(j));
    for (const j of finished) this.emit('removed', j.id);
    this.store.saveJobs(() => this.jobs);
  }

  applySpeed() {
    for (const run of [...this.runs.values()]) {
      if (run.speed !== this.settings.speedProfile) this.stopRun(run, 'restart');
    }
  }

  dropInfo(item) {
    if (!item.infoFile) return;
    fs.rm(item.infoFile, { force: true }, () => {});
    item.infoFile = null;
  }

  setOnline(online) {
    const wasOffline = this.offline;
    this.offline = !online;
    if (online && wasOffline) {
      for (const job of this.jobs) {
        for (const item of job.items) if (item.status === 'queued' && item.retryAt) item.retryAt = null;
      }
      this.pump();
    }
  }

  isActive(job) {
    return !job.paused && job.items.some((i) => i.status === 'queued' || i.status === 'downloading');
  }

  runsFor(jobId) {
    return [...this.runs.values()].filter((r) => r.job.id === jobId);
  }

  removePartials(job, items) {
    let files = [];
    try {
      files = fs.readdirSync(job.dir);
    } catch {
      return;
    }
    for (const item of items) {
      if (!item.id) continue;
      const tag = `[${item.id}]`;
      for (const name of files) {
        if (!name.includes(tag)) continue;
        if (/\.(part|ytdl)$|\.part-Frag\d+|\.temp\.|\.f[\w-]+\.\w+$/.test(name)) {
          fs.rm(path.join(job.dir, name), { force: true }, () => {});
        }
      }
    }
    if (job.kind === 'playlist') {
      setTimeout(() => {
        try {
          if (!fs.readdirSync(job.dir).length) fs.rmdirSync(job.dir);
        } catch {}
      }, 1500);
    }
  }

  pump() {
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.offline || this.shuttingDown) return;
    const max = Math.max(1, Math.min(8, Number(this.settings.maxConcurrent) || 3));
    const now = Date.now();
    let nextRetry = Infinity;
    scan: for (const job of [...this.jobs].reverse()) {
      if (job.paused) continue;
      for (const item of job.items) {
        if (item.status !== 'queued') continue;
        if (item.retryAt && item.retryAt > now) {
          nextRetry = Math.min(nextRetry, item.retryAt);
          continue;
        }
        if (this.runs.size >= max) break scan;
        this.start(job, item);
      }
    }
    if (nextRetry !== Infinity) this.retryTimer = setTimeout(() => this.pump(), Math.max(250, nextRetry - now));
    this.prefetch();
  }

  prefetch() {
    if (this.offline || this.shuttingDown) return;
    for (const job of [...this.jobs].reverse()) {
      if (job.paused || job.kind !== 'playlist') continue;
      for (const item of job.items) {
        if (this.prefetches.size >= PREFETCH_LIMIT) return;
        const key = `${job.id}:${item.key}`;
        if (item.status !== 'queued' || item.retryAt || item.infoFile || item.prefetchFailed || this.prefetches.has(key) || this.runs.has(key)) continue;
        this.startPrefetch(job, item, key);
      }
    }
  }

  startPrefetch(job, item, key) {
    const cookies = engine.prepareCookies(this.settings);
    const task = engine.fetchInfo(item.url, cookies.args, !item.noDashy);
    const entry = { job, task, cancelled: false };
    this.prefetches.set(key, entry);
    task.done.then(({ code, stdout }) => {
      this.prefetches.delete(key);
      cookies.done(code === 0);
      if (entry.cancelled || this.shuttingDown || !this.find(job.id)) return;
      if (code === 0 && stdout.trim() && item.status === 'queued' && !item.infoFile) {
        try {
          fs.mkdirSync(filePath('info'), { recursive: true });
          const file = filePath(path.join('info', `${job.id}-${item.key}.json`));
          fs.writeFileSync(file, stdout);
          item.infoFile = file;
          item.infoAt = Date.now();
          this.store.saveJobs(() => this.jobs);
        } catch {
          item.prefetchFailed = true;
        }
      } else if (code !== 0) {
        item.prefetchFailed = true;
      }
      this.prefetch();
    });
  }

  stopPrefetches(jobId) {
    for (const [key, entry] of this.prefetches) {
      if (jobId && entry.job.id !== jobId) continue;
      entry.cancelled = true;
      engine.killTree(entry.task.proc());
      this.prefetches.delete(key);
    }
  }

  start(job, item) {
    const pending = this.prefetches.get(`${job.id}:${item.key}`);
    if (pending) {
      pending.cancelled = true;
      engine.killTree(pending.task.proc());
      this.prefetches.delete(`${job.id}:${item.key}`);
    }
    item.status = 'downloading';
    item.phase = 'starting';
    item.retryAt = null;
    item.speed = null;
    item.eta = null;
    if (item.errorCode !== 'network' && item.errorCode !== 'rate' && item.errorCode !== 'http') item.error = null;
    const infoFile = item.infoFile && fs.existsSync(item.infoFile) && Date.now() - (item.infoAt || 0) < INFO_TTL ? item.infoFile : null;
    if (!infoFile) this.dropInfo(item);
    const cookies = infoFile ? { args: [], done() {} } : engine.prepareCookies(this.settings);
    const speed = this.settings.speedProfile;
    const args = engine.downloadArgs(job, item, { speed, dashy: !item.noDashy, infoFile, cookies: cookies.args });
    const proc = engine.spawnYtdlp(args);
    const run = {
      key: `${job.id}:${item.key}`,
      job,
      item,
      proc,
      cookies,
      speed,
      usedInfo: Boolean(infoFile),
      streams: new Map(),
      streamCount: item.formatId ? item.formatId.split('+').length : job.options.mode === 'audio' ? 1 : 2,
      expected: null,
      errors: [],
      tail: [],
      stopReason: null,
      closed: null,
    };
    run.closed = new Promise((resolve) => {
      proc.on('close', (code) => {
        this.finish(run, code);
        resolve();
      });
      proc.on('error', (err) => {
        run.errors.push(`ERROR: ${err.message}`);
      });
    });
    const onLine = (line) => this.handleLine(run, line);
    readline.createInterface({ input: proc.stdout }).on('line', onLine);
    readline.createInterface({ input: proc.stderr }).on('line', onLine);
    this.runs.set(run.key, run);
    this.changed(job, true);
  }

  stopRun(run, reason) {
    run.stopReason = reason;
    engine.killTree(run.proc);
    return run.closed;
  }

  handleLine(run, raw) {
    const line = raw.trim();
    if (!line) return;
    const { item } = run;
    if (line.startsWith('__PLUCK_P__')) {
      const [downloaded, total, estimate, speed, eta, ...rest] = line.slice(11).split('|');
      const file = rest.join('|');
      const d = num(downloaded) || 0;
      const t = num(total) || num(estimate) || 0;
      const prev = run.streams.get(file);
      run.streams.set(file, { d: prev ? Math.max(prev.d, d) : d, t: t || prev?.t || 0 });
      item.phase = 'downloading';
      item.speed = num(speed);
      item.eta = num(eta);
      this.updateProgress(run);
      return this.changed(run.job);
    }
    if (line.startsWith('__PLUCK_FMT__')) {
      const [formatId, size] = line.slice(13).split('|');
      if (formatId && formatId !== 'NA') {
        item.formatId = formatId;
        run.streamCount = formatId.split('+').length;
      }
      run.expected = num(size);
      if (run.expected) item.size = run.expected;
      return this.changed(run.job);
    }
    if (line.startsWith('__PLUCK_FILE__')) {
      item.filePath = line.slice(14);
      return this.changed(run.job);
    }
    const done = line.match(/^\[download\] (.+) has already been downloaded/);
    if (done) {
      try {
        const size = fs.statSync(done[1]).size;
        run.streams.set(done[1], { d: size, t: size });
        if (!/\.f[\w-]+\.\w+$/.test(done[1])) run.complete = true;
      } catch {}
      this.updateProgress(run);
      return this.changed(run.job);
    }
    if (/^\[Merger\]/.test(line)) item.phase = 'merging';
    else if (/^\[ExtractAudio\]/.test(line)) item.phase = 'converting';
    else if (/^\[(EmbedThumbnail|Metadata|FixupM3u8|FixupM4a|FixupStretched|VideoRemuxer|VideoConvertor|ThumbnailsConvertor|EmbedSubtitle|FFmpegMetadata|MoveFiles)\]/.test(line)) {
      if (run.streams.size && item.phase !== 'merging' && item.phase !== 'converting') item.phase = 'finishing';
    } else if (/^ERROR:/.test(line)) run.errors.push(line);
    run.tail.push(line);
    if (run.tail.length > 30) run.tail.shift();
    this.changed(run.job);
  }

  updateProgress(run) {
    const { item } = run;
    const streams = [...run.streams.values()];
    const downloaded = streams.reduce((s, x) => s + x.d, 0);
    const known = streams.reduce((s, x) => s + x.t, 0);
    const count = Math.max(run.streamCount, streams.length, 1);
    const fraction = run.complete ? 1 : streams.reduce((s, x) => s + (x.t ? Math.min(1, x.d / x.t) : 0), 0) / count;
    run.peak = Math.max(run.peak || 0, Math.min(0.999, fraction));
    item.progress = run.peak;
    item.downloaded = downloaded;
    const total = run.expected && run.expected >= known ? run.expected : streams.length >= count ? known : null;
    if (total) item.size = total;
  }

  finish(run, code) {
    const { job, item } = run;
    this.runs.delete(run.key);
    run.cookies.done(code === 0);
    item.speed = null;
    item.eta = null;
    if (run.stopReason === 'cancel') return;
    if (run.stopReason === 'shutdown') {
      item.status = 'queued';
      item.phase = null;
      return;
    }
    if (run.stopReason === 'restart') {
      item.status = job.paused ? 'paused' : 'queued';
      item.phase = null;
      this.changed(job, true);
      this.pump();
      return;
    }
    if (run.stopReason === 'pause') {
      item.status = 'paused';
      item.phase = null;
    } else if (code === 0) {
      item.status = 'done';
      item.phase = null;
      item.progress = 1;
      item.error = null;
      item.errorCode = null;
      if (!item.size && item.filePath) {
        try {
          item.size = fs.statSync(item.filePath).size;
        } catch {}
      }
      if (item.size) item.downloaded = item.size;
      this.dropInfo(item);
    } else if (run.usedInfo || (!item.noDashy && engine.classifyError(run.errors.join('\n') || run.tail.join('\n')).code === 'format')) {
      if (run.usedInfo) this.dropInfo(item);
      else item.noDashy = true;
      item.status = 'queued';
      item.phase = null;
      item.retryAt = null;
    } else {
      const text = run.errors.length ? run.errors.join('\n') : run.tail.join('\n');
      const err = engine.classifyError(text);
      item.attempts = (item.attempts || 0) + 1;
      item.errorCode = err.code;
      item.phase = null;
      if (err.transient && item.attempts < MAX_ATTEMPTS && !job.paused) {
        const delay = (err.code === 'rate' ? 3 : 1) * RETRY_DELAYS[item.attempts - 1];
        item.status = 'queued';
        item.retryAt = Date.now() + delay;
        item.error = err.message;
      } else {
        item.status = 'error';
        item.error = err.message;
      }
      console.error(`[pluck] ${item.url} failed (${code}):\n${text}`);
    }
    if (!this.isActive(job) && !job.paused) {
      job.finishedAt = Date.now();
      this.emit('finished', job);
    }
    this.changed(job, true);
    this.pump();
  }

  changed(job, immediate = false) {
    this.store.saveJobs(() => this.jobs);
    if (immediate) {
      clearTimeout(this.emitTimers.get(job.id));
      this.emitTimers.delete(job.id);
      this.emit('update', job);
      return;
    }
    if (this.emitTimers.has(job.id)) return;
    this.emitTimers.set(
      job.id,
      setTimeout(() => {
        this.emitTimers.delete(job.id);
        this.emit('update', job);
      }, EMIT_INTERVAL),
    );
  }

  overallProgress() {
    let sum = 0;
    let count = 0;
    let paused = 0;
    for (const job of this.jobs) {
      for (const item of job.items) {
        if (item.status === 'queued' || item.status === 'downloading') {
          sum += item.progress || 0;
          count++;
        } else if (item.status === 'paused') paused++;
      }
    }
    if (!count) return { value: paused ? 0 : -1, mode: paused ? 'paused' : 'none' };
    return { value: sum / count, mode: 'normal' };
  }

  activeCount() {
    return this.runs.size;
  }

  shutdown() {
    this.shuttingDown = true;
    this.stopPrefetches();
    clearTimeout(this.retryTimer);
    for (const run of this.runs.values()) {
      run.stopReason = 'shutdown';
      run.item.status = 'queued';
      run.item.phase = null;
      run.item.speed = null;
      run.item.eta = null;
      engine.killTree(run.proc);
      run.cookies.done(false);
    }
    this.store.saveJobs(() => this.jobs);
    this.store.flush();
  }
}

module.exports = { DownloadManager };
