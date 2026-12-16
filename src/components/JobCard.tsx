import { memo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock,
  FolderOpen,
  ListVideo,
  Loader2,
  Music2,
  PauseCircle,
  Pause,
  Play,
  RotateCcw,
  WifiOff,
  X,
} from 'lucide-react';
import type { Job, JobItem } from '../types';
import { formatBytes, formatEta, formatSpeed, jobStats, optionsSummary } from '../lib/format';
import { IconButton, ProgressBar, Thumb } from './ui';

interface Props {
  job: Job;
  offline: boolean;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onRetry: (id: string, itemKey?: string) => void;
  onRemove: (job: Job) => void;
  onOpen: (path: string) => void;
  onReveal: (path: string, dir: string) => void;
  onFixAuth: () => void;
}

const PHASE_TEXT: Record<string, string> = {
  starting: 'Preparing…',
  merging: 'Merging video and audio…',
  converting: 'Converting audio…',
  finishing: 'Finishing up…',
};

function ItemStatusIcon({ item, paused }: { item: JobItem; paused: boolean }) {
  if (item.status === 'done')
    return (
      <span className="status-ico done">
        <CheckCircle2 size={15} />
      </span>
    );
  if (item.status === 'error')
    return (
      <span className="status-ico error">
        <AlertCircle size={15} />
      </span>
    );
  if (item.status === 'downloading')
    return (
      <span className="status-ico">
        <Loader2 size={14} className="spin" style={{ color: 'var(--accent)' }} />
      </span>
    );
  if (item.status === 'paused' || paused)
    return (
      <span className="status-ico queued">
        <PauseCircle size={15} />
      </span>
    );
  return (
    <span className="status-ico queued">
      {item.retryAt ? <Clock size={14} /> : <Circle size={13} />}
    </span>
  );
}

function itemState(item: JobItem, paused: boolean) {
  if (item.status === 'downloading') {
    if (item.phase && item.phase !== 'downloading') return PHASE_TEXT[item.phase];
    return (
      <>
        <span className="mini-progress">
          <div style={{ width: `${(item.progress || 0) * 100}%` }} />
        </span>
        <span className="tabular">{Math.round((item.progress || 0) * 100)}%</span>
      </>
    );
  }
  if (item.status === 'done') return formatBytes(item.size);
  if (item.status === 'error') return item.error;
  if (item.status === 'paused' || paused) return item.progress ? `Paused · ${Math.round(item.progress * 100)}%` : 'Paused';
  if (item.retryAt) return 'Retrying soon';
  return 'Waiting';
}

function JobCardImpl({ job, offline, onPause, onResume, onRetry, onRemove, onOpen, onReveal, onFixAuth }: Props) {
  const [expanded, setExpanded] = useState(false);
  const s = jobStats(job);
  const first = job.items[0];
  const isPlaylist = job.kind === 'playlist';
  const doneFile = !isPlaylist && first?.status === 'done' ? first.filePath : null;
  const current = s.running[0];
  const tone = s.state === 'paused' ? 'paused' : s.state === 'done' ? 'done' : s.state === 'error' ? 'error' : undefined;
  const indeterminate = s.state === 'active' && !isPlaylist && current && (current.phase === 'starting' || current.phase === 'merging' || current.phase === 'converting' || current.phase === 'finishing');
  const firstDone = job.items.find((i) => i.status === 'done' && i.filePath);

  let status: React.ReactNode;
  if (s.state === 'active') {
    if (!isPlaylist && current.phase && current.phase !== 'downloading') {
      status = <span>{PHASE_TEXT[current.phase]}</span>;
    } else {
      const parts: string[] = [];
      if (isPlaylist) parts.push(`${s.done} of ${s.total} done`);
      parts.push(`${Math.round(s.progress * 100)}%`);
      if (!isPlaylist && current.size) parts.push(`${formatBytes(current.downloaded)} of ${formatBytes(current.size)}`);
      if (s.speed) parts.push(formatSpeed(s.speed));
      if (s.eta) parts.push(formatEta(s.eta));
      status = <span className="tabular">{parts.join('  ·  ')}</span>;
    }
  } else if (s.state === 'queued') {
    status = offline ? (
      <span className="warn">
        <WifiOff size={13} /> Waiting for connection
      </span>
    ) : s.waitingRetry ? (
      <span className="warn">
        <RotateCcw size={13} /> {s.waitingRetry.error || 'Retrying soon…'}
      </span>
    ) : (
      <span className="muted">{isPlaylist && s.done ? `${s.done} of ${s.total} done · waiting` : 'Waiting in queue'}</span>
    );
  } else if (s.state === 'paused') {
    status = (
      <span className="muted tabular">
        Paused · {Math.round(s.progress * 100)}%{isPlaylist ? ` · ${s.done} of ${s.total} done` : ''}
      </span>
    );
  } else if (s.state === 'done') {
    status = (
      <span className="ok">
        <CheckCircle2 size={14} /> {isPlaylist ? `${s.total} videos` : 'Completed'}
        <span className="muted tabular" style={{ fontWeight: 400 }}>
          · {formatBytes(isPlaylist ? job.items.reduce((sum, i) => sum + (i.size || 0), 0) : first.size)}
        </span>
      </span>
    );
  } else if (s.state === 'partial') {
    status = (
      <span className="bad">
        <AlertCircle size={14} /> {s.done} downloaded · {s.failed} failed
      </span>
    );
  } else {
    status = (
      <span className="bad" title={first?.error || ''}>
        <AlertCircle size={14} /> {isPlaylist ? 'All downloads failed' : first?.error || 'Download failed'}
      </span>
    );
  }

  const canPause = s.state === 'active' || s.state === 'queued';
  const canRetry = s.state === 'error' || s.state === 'partial';

  return (
    <div className="card job">
      <div className="job-main">
        <div
          className={`job-thumb ${doneFile ? 'clickable' : ''}`}
          onClick={() => doneFile && onOpen(doneFile)}
          title={doneFile ? 'Open' : undefined}
        >
          <Thumb src={job.thumbnail} />
          {isPlaylist && (
            <span className="stack">
              <ListVideo size={12} /> {s.total}
            </span>
          )}
          {!isPlaylist && job.options.mode === 'audio' && (
            <span className="stack">
              <Music2 size={12} /> Audio
            </span>
          )}
          {doneFile && (
            <span className="play">
              <Play size={22} fill="currentColor" />
            </span>
          )}
        </div>
        <div className="job-body">
          <div className="job-title" title={job.title}>
            {job.title}
          </div>
          <div className="job-sub">
            <span className="pill">{optionsSummary(job.options)}</span>
            {job.channel && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{job.channel}</span>}
          </div>
          <ProgressBar value={s.state === 'done' ? 1 : s.progress} tone={tone} indeterminate={Boolean(indeterminate)} />
          <div className="job-status">
            {status}
            {(s.state === 'error' || s.state === 'partial') && job.items.some((i) => i.errorCode === 'auth' || i.errorCode === 'cookies') && (
              <button type="button" className="btn btn-ghost btn-sm" style={{ height: 22, color: 'var(--accent-text)' }} onClick={onFixAuth}>
                Fix access
              </button>
            )}
          </div>
        </div>
        <div className="job-actions">
          {canPause && (
            <IconButton label="Pause" onClick={() => onPause(job.id)}>
              <Pause size={16} />
            </IconButton>
          )}
          {s.state === 'paused' && (
            <IconButton label="Resume" onClick={() => onResume(job.id)}>
              <Play size={16} />
            </IconButton>
          )}
          {canRetry && (
            <IconButton label={isPlaylist ? 'Retry failed' : 'Retry'} onClick={() => onRetry(job.id)}>
              <RotateCcw size={16} />
            </IconButton>
          )}
          {(doneFile || firstDone || isPlaylist) && (
            <IconButton label="Show in folder" onClick={() => onReveal(doneFile || firstDone?.filePath || '', job.dir)}>
              <FolderOpen size={16} />
            </IconButton>
          )}
          <IconButton label={s.state === 'done' || s.state === 'partial' || s.state === 'error' ? 'Remove from list' : 'Cancel download'} danger onClick={() => onRemove(job)}>
            <X size={16} />
          </IconButton>
          {isPlaylist && (
            <IconButton label={expanded ? 'Hide videos' : 'Show videos'} onClick={() => setExpanded(!expanded)}>
              <ChevronDown size={16} style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
            </IconButton>
          )}
        </div>
      </div>
      {isPlaylist && expanded && (
        <div className="job-items">
          {job.items.map((item) => (
            <div className="job-item" key={item.key}>
              <ItemStatusIcon item={item} paused={job.paused} />
              <span className="idx tabular">{item.index}</span>
              <span
                className="name"
                title={item.title}
                style={{ cursor: item.status === 'done' && item.filePath ? 'pointer' : 'default' }}
                onClick={() => item.status === 'done' && item.filePath && onOpen(item.filePath)}
              >
                {item.title}
              </span>
              <span className={`state ${item.status === 'error' ? 'bad' : ''}`} title={item.status === 'error' ? item.error || '' : undefined}>
                {itemState(item, job.paused)}
              </span>
              {item.status === 'error' && (
                <IconButton size="sm" label="Retry" onClick={() => onRetry(job.id, item.key)}>
                  <RotateCcw size={13} />
                </IconButton>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export const JobCard = memo(JobCardImpl);
