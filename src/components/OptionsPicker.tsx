import { Film, Music2 } from 'lucide-react';
import type { AudioBitrate, AudioFormat, Container, DownloadOptions, Mode, QualityInfo } from '../types';
import { AUDIO_BITRATES, AUDIO_FORMATS, PLAYLIST_QUALITIES, formatBytes, pickQuality, qualityLabel } from '../lib/format';
import { Segmented } from './ui';

interface Props {
  options: DownloadOptions;
  onChange: (options: DownloadOptions) => void;
  qualities?: QualityInfo[];
  audioSize?: number | null;
}

export function OptionsPicker({ options, onChange, qualities, audioSize }: Props) {
  const set = (patch: Partial<DownloadOptions>) => onChange({ ...options, ...patch });
  const isPlaylist = !qualities;
  const list = qualities ?? [];
  const selectedHeight = isPlaylist ? options.quality : pickQuality(list, options.quality)?.height;

  return (
    <>
      <Segmented<Mode>
        size="lg"
        label="Download type"
        value={options.mode}
        onChange={(mode) => set({ mode })}
        options={[
          {
            value: 'video',
            label: (
              <>
                <Film size={15} /> Video
              </>
            ),
          },
          {
            value: 'audio',
            label: (
              <>
                <Music2 size={15} /> Audio only
              </>
            ),
          },
        ]}
      />

      {options.mode === 'video' ? (
        <>
          <div className="field">
            <div className="field-label">
              Quality
              {isPlaylist && <span className="aside">Uses the closest available for each video</span>}
            </div>
            <div className="quality-list" role="radiogroup" aria-label="Quality">
              {isPlaylist ? (
                <>
                  <QualityButton on={selectedHeight === 'best'} main="Best" tag="MAX" sub="Highest available" onClick={() => set({ quality: 'best' })} />
                  {PLAYLIST_QUALITIES.map((h) => (
                    <QualityButton key={h} on={selectedHeight === h} main={`${h}p`} tag={qualityLabel(h)} sub={PLAYLIST_HINTS[h] ?? ''} onClick={() => set({ quality: h })} />
                  ))}
                </>
              ) : (
                list.map((q, i) => (
                  <QualityButton
                    key={q.height}
                    on={selectedHeight === q.height}
                    main={`${q.height}p`}
                    tag={qualityLabel(q.height)}
                    fps={q.fps && q.fps > 30 ? q.fps : null}
                    hdr={q.hdr}
                    sub={sizeText(q.size[options.container])}
                    onClick={() => set({ quality: i === 0 ? 'best' : q.height })}
                  />
                ))
              )}
            </div>
            {!isPlaylist && list.length <= 1 && <div className="field-hint">Only one quality is available for this video.</div>}
          </div>
          <div className="field">
            <div className="field-label">Format</div>
            <Segmented<Container>
              label="Container"
              value={options.container}
              onChange={(container) => set({ container })}
              options={[
                { value: 'mp4', label: 'MP4', title: 'Plays everywhere' },
                { value: 'mkv', label: 'MKV', title: 'Keeps the original streams' },
              ]}
            />
            <div className="field-hint">{options.container === 'mp4' ? 'MP4 plays on every device and editor.' : 'MKV keeps the original high-efficiency streams.'}</div>
          </div>
        </>
      ) : (
        <>
          <div className="field">
            <div className="field-label">
              Format
              {audioSize ? <span className="aside">~{formatBytes(audioSize)}</span> : null}
            </div>
            <Segmented<AudioFormat>
              label="Audio format"
              value={options.audioFormat}
              onChange={(audioFormat) => set({ audioFormat })}
              options={AUDIO_FORMATS.map((f) => ({ value: f.id, label: f.label, title: f.hint }))}
            />
            <div className="field-hint">{AUDIO_FORMATS.find((f) => f.id === options.audioFormat)?.hint}</div>
          </div>
          {options.audioFormat === 'mp3' && (
            <div className="field">
              <div className="field-label">Bitrate</div>
              <Segmented<AudioBitrate>
                label="Bitrate"
                value={options.audioBitrate}
                onChange={(audioBitrate) => set({ audioBitrate })}
                options={AUDIO_BITRATES.map((b) => ({ value: b, label: `${b} kbps` }))}
              />
            </div>
          )}
        </>
      )}
    </>
  );
}

const PLAYLIST_HINTS: Record<number, string> = {
  2160: 'Huge files',
  1440: 'Very large files',
  1080: 'Recommended',
  720: 'Balanced',
  480: 'Small files',
  360: 'Smallest files',
};

function sizeText(size: number | null) {
  return size ? `~${formatBytes(size)}` : 'Size unknown';
}

function QualityButton({
  on,
  main,
  tag,
  sub,
  fps,
  hdr,
  onClick,
}: {
  on: boolean;
  main: string;
  tag?: string;
  sub: string;
  fps?: number | null;
  hdr?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" role="radio" aria-checked={on} className={`q-option ${on ? 'on' : ''}`} onClick={onClick}>
      <span className="q-main">
        {main}
        {fps ? <span className="q-tag">{fps}fps</span> : null}
        {tag ? <span className="q-tag">{tag}</span> : null}
        {hdr ? <span className="hdr">HDR</span> : null}
      </span>
      <span className="q-sub tabular">{sub}</span>
    </button>
  );
}
