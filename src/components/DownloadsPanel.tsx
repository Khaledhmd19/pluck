import { useMemo, useState } from 'react';
import { CheckCheck, Download, FolderOpen, Pause, Play, Rabbit, Turtle, Zap } from 'lucide-react';
import type { Job, SpeedProfile } from '../types';
import { formatSpeed, jobStats } from '../lib/format';
import { JobCard } from './JobCard';
import { IconButton, Segmented } from './ui';

type Filter = 'all' | 'active' | 'done' | 'failed';

interface Props {
  jobs: Job[];
  offline: boolean;
  speed: SpeedProfile;
  onSpeed: (speed: SpeedProfile) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onRetry: (id: string, itemKey?: string) => void;
  onRemove: (job: Job) => void;
  onOpen: (path: string) => void;
  onReveal: (path: string, dir: string) => void;
  onOpenFolder: () => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onClearFinished: () => void;
  onFixAuth: () => void;
}

export function DownloadsPanel(props: Props) {
  const { jobs, offline } = props;
  const [filter, setFilter] = useState<Filter>('all');
  const stats = useMemo(() => jobs.map((j) => ({ job: j, s: jobStats(j) })), [jobs]);
  const counts = useMemo(() => {
    const c = { all: jobs.length, active: 0, done: 0, failed: 0 };
    for (const { s } of stats) {
      if (s.state === 'active' || s.state === 'queued' || s.state === 'paused') c.active++;
      else if (s.state === 'done') c.done++;
      else c.failed++;
    }
    return c;
  }, [stats, jobs.length]);

  const visible = stats.filter(({ s }) => {
    if (filter === 'active') return s.state === 'active' || s.state === 'queued' || s.state === 'paused';
    if (filter === 'done') return s.state === 'done';
    if (filter === 'failed') return s.state === 'error' || s.state === 'partial';
    return true;
  });

  const running = stats.filter(({ s }) => s.state === 'active');
  const speed = running.reduce((sum, { s }) => sum + s.speed, 0);
  const anyActive = stats.some(({ s }) => s.state === 'active' || s.state === 'queued');
  const anyPaused = stats.some(({ s }) => s.state === 'paused');

  let summary = '';
  if (offline && anyActive) summary = 'Offline — downloads will continue when you’re back online';
  else if (running.length) summary = `${running.length} downloading${speed ? ` · ${formatSpeed(speed)}` : ''}`;
  else if (anyPaused) summary = 'Paused';
  else if (jobs.length) summary = 'All caught up';

  return (
    <>
      <div className="dl-head">
        <div className="dl-top">
          <h2>Downloads</h2>
          <span className="summary tabular">{summary}</span>
          <div className="speed-switch">
            <Segmented<SpeedProfile>
              label="Download speed"
              value={props.speed}
              onChange={props.onSpeed}
              options={[
                { value: 'slow', label: <><Turtle size={14} /> Slow</>, title: 'Slow — one connection, capped at 1 MB/s per download. Leaves room for browsing and calls.' },
                { value: 'normal', label: <><Rabbit size={14} /> Normal</>, title: 'Normal — 4 connections per download' },
                { value: 'fast', label: <><Zap size={14} /> Fast</>, title: 'Fast — 12 connections per download for full speed' },
              ]}
            />
          </div>
        </div>
        <div className="dl-bar">
          <div className="filters" role="tablist">
            {jobs.length > 0 &&
              (
                [
                  ['all', 'All'],
                  ['active', 'In progress'],
                  ['done', 'Completed'],
                  ['failed', 'Failed'],
                ] as const
              ).map(([key, label]) =>
                key === 'failed' && !counts.failed && filter !== 'failed' ? null : (
                  <button key={key} type="button" role="tab" aria-selected={filter === key} className={`chip ${filter === key ? 'on' : ''}`} onClick={() => setFilter(key)}>
                    {label}
                    <span className="n tabular">{counts[key]}</span>
                  </button>
                ),
              )}
          </div>
          <div className="dl-actions">
            {anyActive && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={props.onPauseAll}>
                <Pause size={14} /> Pause all
              </button>
            )}
            {!anyActive && anyPaused && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={props.onResumeAll}>
                <Play size={14} /> Resume all
              </button>
            )}
            {counts.done > 0 && (
              <IconButton label="Clear completed (files are kept)" size="sm" onClick={props.onClearFinished}>
                <CheckCheck size={15} />
              </IconButton>
            )}
            <IconButton label="Open download folder" size="sm" onClick={props.onOpenFolder}>
              <FolderOpen size={15} />
            </IconButton>
          </div>
        </div>
      </div>
      {jobs.length === 0 ? (
        <div className="empty" style={{ minHeight: 'calc(100% - 70px)' }}>
          <div className="art">
            <Download size={26} />
          </div>
          <h3>No downloads yet</h3>
          <p>Paste a link on the left. Your downloads show up here and pick up where they left off if anything interrupts them.</p>
        </div>
      ) : (
        <div className="job-list">
          {visible.map(({ job }) => (
            <JobCard
              key={job.id}
              job={job}
              offline={offline}
              onPause={props.onPause}
              onResume={props.onResume}
              onRetry={props.onRetry}
              onRemove={props.onRemove}
              onOpen={props.onOpen}
              onReveal={props.onReveal}
              onFixAuth={props.onFixAuth}
            />
          ))}
          {!visible.length && <div className="empty" style={{ padding: 48 }}>Nothing here.</div>}
        </div>
      )}
    </>
  );
}
