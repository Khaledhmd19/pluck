import type { Api, EngineState, Job, JobItem, PlaylistInfo, Settings, VideoInfo, UpdateState } from '../types';

const thumb = (id: string, size = 'mqdefault') => `https://i.ytimg.com/vi/${id}/${size}.jpg`;

const video: VideoInfo = {
  kind: 'video',
  id: 'aqz-KE-bpKQ',
  url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
  title: 'Big Buck Bunny 60fps 4K - Official Blender Foundation Short Film',
  channel: 'Blender',
  duration: 635,
  viewCount: 17_400_000,
  uploadDate: '20141110',
  thumbnail: thumb('aqz-KE-bpKQ', 'maxresdefault'),
  isLive: false,
  qualities: [
    { height: 2160, fps: 60, hdr: false, size: { mp4: 1_420_000_000, mkv: 980_000_000 } },
    { height: 1440, fps: 60, hdr: false, size: { mp4: 640_000_000, mkv: 470_000_000 } },
    { height: 1080, fps: 60, hdr: false, size: { mp4: 352_000_000, mkv: 230_000_000 } },
    { height: 720, fps: 60, hdr: false, size: { mp4: 182_000_000, mkv: 120_000_000 } },
    { height: 480, fps: 30, hdr: false, size: { mp4: 61_000_000, mkv: 44_000_000 } },
    { height: 360, fps: 30, hdr: false, size: { mp4: 38_000_000, mkv: 28_000_000 } },
    { height: 240, fps: 30, hdr: false, size: { mp4: 21_000_000, mkv: 16_000_000 } },
    { height: 144, fps: 30, hdr: false, size: { mp4: 11_000_000, mkv: 9_000_000 } },
  ],
  audio: { bitrate: 129, size: 10_300_000, m4aSize: 10_300_000 },
  playlist: { listId: 'PLdemo', url: 'https://www.youtube.com/playlist?list=PLdemo' },
};

const ids = ['cQCznrRC9L0', 'Q1fMMYyt0I4', 'aqz-KE-bpKQ', 'eRsGyueVLvQ', 'R6MlUcmOul8', 'WhWc3b3KhnY', 'mN0zPOpADL4', 'TLkA0RELQ1g'];
const playlist: PlaylistInfo = {
  kind: 'playlist',
  id: 'PLdemo',
  url: 'https://www.youtube.com/playlist?list=PLdemo',
  title: 'Blender Open Movies — The Complete Collection',
  channel: 'Blender Studio',
  thumbnail: thumb(ids[0]),
  entries: Array.from({ length: 24 }, (_, i) => ({
    index: i + 1,
    id: ids[i % ids.length],
    url: `https://www.youtube.com/watch?v=${ids[i % ids.length]}`,
    title: i === 6 ? '[Private video]' : ['Sprite Fright', 'Charge', 'Big Buck Bunny', 'Sintel', 'Tears of Steel', 'Cosmos Laundromat', 'Coffee Run', 'Spring'][i % 8] + ` — Open Movie ${i + 1}`,
    channel: 'Blender Studio',
    duration: 300 + ((i * 137) % 600),
    thumbnail: thumb(ids[i % ids.length]),
    available: i !== 6,
  })),
};

function item(partial: Partial<JobItem> & { index: number; id: string; title: string }): JobItem {
  return {
    key: `${partial.id}-${partial.index}`,
    url: '',
    thumbnail: thumb(partial.id),
    duration: 600,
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
    ...partial,
  };
}

const now = Date.now();
let jobs: Job[] = [
  {
    id: 'j1',
    kind: 'video',
    url: '',
    title: 'Sintel — Third Open Movie by Blender Foundation',
    channel: 'Blender',
    thumbnail: thumb('eRsGyueVLvQ'),
    options: { mode: 'video', quality: 1080, container: 'mp4', audioFormat: 'mp3', audioBitrate: '320' },
    dir: 'C:\\Users\\me\\Downloads\\Pluck',
    total: 1,
    paused: false,
    createdAt: now,
    finishedAt: null,
    items: [item({ index: 1, id: 'eRsGyueVLvQ', title: 'Sintel', status: 'downloading', phase: 'downloading', progress: 0.42, downloaded: 148_000_000, size: 352_000_000, speed: 6_400_000, eta: 32 })],
  },
  {
    id: 'j2',
    kind: 'playlist',
    url: '',
    title: 'Blender Studio Logs',
    channel: 'Blender Studio',
    thumbnail: thumb('cQCznrRC9L0'),
    options: { mode: 'audio', quality: 'best', container: 'mp4', audioFormat: 'mp3', audioBitrate: '320' },
    dir: 'C:\\Users\\me\\Downloads\\Pluck\\Blender Studio Logs',
    total: 6,
    paused: false,
    createdAt: now - 1000,
    finishedAt: null,
    items: [
      item({ index: 1, id: 'cQCznrRC9L0', title: 'Training Galore & DOGWALK XR - Blender Studio Log 33', status: 'done', progress: 1, size: 28_000_000, filePath: 'x' }),
      item({ index: 2, id: 'Q1fMMYyt0I4', title: 'Raising the Steaks - Blender Studio Log 32', status: 'done', progress: 1, size: 31_000_000, filePath: 'x' }),
      item({ index: 3, id: 'R6MlUcmOul8', title: 'Tears of Steel', status: 'downloading', phase: 'converting', progress: 0.999, speed: null }),
      item({ index: 4, id: 'WhWc3b3KhnY', title: 'Spring - Blender Open Movie', status: 'downloading', phase: 'downloading', progress: 0.31, speed: 2_100_000 }),
      item({ index: 5, id: 'mN0zPOpADL4', title: 'Agent 327: Operation Barbershop', status: 'error', error: 'This video is private.', errorCode: 'unavailable' }),
      item({ index: 6, id: 'TLkA0RELQ1g', title: 'Coffee Run', status: 'queued' }),
    ],
  },
  {
    id: 'j3',
    kind: 'video',
    url: '',
    title: 'Cosmos Laundromat — First Cycle. Official Blender Foundation release.',
    channel: 'Blender',
    thumbnail: thumb('Y-rmzh0PI3c'),
    options: { mode: 'video', quality: 'best', container: 'mkv', audioFormat: 'mp3', audioBitrate: '320' },
    dir: '',
    total: 1,
    paused: true,
    createdAt: now - 2000,
    finishedAt: null,
    items: [item({ index: 1, id: 'Y-rmzh0PI3c', title: 'Cosmos', status: 'paused', progress: 0.63, size: 880_000_000, downloaded: 554_000_000 })],
  },
  {
    id: 'j4',
    kind: 'video',
    url: '',
    title: 'Big Buck Bunny 60fps 4K - Official Blender Foundation Short Film',
    channel: 'Blender',
    thumbnail: thumb('aqz-KE-bpKQ'),
    options: { mode: 'video', quality: 'best', container: 'mp4', audioFormat: 'mp3', audioBitrate: '320' },
    dir: '',
    total: 1,
    paused: false,
    createdAt: now - 3000,
    finishedAt: now,
    items: [item({ index: 1, id: 'aqz-KE-bpKQ', title: 'BBB', status: 'done', progress: 1, size: 1_420_000_000, filePath: 'C:\\x.mp4' })],
  },
  {
    id: 'j5',
    kind: 'video',
    url: '',
    title: 'Age restricted example video',
    channel: 'Someone',
    thumbnail: thumb('TLkA0RELQ1g'),
    options: { mode: 'audio', quality: 'best', container: 'mp4', audioFormat: 'm4a', audioBitrate: '320' },
    dir: '',
    total: 1,
    paused: false,
    createdAt: now - 4000,
    finishedAt: now,
    items: [item({ index: 1, id: 'TLkA0RELQ1g', title: 'x', status: 'error', error: 'This video is age-restricted. Sign in to YouTube in Settings to download it.', errorCode: 'auth' })],
  },
];

export function installMockApi() {
  let settings: Settings = {
    downloadDir: 'C:\\Users\\me\\Downloads\\Pluck',
    maxConcurrent: 3,
    speedProfile: 'fast',
    theme: 'system',
    notify: true,
    autoUpdateEngine: true,
    appUpdates: 'auto',
    cookieSource: 'none',
    cookieFile: '',
    lastOptions: { mode: 'video', quality: 'best', container: 'mp4', audioFormat: 'mp3', audioBitrate: '320' },
  };
  const engine: EngineState = { version: '2026.11.23', status: 'current', message: null };
  let update: UpdateState = {
    version: '1.0.0',
    status: 'ready',
    latest: '1.1.0',
    progress: 1,
    releases: [
      { version: '1.1.0', date: '2026-12-16', notes: ['Pluck can now update itself.', 'A new list shows what changed in each version.'] },
      { version: '1.0.1', date: '2026-12-01', notes: ['Faster playlist downloads.'] },
    ],
    message: null,
    checkedAt: now,
    canInstall: true,
    updatedFrom: null,
  };
  const updateListeners = new Set<(state: UpdateState) => void>();
  const setUpdate = (patch: Partial<UpdateState>) => {
    update = { ...update, ...patch };
    updateListeners.forEach((l) => l(update));
  };
  const listeners = new Set<(job: Job) => void>();
  const removed = new Set<(id: string) => void>();
  const emit = (job: Job) => listeners.forEach((l) => l({ ...job, items: job.items.map((i) => ({ ...i })) }));

  setInterval(() => {
    for (const job of jobs) {
      if (job.paused) continue;
      for (const it of job.items) {
        if (it.status !== 'downloading' || it.phase !== 'downloading') continue;
        it.progress = Math.min(0.995, it.progress + 0.004);
        it.downloaded = it.size ? it.size * it.progress : 0;
        it.speed = 5_000_000 + Math.random() * 2_000_000;
        it.eta = it.eta ? Math.max(1, it.eta - 0.2) : null;
      }
      emit(job);
    }
  }, 400);

  const find = (id: string) => jobs.find((j) => j.id === id)!;
  const api: Api = {
    probe: (url) =>
      new Promise((resolve) =>
        setTimeout(() => {
          if (url.includes('bot')) resolve({ ok: false, error: { code: 'auth', message: 'YouTube wants to confirm you’re not a bot before it allows this download.' } });
          else if (url.includes('list=') && !url.includes('v=')) resolve({ ok: true, result: playlist });
          else if (url.includes('bad')) resolve({ ok: false, error: { code: 'unavailable', message: 'This video is unavailable.' } });
          else resolve({ ok: true, result: video });
        }, 1200),
      ),
    cancelProbe: async () => {},
    listJobs: async () => ({ jobs, resumed: 2 }),
    addJob: async (req) => {
      const job: Job = {
        id: String(Math.random()),
        kind: req.kind,
        url: req.url,
        title: req.title,
        channel: req.channel,
        thumbnail: req.thumbnail,
        options: req.options,
        dir: settings.downloadDir,
        total: req.total,
        paused: false,
        createdAt: Date.now(),
        finishedAt: null,
        items: req.items.map((i) => item({ ...i, status: 'downloading', phase: 'starting' })),
      };
      jobs = [job, ...jobs];
      emit(job);
      setTimeout(() => {
        job.items.forEach((i) => {
          i.phase = 'downloading';
          i.size = 200_000_000;
        });
        emit(job);
      }, 2500);
      return { jobId: job.id, duplicate: false };
    },
    pauseJob: async (id) => {
      const j = find(id);
      j.paused = true;
      j.items.forEach((i) => i.status === 'downloading' && (i.status = 'paused'));
      emit(j);
    },
    resumeJob: async (id) => {
      const j = find(id);
      j.paused = false;
      j.items.forEach((i) => {
        if (i.status === 'paused') {
          i.status = 'downloading';
          i.phase = 'downloading';
        }
      });
      emit(j);
    },
    retryJob: async (id) => {
      const j = find(id);
      j.items.forEach((i) => i.status === 'error' && Object.assign(i, { status: 'queued', error: null }));
      emit(j);
    },
    cancelJob: async (id) => {
      jobs = jobs.filter((j) => j.id !== id);
      removed.forEach((r) => r(id));
    },
    removeJob: async (id) => {
      jobs = jobs.filter((j) => j.id !== id);
      removed.forEach((r) => r(id));
    },
    clearFinished: async () => {
      const gone = jobs.filter((j) => j.items.every((i) => i.status === 'done'));
      jobs = jobs.filter((j) => !gone.includes(j));
      gone.forEach((g) => removed.forEach((r) => r(g.id)));
    },
    pauseAll: async () => jobs.forEach((j) => api.pauseJob(j.id)),
    resumeAll: async () => jobs.forEach((j) => api.resumeJob(j.id)),
    getSettings: async () => settings,
    setSettings: async (patch) => (settings = { ...settings, ...patch }),
    chooseFolder: async () => 'D:\\Media\\YouTube',
    chooseCookieFile: async () => null,
    openPath: async () => true,
    revealPath: async () => true,
    openFolder: async () => true,
    readClipboard: async () => 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    detectBrowsers: async () => [
      { id: 'firefox', name: 'Firefox', chromium: false },
      { id: 'chrome', name: 'Chrome', chromium: true },
      { id: 'edge', name: 'Edge', chromium: true },
      { id: 'brave', name: 'Brave', chromium: true },
    ],
    detectVpn: async () => 'ProtonVPN',
    checkAccess: (source) =>
      new Promise((resolve) =>
        setTimeout(() => {
          if (source === 'browser:firefox') {
            settings = { ...settings, cookieSource: source };
            resolve({ ok: true, settings });
          } else resolve({ ok: false, code: 'cookies', message: 'That browser encrypts its cookies in a way download tools can’t read. Use Firefox, or export a cookies.txt file.', settings });
        }, 1500),
      ),
    engineInfo: async () => engine,
    updateEngine: async () => engine,
    appInfo: async () => ({ version: '1.0.0' }),
    updateInfo: async () => update,
    checkUpdate: async () => {
      setUpdate({ status: 'checking' });
      await new Promise((resolve) => setTimeout(resolve, 900));
      setUpdate({ status: 'ready', checkedAt: Date.now() });
      return true;
    },
    installUpdate: async () => {
      setUpdate({ status: 'installing' });
      return true;
    },
    openReleases: async () => {},
    setOnline: () => {},
    onJob: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    onJobRemoved: (cb) => {
      removed.add(cb);
      return () => removed.delete(cb);
    },
    onEngine: () => () => {},
    onUpdate: (cb) => {
      updateListeners.add(cb);
      return () => updateListeners.delete(cb);
    },
  };
  window.api = api;
}
