export type Mode = 'video' | 'audio';
export type Container = 'mp4' | 'mkv';
export type AudioFormat = 'mp3' | 'm4a' | 'opus' | 'flac' | 'wav';
export type AudioBitrate = '320' | '256' | '192' | '128';
export type Quality = 'best' | number;

export interface DownloadOptions {
  mode: Mode;
  quality: Quality;
  container: Container;
  audioFormat: AudioFormat;
  audioBitrate: AudioBitrate;
}

export interface QualityInfo {
  height: number;
  fps: number | null;
  hdr: boolean;
  size: { mp4: number | null; mkv: number | null };
}

export interface VideoInfo {
  kind: 'video';
  id: string;
  url: string;
  title: string;
  channel: string | null;
  duration: number | null;
  viewCount: number | null;
  uploadDate: string | null;
  thumbnail: string | null;
  isLive: boolean;
  qualities: QualityInfo[];
  audio: { bitrate: number | null; size: number | null; m4aSize: number | null } | null;
  playlist: { listId: string; url: string } | null;
}

export interface PlaylistEntry {
  index: number;
  id: string;
  url: string;
  title: string;
  channel: string | null;
  duration: number | null;
  thumbnail: string | null;
  available: boolean;
}

export interface PlaylistInfo {
  kind: 'playlist';
  id: string;
  url: string;
  title: string;
  channel: string | null;
  thumbnail: string | null;
  entries: PlaylistEntry[];
}

export type ProbeResult = VideoInfo | PlaylistInfo;

export interface ProbeError {
  code: string;
  message: string;
}

export type ItemStatus = 'queued' | 'downloading' | 'paused' | 'done' | 'error';
export type ItemPhase = 'starting' | 'downloading' | 'merging' | 'converting' | 'finishing' | null;

export interface JobItem {
  key: string;
  id: string;
  index: number;
  url: string;
  title: string;
  thumbnail: string | null;
  duration: number | null;
  status: ItemStatus;
  phase: ItemPhase;
  progress: number;
  downloaded: number;
  size: number | null;
  speed: number | null;
  eta: number | null;
  error: string | null;
  errorCode: string | null;
  attempts: number;
  retryAt: number | null;
  formatId: string | null;
  filePath: string | null;
}

export interface Job {
  id: string;
  kind: 'video' | 'playlist';
  url: string;
  title: string;
  channel: string | null;
  thumbnail: string | null;
  options: DownloadOptions;
  dir: string;
  total: number;
  paused: boolean;
  createdAt: number;
  finishedAt: number | null;
  items: JobItem[];
}

export interface AddJobRequest {
  kind: 'video' | 'playlist';
  url: string;
  title: string;
  channel: string | null;
  thumbnail: string | null;
  options: DownloadOptions;
  total: number;
  items: { id: string; url: string; title: string; thumbnail: string | null; duration: number | null; index: number }[];
}

export type UpdateMode = 'auto' | 'ask' | 'manual';
export type Theme = 'system' | 'light' | 'dark';
export type SpeedProfile = 'slow' | 'normal' | 'fast';
export type CookieSource = 'none' | 'file' | `browser:${string}`;

export interface BrowserInfo {
  id: string;
  name: string;
  chromium: boolean;
}

export interface AccessResult {
  ok: boolean;
  code?: string;
  message?: string;
  settings: Settings;
}

export interface Settings {
  downloadDir: string;
  maxConcurrent: number;
  speedProfile: SpeedProfile;
  theme: Theme;
  notify: boolean;
  autoUpdateEngine: boolean;
  appUpdates: UpdateMode;
  cookieSource: CookieSource;
  cookieFile: string;
  lastOptions: DownloadOptions;
}

export interface EngineState {
  version: string | null;
  status: 'idle' | 'updating' | 'updated' | 'current' | 'failed';
  message: string | null;
}

export interface Release {
  version: string;
  date: string | null;
  notes: string[];
}

export interface UpdateState {
  version: string;
  status: 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'installing' | 'failed';
  latest: string | null;
  progress: number;
  releases: Release[];
  message: string | null;
  checkedAt: number | null;
  canInstall: boolean;
  updatedFrom: string | null;
}

export interface Api {
  probe(url: string): Promise<{ ok: true; result: ProbeResult } | { ok: false; error: ProbeError }>;
  cancelProbe(): Promise<void>;
  listJobs(): Promise<{ jobs: Job[]; resumed: number }>;
  addJob(request: AddJobRequest): Promise<{ jobId: string; duplicate: boolean }>;
  pauseJob(id: string): Promise<void>;
  resumeJob(id: string): Promise<void>;
  retryJob(id: string, itemKey?: string): Promise<void>;
  cancelJob(id: string): Promise<void>;
  removeJob(id: string): Promise<void>;
  clearFinished(): Promise<void>;
  pauseAll(): Promise<void>;
  resumeAll(): Promise<void>;
  getSettings(): Promise<Settings>;
  setSettings(patch: Partial<Settings>): Promise<Settings>;
  chooseFolder(current?: string): Promise<string | null>;
  chooseCookieFile(): Promise<string | null>;
  openPath(path: string): Promise<boolean>;
  revealPath(path: string): Promise<boolean>;
  openFolder(dir?: string): Promise<boolean>;
  readClipboard(): Promise<string>;
  detectBrowsers(): Promise<BrowserInfo[]>;
  detectVpn(): Promise<string | null>;
  checkAccess(source: CookieSource, file?: string, url?: string): Promise<AccessResult>;
  engineInfo(): Promise<EngineState>;
  updateEngine(): Promise<EngineState>;
  appInfo(): Promise<{ version: string }>;
  updateInfo(): Promise<UpdateState>;
  checkUpdate(): Promise<boolean>;
  installUpdate(): Promise<boolean>;
  openReleases(): Promise<void>;
  setOnline(online: boolean): void;
  onJob(cb: (job: Job) => void): () => void;
  onJobRemoved(cb: (id: string) => void): () => void;
  onEngine(cb: (state: EngineState) => void): () => void;
  onUpdate(cb: (state: UpdateState) => void): () => void;
}

declare global {
  interface Window {
    api: Api;
  }
}
