import { ArrowDownToLine, ChevronRight, ListVideo, Radio } from 'lucide-react';
import type { DownloadOptions, VideoInfo } from '../types';
import { estimateAudioSize, formatBytes, formatCount, formatDate, formatDuration, pickQuality } from '../lib/format';
import { OptionsPicker } from './OptionsPicker';
import { FolderRow } from './FolderRow';
import { Thumb } from './ui';

interface Props {
  info: VideoInfo;
  options: DownloadOptions;
  downloadDir: string;
  onOptions: (options: DownloadOptions) => void;
  onChangeDir: () => void;
  onDownload: () => void;
  onOpenPlaylist: (url: string) => void;
}

export function VideoPanel({ info, options, downloadDir, onOptions, onChangeDir, onDownload, onOpenPlaylist }: Props) {
  const selected = pickQuality(info.qualities, options.quality);
  const audioSize = estimateAudioSize(options, info.duration, info.audio);
  const size = options.mode === 'audio' ? audioSize : selected?.size[options.container];
  const label =
    options.mode === 'audio'
      ? `${options.audioFormat.toUpperCase()}${options.audioFormat === 'mp3' ? ` · ${options.audioBitrate} kbps` : ''}`
      : `${selected ? `${selected.height}p` : 'Best'} · ${options.container.toUpperCase()}`;
  const fallback = `https://i.ytimg.com/vi/${info.id}/hqdefault.jpg`;

  return (
    <>
    <div className="card preview">
      <div className="thumb">
        <Thumb src={info.thumbnail} fallbackSrc={fallback} key={info.id} />
        {info.duration ? <span className="badge tabular">{formatDuration(info.duration)}</span> : null}
      </div>
      <div className="preview-body">
        <div>
          <div className="preview-title" title={info.title}>
            {info.title}
          </div>
          <div className="meta">
            {info.channel && <span>{info.channel}</span>}
            {info.viewCount ? (
              <>
                <span className="dot" />
                <span>{formatCount(info.viewCount)} views</span>
              </>
            ) : null}
            {info.uploadDate ? (
              <>
                <span className="dot" />
                <span>{formatDate(info.uploadDate)}</span>
              </>
            ) : null}
          </div>
        </div>

        {info.playlist && (
          <div className="notice">
            <ListVideo size={16} />
            <span className="grow">This video is part of a playlist.</span>
            <button type="button" className="link" onClick={() => onOpenPlaylist(info.playlist!.url)}>
              Open playlist <ChevronRight size={14} />
            </button>
          </div>
        )}

        {info.isLive ? (
          <div className="notice">
            <Radio size={16} />
            <span className="grow">Live streams and upcoming premieres can’t be downloaded until they’ve finished.</span>
          </div>
        ) : (
          <>
            <OptionsPicker options={options} onChange={onOptions} qualities={info.qualities} audioSize={audioSize} />
            <FolderRow dir={downloadDir} onChange={onChangeDir} />
          </>
        )}
      </div>
    </div>
    {!info.isLive && (
      <div className="sticky-foot">
        <button type="button" className="btn btn-primary btn-lg btn-block" onClick={onDownload}>
          <ArrowDownToLine size={17} />
          Download {label}
          {size ? <span style={{ opacity: 0.7, fontWeight: 400 }}>· ~{formatBytes(size)}</span> : null}
        </button>
      </div>
    )}
    </>
  );
}
