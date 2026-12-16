const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

const DEFAULT_OPTIONS = {
  mode: 'video',
  quality: 'best',
  container: 'mp4',
  audioFormat: 'mp3',
  audioBitrate: '320',
};

const DEFAULT_SETTINGS = {
  downloadDir: '',
  maxConcurrent: 3,
  speedProfile: 'fast',
  theme: 'system',
  notify: true,
  autoUpdateEngine: true,
  appUpdates: 'auto',
  cookieSource: 'none',
  cookieFile: '',
  lastOptions: DEFAULT_OPTIONS,
};

function filePath(name) {
  return path.join(app.getPath('userData'), name);
}

function readJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath(name), 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(name, data) {
  const target = filePath(name);
  const tmp = `${target}.tmp`;
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, target);
  } catch (err) {
    console.error(`Failed to save ${name}:`, err);
  }
}

class Store {
  constructor() {
    const saved = readJson('settings.json', {});
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...saved,
      lastOptions: { ...DEFAULT_OPTIONS, ...(saved.lastOptions || {}) },
    };
    if (!this.settings.downloadDir) {
      this.settings.downloadDir = path.join(app.getPath('downloads'), 'Pluck');
    }
    this.timers = new Map();
    this.pending = new Map();
  }

  updateSettings(patch) {
    this.settings = {
      ...this.settings,
      ...patch,
      lastOptions: { ...this.settings.lastOptions, ...(patch.lastOptions || {}) },
    };
    this.saveSoon('settings.json', () => this.settings);
    return this.settings;
  }

  loadJobs() {
    const data = readJson('jobs.json', []);
    return Array.isArray(data) ? data : [];
  }

  saveJobs(getJobs) {
    this.saveSoon('jobs.json', getJobs, 600);
  }

  saveSoon(name, getter, delay = 300) {
    clearTimeout(this.timers.get(name));
    this.pending.set(name, getter);
    this.timers.set(
      name,
      setTimeout(() => {
        this.timers.delete(name);
        this.pending.delete(name);
        writeJson(name, getter());
      }, delay),
    );
  }

  flush() {
    for (const [name, getter] of this.pending) {
      clearTimeout(this.timers.get(name));
      writeJson(name, getter());
    }
    this.timers.clear();
    this.pending.clear();
  }
}

module.exports = { Store, filePath };
