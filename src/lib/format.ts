import type { DownloadOptions, Job, JobItem, QualityInfo } from '../types';

export function formatBytes(bytes: number | null | undefined, digits = 1): string {
  if (!bytes || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** i;
  return `${value.toFixed(i === 0 ? 0 : value >= 100 ? 0 : digits)} ${units[i]}`;
}

export function formatSpeed(bps: number | null | undefined): string {
  return bps ? `${formatBytes(bps)}/s` : '';
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds && seconds !== 0) return '';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

export function formatLongDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h) return `${h}h ${m}m`;
  return `${m} min`;
}

export function formatEta(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0) return '';
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s left`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min left`;
  return `${Math.floor(seconds / 3600)}h ${Math.round((seconds % 3600) / 60)}m left`;
}

export function formatCount(n: number | null | undefined): string {
  if (!n) return '';
  return Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

export function formatDate(yyyymmdd: string | null): string {
  if (!yyyymmdd || yyyymmdd.length !== 8) return '';
  const d = new Date(Number(yyyymmdd.slice(0, 4)), Number(yyyymmdd.slice(4, 6)) - 1, Number(yyyymmdd.slice(6, 8)));
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function qualityLabel(height: number): string {
  if (height >= 4320) return '8K';
  if (height >= 2160) return '4K';
  if (height >= 1440) return '2K';
  if (height >= 1080) return 'Full HD';
  if (height >= 720) return 'HD';
  return '';
}

export const PLAYLIST_QUALITIES = [2160, 1440, 1080, 720, 480, 360];

export const AUDIO_FORMATS = [
  { id: 'mp3', label: 'MP3', hint: 'Plays everywhere' },
  { id: 'm4a', label: 'M4A', hint: 'Original AAC, no re-encode' },
  { id: 'opus', label: 'Opus', hint: 'Smallest, best quality per MB' },
  { id: 'flac', label: 'FLAC', hint: 'Lossless container' },
  { id: 'wav', label: 'WAV', hint: 'Uncompressed' },
] as const;

export const AUDIO_BITRATES = ['320', '256', '192', '128'] as const;

export function estimateAudioSize(options: DownloadOptions, duration: number | null, audio: { bitrate: number | null; size: number | null; m4aSize: number | null } | null): number | null {
  if (!duration) return audio?.size ?? null;
  switch (options.audioFormat) {
    case 'mp3':
      return (Number(options.audioBitrate) * 1000 * duration) / 8;
    case 'm4a':
      return audio?.m4aSize ?? audio?.size ?? null;
    case 'opus':
      return audio?.size ?? null;
    case 'flac':
      return 700 * 1000 * duration / 8;
    case 'wav':
      return 1411 * 1000 * duration / 8;
  }
}

export function pickQuality(qualities: QualityInfo[], quality: DownloadOptions['quality']): QualityInfo | null {
  if (!qualities.length) return null;
  if (quality === 'best') return qualities[0];
  return qualities.find((q) => q.height <= quality) ?? qualities[qualities.length - 1];
}

export function optionsSummary(options: DownloadOptions): string {
  if (options.mode === 'audio') {
    const fmt = options.audioFormat.toUpperCase();
    return options.audioFormat === 'mp3' ? `${fmt} · ${options.audioBitrate} kbps` : fmt;
  }
  const q = options.quality === 'best' ? 'Best quality' : `${options.quality}p`;
  return `${q} · ${options.container.toUpperCase()}`;
}

export interface JobStats {
  state: 'active' | 'queued' | 'paused' | 'done' | 'error' | 'partial';
  progress: number;
  done: number;
  failed: number;
  total: number;
  running: JobItem[];
  speed: number;
  downloaded: number;
  size: number | null;
  eta: number | null;
  waitingRetry: JobItem | null;
}

export function jobStats(job: Job): JobStats {
  const total = job.items.length;
  let done = 0;
  let failed = 0;
  let progress = 0;
  let speed = 0;
  let downloaded = 0;
  let size = 0;
  let sizeKnown = true;
  let eta = 0;
  const running: JobItem[] = [];
  let waitingRetry: JobItem | null = null;
  for (const item of job.items) {
    progress += item.status === 'done' ? 1 : item.progress || 0;
    if (item.status === 'done') done++;
    if (item.status === 'error') failed++;
    if (item.status === 'downloading') {
      running.push(item);
      speed += item.speed || 0;
      eta = Math.max(eta, item.eta || 0);
    }
    if (item.status === 'queued' && item.retryAt && !waitingRetry) waitingRetry = item;
    downloaded += item.downloaded || 0;
    if (item.size) size += item.size;
    else sizeKnown = false;
  }
  const pending = total - done - failed;
  let state: JobStats['state'];
  if (job.paused && pending) state = 'paused';
  else if (running.length) state = 'active';
  else if (pending) state = 'queued';
  else if (failed === total) state = 'error';
  else if (failed) state = 'partial';
  else state = 'done';
  return {
    state,
    progress: total ? progress / total : 0,
    done,
    failed,
    total,
    running,
    speed,
    downloaded,
    size: sizeKnown && size ? size : null,
    eta: job.kind === 'video' ? eta || null : null,
    waitingRetry,
  };
}

export function isYouTubeLike(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 2000 || /\s/.test(t)) return false;
  return /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(t);
}
