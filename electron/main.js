const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, nativeTheme, Notification, Menu } = require('electron');
const { Store } = require('./store');
const engine = require('./engine');
const access = require('./access');
const { DownloadManager } = require('./downloader');
const { Updater, RELEASES_PAGE, reopenAfterInstall } = require('./updater');

const THEMES = {
  light: { bg: '#f6f6f7', symbol: '#2b2b30' },
  dark: { bg: '#111113', symbol: '#e8e8ec' },
};

let win = null;
let store = null;
let manager = null;
let updater = null;
let engineState = { version: null, status: 'idle', message: null };

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', focusWindow);
  app.whenReady().then(boot);
}

app.setAppUserModelId('app.pluck.downloader');

function palette() {
  return nativeTheme.shouldUseDarkColors ? THEMES.dark : THEMES.light;
}

function applyTheme() {
  nativeTheme.themeSource = store.settings.theme;
  if (!win) return;
  const p = palette();
  win.setBackgroundColor(p.bg);
  win.setTitleBarOverlay({ color: p.bg, symbolColor: p.symbol, height: 48 });
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function setEngine(patch) {
  engineState = { ...engineState, ...patch };
  send('engine:update', engineState);
}

function startEngine() {
  engine.cleanupEngines();
  setEngine({ version: engine.engineVersion() });
}

async function refreshEngine() {
  if (engineState.status === 'updating') return;
  try {
    setEngine({ status: 'updating', message: null });
    const result = await engine.updateEngine();
    if (result.status === 'updated') setEngine({ status: 'updated', version: engine.engineVersion(), message: null });
    else if (result.status === 'current') setEngine({ status: 'current', message: null });
    else setEngine({ status: 'failed', message: result.message });
  } catch (err) {
    setEngine({ status: 'failed', message: String(err.message || err) });
  }
}

function focusWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
}

function announceUpdate(state) {
  if (!Notification.isSupported() || (win && win.isFocused())) return;
  const note = new Notification({
    title: `Pluck ${state.latest} is ${state.status === 'ready' ? 'ready' : 'available'}`,
    body: state.releases[0]?.notes[0] || 'Open Pluck to see what’s new',
    silent: true,
  });
  note.on('click', focusWindow);
  note.show();
}

async function installUpdate() {
  if (updater.state.status !== 'ready' && !(await updater.download())) return false;
  if (!updater.install(true)) return false;
  app.quit();
  return true;
}

function updateTaskbar() {
  if (!win || win.isDestroyed()) return;
  const { value, mode } = manager.overallProgress();
  win.setProgressBar(value, { mode });
}

function createWindow() {
  const p = palette();
  win = new BrowserWindow({
    width: 1220,
    height: 800,
    minWidth: 900,
    minHeight: 620,
    show: false,
    title: 'Pluck',
    backgroundColor: p.bg,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: p.bg, symbolColor: p.symbol, height: 48 },
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) {
      e.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });
  if (process.env.VITE_DEV_SERVER_URL) win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.on('closed', () => {
    win = null;
  });
}

function registerIpc() {
  ipcMain.handle('probe', async (_e, url) => {
    try {
      return { ok: true, result: await engine.probe(url, store.settings) };
    } catch (err) {
      return { ok: false, error: { code: err.code || 'unknown', message: err.message || 'Something went wrong.' } };
    }
  });
  ipcMain.handle('probe:cancel', () => engine.cancelProbe());

  ipcMain.handle('jobs:list', () => ({ jobs: manager.list(), resumed: manager.resumedCount }));
  ipcMain.handle('jobs:add', (_e, request) => {
    const { job, duplicate } = manager.add(request);
    return { jobId: job.id, duplicate };
  });
  ipcMain.handle('jobs:pause', (_e, id) => manager.pause(id));
  ipcMain.handle('jobs:resume', (_e, id) => manager.resume(id));
  ipcMain.handle('jobs:retry', (_e, id, itemKey) => manager.retry(id, itemKey));
  ipcMain.handle('jobs:cancel', (_e, id) => manager.cancel(id));
  ipcMain.handle('jobs:remove', (_e, id) => manager.remove(id));
  ipcMain.handle('jobs:clearFinished', () => manager.clearFinished());
  ipcMain.handle('jobs:pauseAll', () => manager.pauseAll());
  ipcMain.handle('jobs:resumeAll', () => manager.resumeAll());

  ipcMain.handle('settings:get', () => store.settings);
  ipcMain.handle('settings:set', (_e, patch) => {
    const before = store.settings;
    const next = store.updateSettings(patch);
    if (patch.theme && patch.theme !== before.theme) applyTheme();
    if (patch.maxConcurrent && patch.maxConcurrent !== before.maxConcurrent) manager.pump();
    if (patch.speedProfile && patch.speedProfile !== before.speedProfile) manager.applySpeed();
    if (patch.cookieSource && patch.cookieSource !== before.cookieSource) manager.retryAuthFailures();
    return next;
  });

  ipcMain.handle('dialog:folder', async (_e, current) => {
    const res = await dialog.showOpenDialog(win, {
      title: 'Choose download folder',
      defaultPath: current || store.settings.downloadDir,
      properties: ['openDirectory', 'createDirectory'],
    });
    return res.canceled ? null : res.filePaths[0];
  });
  ipcMain.handle('dialog:cookieFile', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: 'Choose a cookies.txt file',
      filters: [{ name: 'Cookies', extensions: ['txt'] }],
      properties: ['openFile'],
    });
    return res.canceled ? null : res.filePaths[0];
  });

  ipcMain.handle('shell:open', async (_e, target) => {
    if (!target) return false;
    if (!fs.existsSync(target)) return false;
    return (await shell.openPath(target)) === '';
  });
  ipcMain.handle('shell:reveal', (_e, target) => {
    if (target && fs.existsSync(target)) {
      shell.showItemInFolder(target);
      return true;
    }
    return false;
  });
  ipcMain.handle('shell:openFolder', async (_e, dir) => {
    const folder = dir || store.settings.downloadDir;
    fs.mkdirSync(folder, { recursive: true });
    return (await shell.openPath(folder)) === '';
  });
  ipcMain.handle('clipboard:read', () => clipboard.readText());

  ipcMain.handle('access:browsers', () => access.detectBrowsers());
  ipcMain.handle('access:vpn', () => access.detectVpn());
  ipcMain.handle('access:check', async (_e, source, file, url) => {
    const candidate = { ...store.settings, cookieSource: source, cookieFile: file || store.settings.cookieFile };
    const result = await engine.checkAccess(candidate, url);
    if (result.ok) {
      store.updateSettings({ cookieSource: candidate.cookieSource, cookieFile: candidate.cookieFile });
      manager.retryAuthFailures();
    }
    return { ...result, settings: store.settings };
  });

  ipcMain.handle('engine:info', () => engineState);
  ipcMain.handle('engine:update', async () => {
    await refreshEngine();
    return engineState;
  });
  ipcMain.handle('app:info', () => ({ version: app.getVersion() }));
  ipcMain.handle('updates:info', () => updater.state);
  ipcMain.handle('updates:check', () => updater.check());
  ipcMain.handle('updates:install', () => installUpdate());
  ipcMain.handle('updates:page', () => shell.openExternal(RELEASES_PAGE));
  ipcMain.on('net:online', (_e, online) => manager.setOnline(Boolean(online)));
}

function boot() {
  if (app.isPackaged && !process.argv.includes('--updated') && reopenAfterInstall()) {
    if (Notification.isSupported()) new Notification({ title: 'Pluck is finishing an update', body: 'It will open by itself in a moment.', silent: true }).show();
    setTimeout(() => app.quit(), 1000);
    return;
  }
  Menu.setApplicationMenu(null);
  store = new Store();
  if (store.settings.cookieSource === 'account') store.updateSettings({ cookieSource: 'none' });
  fs.rm(path.join(app.getPath('userData'), 'youtube-cookies.txt'), { force: true }, () => {});
  fs.rm(path.join(app.getPath('userData'), 'Partitions', 'youtube-account'), { recursive: true, force: true }, () => {});
  nativeTheme.themeSource = store.settings.theme;
  manager = new DownloadManager(store);
  manager.on('update', (job) => {
    send('jobs:update', job);
    updateTaskbar();
  });
  manager.on('removed', (id) => {
    send('jobs:removed', id);
    updateTaskbar();
  });
  manager.on('finished', (job) => {
    if (!store.settings.notify || !Notification.isSupported()) return;
    if (win && win.isFocused()) return;
    const failed = job.items.filter((i) => i.status === 'error').length;
    const done = job.items.length - failed;
    const body =
      job.kind === 'playlist'
        ? `${done} of ${job.items.length} videos downloaded${failed ? ` · ${failed} failed` : ''}`
        : failed
          ? 'Download failed'
          : 'Download complete';
    const note = new Notification({ title: job.title, body, silent: false });
    note.on('click', focusWindow);
    note.show();
  });
  updater = new Updater(() => store.settings.appUpdates);
  updater.on('state', (state) => send('updates:state', state));
  updater.on('announce', announceUpdate);
  nativeTheme.on('updated', applyTheme);
  registerIpc();
  createWindow();
  applyTheme();
  startEngine();
  manager.pump();
  if (store.settings.autoUpdateEngine) refreshEngine();
  updater.start();
}

app.on('before-quit', () => {
  if (manager) manager.shutdown();
});

app.on('will-quit', () => {
  if (updater && updater.installsOnQuit()) updater.install(false);
});

app.on('window-all-closed', () => {
  app.quit();
});
