import { useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ListVideo, Search, X } from 'lucide-react';
import type { DownloadOptions, PlaylistEntry, PlaylistInfo } from '../types';
import { formatDuration, formatLongDuration } from '../lib/format';
import { OptionsPicker } from './OptionsPicker';
import { FolderRow } from './FolderRow';
import { Checkbox, Thumb } from './ui';

interface Props {
  info: PlaylistInfo;
  options: DownloadOptions;
  downloadDir: string;
  onOptions: (options: DownloadOptions) => void;
  onChangeDir: () => void;
  onDownload: (entries: PlaylistEntry[]) => void;
}

function folderName(title: string) {
  return (
    title
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[. ]+$/, '')
      .slice(0, 100) || 'Playlist'
  );
}

export function PlaylistPanel({ info, options, downloadDir, onOptions, onChangeDir, onDownload }: Props) {
  const available = useMemo(() => info.entries.filter((e) => e.available), [info]);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(available.map((e) => e.index)));
  const [query, setQuery] = useState('');
  const anchor = useRef<number | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? info.entries.filter((e) => e.title.toLowerCase().includes(q) || String(e.index) === q) : info.entries;
  }, [info, query]);

  const visibleAvailable = visible.filter((e) => e.available);
  const visibleSelected = visibleAvailable.filter((e) => selected.has(e.index)).length;
  const allState = visibleSelected === 0 ? 'off' : visibleSelected === visibleAvailable.length ? 'on' : 'mixed';
  const totalDuration = info.entries.reduce((s, e) => s + (selected.has(e.index) ? e.duration || 0 : 0), 0);
  const unavailable = info.entries.length - available.length;

  const toggleAll = () => {
    const next = new Set(selected);
    if (allState === 'on') visibleAvailable.forEach((e) => next.delete(e.index));
    else visibleAvailable.forEach((e) => next.add(e.index));
    setSelected(next);
  };

  const toggle = (entry: PlaylistEntry, shift: boolean) => {
    if (!entry.available) return;
    const next = new Set(selected);
    const turnOn = !selected.has(entry.index);
    if (shift && anchor.current !== null) {
      const from = visible.findIndex((e) => e.index === anchor.current);
      const to = visible.findIndex((e) => e.index === entry.index);
      if (from !== -1 && to !== -1) {
        const [a, b] = from < to ? [from, to] : [to, from];
        for (const e of visible.slice(a, b + 1)) {
          if (!e.available) continue;
          if (turnOn) next.add(e.index);
          else next.delete(e.index);
        }
      }
    } else if (turnOn) next.add(entry.index);
    else next.delete(entry.index);
    anchor.current = entry.index;
    setSelected(next);
  };

  const chosen = info.entries.filter((e) => selected.has(e.index));

  return (
    <>
      <div className="card preview" style={{ overflow: 'visible' }}>
        <div className="pl-head">
          <div className="pl-cover thumb">
            <Thumb src={info.thumbnail} key={info.id} />
            <span className="badge left">
              <ListVideo size={11} />
              {info.entries.length}
            </span>
          </div>
          <div className="pl-info">
            <div className="preview-title" title={info.title}>
              {info.title}
            </div>
            <div className="meta">
              {info.channel && <span>{info.channel}</span>}
              {info.channel && <span className="dot" />}
              <span>{info.entries.length} videos</span>
              {unavailable ? (
                <>
                  <span className="dot" />
                  <span>{unavailable} unavailable</span>
                </>
              ) : null}
            </div>
          </div>
        </div>
        <div className="pl-options">
          <OptionsPicker options={options} onChange={onOptions} />
          <FolderRow dir={downloadDir} suffix={folderName(info.title)} onChange={onChangeDir} />
        </div>

        <div className="pl-toolbar">
          <button type="button" onClick={toggleAll} aria-label={allState === 'on' ? 'Deselect all' : 'Select all'} title={allState === 'on' ? 'Deselect all' : 'Select all'}>
            <Checkbox state={allState} />
          </button>
          <span className="count tabular">
            {selected.size} of {available.length} selected
            {totalDuration ? ` · ${formatLongDuration(totalDuration)}` : ''}
          </span>
          <label className="search">
            <Search size={13} />
            <input value={query} placeholder="Filter" aria-label="Filter videos" onChange={(e) => setQuery(e.target.value)} />
            {query && (
              <button type="button" aria-label="Clear filter" onClick={() => setQuery('')}>
                <X size={12} />
              </button>
            )}
          </label>
        </div>
        <div className="pl-list" role="list">
          {visible.map((e) => {
            const on = selected.has(e.index);
            return (
              <button
                type="button"
                role="listitem"
                key={e.index}
                className={`pl-row ${on ? '' : 'off'} ${e.available ? '' : 'unavailable'}`}
                onClick={(ev) => toggle(e, ev.shiftKey)}
                title={e.available ? e.title : 'This video is unavailable'}
              >
                <Checkbox state={on ? 'on' : 'off'} />
                <span className="idx tabular">{e.index}</span>
                <span className="pl-thumb">
                  {e.available && <Thumb src={e.thumbnail} />}
                  {e.duration ? <span className="dur tabular">{formatDuration(e.duration)}</span> : null}
                </span>
                <span className="pl-title">{e.title}</span>
              </button>
            );
          })}
          {!visible.length && <div className="field-hint" style={{ padding: 16, textAlign: 'center' }}>No videos match “{query}”.</div>}
        </div>
      </div>
      <div className="sticky-foot">
        <button type="button" className="btn btn-primary btn-lg btn-block" disabled={!chosen.length} onClick={() => onDownload(chosen)}>
          <ArrowDownToLine size={17} />
          {chosen.length ? `Download ${chosen.length} ${chosen.length === 1 ? 'video' : 'videos'}` : 'Select videos to download'}
        </button>
      </div>
    </>
  );
}
