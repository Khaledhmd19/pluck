const { contextBridge, ipcRenderer } = require('electron');

const invoke =
  (channel) =>
  (...args) =>
    ipcRenderer.invoke(channel, ...args);

const subscribe = (channel) => (callback) => {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('api', {
  probe: invoke('probe'),
  cancelProbe: invoke('probe:cancel'),
  listJobs: invoke('jobs:list'),
  addJob: invoke('jobs:add'),
  pauseJob: invoke('jobs:pause'),
  resumeJob: invoke('jobs:resume'),
  retryJob: invoke('jobs:retry'),
  cancelJob: invoke('jobs:cancel'),
  removeJob: invoke('jobs:remove'),
  clearFinished: invoke('jobs:clearFinished'),
  pauseAll: invoke('jobs:pauseAll'),
  resumeAll: invoke('jobs:resumeAll'),
  getSettings: invoke('settings:get'),
  setSettings: invoke('settings:set'),
  chooseFolder: invoke('dialog:folder'),
  chooseCookieFile: invoke('dialog:cookieFile'),
  openPath: invoke('shell:open'),
  revealPath: invoke('shell:reveal'),
  openFolder: invoke('shell:openFolder'),
  readClipboard: invoke('clipboard:read'),
  detectBrowsers: invoke('access:browsers'),
  detectVpn: invoke('access:vpn'),
  checkAccess: invoke('access:check'),
  engineInfo: invoke('engine:info'),
  updateEngine: invoke('engine:update'),
  appInfo: invoke('app:info'),
  updateInfo: invoke('updates:info'),
  checkUpdate: invoke('updates:check'),
  installUpdate: invoke('updates:install'),
  openReleases: invoke('updates:page'),
  setOnline: (online) => ipcRenderer.send('net:online', online),
  onJob: subscribe('jobs:update'),
  onJobRemoved: subscribe('jobs:removed'),
  onEngine: subscribe('engine:update'),
  onUpdate: subscribe('updates:state'),
});
