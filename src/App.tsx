import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPaste, Layers, ListVideo, Music2, RotateCcw, Settings as SettingsIcon, ShieldAlert, WifiOff, X } from 'lucide-react';
import type { DownloadOptions, EngineState, Job, PlaylistEntry, PlaylistInfo, ProbeError, ProbeResult, Settings, UpdateState, VideoInfo } from './types';
import { isYouTubeLike, pickQuality } from './lib/format';
import { LinkInput } from './components/LinkInput';
import { VideoPanel } from './components/VideoPanel';
import { PlaylistPanel } from './components/PlaylistPanel';
import { DownloadsPanel } from './components/DownloadsPanel';
import { SettingsSheet } from './components/SettingsSheet';
import { BrowserAccess } from './components/BrowserAccess';
import { UpdateBanner, WhatsNew } from './components/Updates';
import { BrandMark, IconButton } from './components/ui';

const api = window.api;

type ProbeState = { status: 'idle' } | { status: 'loading'; url: string } | { status: 'error'; url: string; error: ProbeError } | { status: 'ready'; url: string; result: ProbeResult };

interface Toast {
  id: number;
  text: string;
  tone?: 'ok' | 'bad';
  action?: { label: string; run: () => void };
}

interface Confirm {
  title: string;
  body: string;
  confirm: string;
  run: () => void;
}

function useTheme(theme: Settings['theme'] | undefined) {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme !== 'light' && media.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [engine, setEngine] = useState<EngineState>({ version: null, status: 'idle', message: null });
  const [update, setUpdate] = useState<UpdateState | null>(null);
  const [dismissedUpdate, setDismissedUpdate] = useState<string | null>(null);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [vpn, setVpn] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState('');
  const [link, setLink] = useState('');
  const [probe, setProbe] = useState<ProbeState>({ status: 'idle' });
  const [options, setOptions] = useState<DownloadOptions | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [clipSuggestion, setClipSuggestion] = useState<string | null>(null);
  const probeSeq = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const seenClips = useRef(new Set<string>());
  const resumeAnnounced = useRef(false);
  const updateAnnounced = useRef(false);

  useTheme(settings?.theme);

  const toast = useCallback((text: string, tone?: Toast['tone'], action?: Toast['action']) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 6000 : 3500);
  }, []);

  useEffect(() => {
    api.getSettings().then((s) => {
      setSettings(s);
      setOptions(s.lastOptions);
    });
    api.listJobs().then(({ jobs, resumed }) => {
      setJobs([...jobs].sort((a, b) => b.createdAt - a.createdAt));
      if (resumed && !resumeAnnounced.current) {
        resumeAnnounced.current = true;
        toast(`Resuming ${resumed} interrupted ${resumed === 1 ? 'download' : 'downloads'}`, 'ok');
      }
    });
    api.engineInfo().then(setEngine);
    api.updateInfo().then((state) => {
      setUpdate(state);
      if (!state.updatedFrom || updateAnnounced.current) return;
      updateAnnounced.current = true;
      toast(`Pluck was updated to ${state.version}`, 'ok', state.releases.length > 0 ? { label: 'What’s new', run: () => setWhatsNewOpen(true) } : undefined);
    });
    api.detectVpn().then(setVpn);
    api.appInfo().then((i) => setAppVersion(i.version));
    const offJob = api.onJob((job) =>
      setJobs((list) => {
        const i = list.findIndex((j) => j.id === job.id);
        if (i === -1) return [job, ...list].sort((a, b) => b.createdAt - a.createdAt);
        const next = list.slice();
        next[i] = job;
        return next;
      }),
    );
    const offRemoved = api.onJobRemoved((id) => setJobs((list) => list.filter((j) => j.id !== id)));
    const offEngine = api.onEngine(setEngine);
    const offUpdate = api.onUpdate(setUpdate);
    const online = () => {
      setOffline(false);
      api.setOnline(true);
    };
    const gone = () => {
      setOffline(true);
      api.setOnline(false);
    };
    window.addEventListener('online', online);
    window.addEventListener('offline', gone);
    api.setOnline(navigator.onLine);
    return () => {
      offJob();
      offRemoved();
      offEngine();
      offUpdate();
      window.removeEventListener('online', online);
      window.removeEventListener('offline', gone);
    };
  }, [toast]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    setSettings((s) => (s ? { ...s, ...patch } : s));
    setSettings(await api.setSettings(patch));
  }, []);

  const changeOptions = useCallback(
    (next: DownloadOptions) => {
      setOptions(next);
      api.setSettings({ lastOptions: next });
    },
    [],
  );

  const closeWhatsNew = useCallback(() => setWhatsNewOpen(false), []);

  const installUpdate = useCallback(() => {
    if (update?.canInstall) api.installUpdate();
    else api.openReleases();
  }, [update?.canInstall]);

  const fetchLink = useCallback(async (raw: string) => {
    const url = raw.trim();
    if (!url) return;
    const seq = ++probeSeq.current;
    seenClips.current.add(url);
    setClipSuggestion(null);
    setProbe({ status: 'loading', url });
    const res = await api.probe(url);
    if (seq !== probeSeq.current) return;
    if (res.ok) setProbe({ status: 'ready', url, result: res.result });
    else if (res.error.code === 'cancelled') setProbe({ status: 'idle' });
    else {
      setProbe({ status: 'error', url, error: res.error });
      api.detectVpn().then(setVpn);
    }
  }, []);

  const cancelProbe = useCallback(() => {
    probeSeq.current++;
    api.cancelProbe();
    setProbe({ status: 'idle' });
  }, []);

  const pasteAndFetch = useCallback(async () => {
    const text = (await api.readClipboard()).trim();
    if (!text) {
      toast('Your clipboard is empty');
      return;
    }
    setLink(text);
    fetchLink(text);
  }, [fetchLink, toast]);

  useEffect(() => {
    const check = async () => {
      const text = (await api.readClipboard()).trim();
      if (!isYouTubeLike(text) || seenClips.current.has(text)) return;
      seenClips.current.add(text);
      setClipSuggestion(text);
    };
    check();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA';
      if (e.ctrlKey && e.key.toLowerCase() === 'v' && !typing && !settingsOpen) {
        e.preventDefault();
        pasteAndFetch();
      } else if (e.ctrlKey && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pasteAndFetch, settingsOpen]);

  const chooseFolder = useCallback(async () => {
    const dir = await api.chooseFolder(settings?.downloadDir);
    if (dir) updateSettings({ downloadDir: dir });
  }, [settings?.downloadDir, updateSettings]);

  const afterAdd = useCallback(
    (duplicate: boolean, text: string) => {
      if (duplicate) toast('That’s already in your downloads');
      else toast(text, 'ok');
      setProbe({ status: 'idle' });
      setLink('');
      requestAnimationFrame(() => inputRef.current?.focus());
    },
    [toast],
  );

  const downloadVideo = useCallback(
    async (info: VideoInfo) => {
      if (!options) return;
      const top = info.qualities[0]?.height;
      const picked = pickQuality(info.qualities, options.quality)?.height;
      const finalOptions: DownloadOptions = { ...options, quality: options.quality === 'best' || picked === top || !picked ? 'best' : picked };
      const res = await api.addJob({
        kind: 'video',
        url: info.url,
        title: info.title,
        channel: info.channel,
        thumbnail: info.thumbnail,
        options: finalOptions,
        total: 1,
        items: [{ id: info.id, url: info.url, title: info.title, thumbnail: info.thumbnail, duration: info.duration, index: 1 }],
      });
      afterAdd(res.duplicate, 'Added to downloads');
    },
    [options, afterAdd],
  );

  const downloadPlaylist = useCallback(
    async (info: PlaylistInfo, entries: PlaylistEntry[]) => {
      if (!options) return;
      const res = await api.addJob({
        kind: 'playlist',
        url: info.url,
        title: info.title,
        channel: info.channel,
        thumbnail: info.thumbnail,
        options,
        total: info.entries.length,
        items: entries.map((e) => ({ id: e.id, url: e.url, title: e.title, thumbnail: e.thumbnail, duration: e.duration, index: e.index })),
      });
      afterAdd(res.duplicate, `Added ${entries.length} ${entries.length === 1 ? 'video' : 'videos'} to downloads`);
    },
    [options, afterAdd],
  );

  const handlers = useMemo(
    () => ({
      onPause: (id: string) => api.pauseJob(id),
      onResume: (id: string) => api.resumeJob(id),
      onRetry: (id: string, key?: string) => api.retryJob(id, key),
      onOpen: async (path: string) => {
        if (!(await api.openPath(path))) toast('That file was moved or deleted', 'bad');
      },
      onReveal: async (path: string, dir: string) => {
        if (path && (await api.revealPath(path))) return;
        if (!(await api.openFolder(dir))) toast('That folder no longer exists', 'bad');
      },
      onRemove: (job: Job) => {
        const finished = job.items.every((i) => i.status === 'done' || i.status === 'error');
        if (finished) {
          api.removeJob(job.id);
          return;
        }
        setConfirm({
          title: 'Cancel this download?',
          body: job.kind === 'playlist' ? 'Videos that already finished are kept. Partially downloaded files are deleted.' : 'The partially downloaded file will be deleted.',
          confirm: 'Cancel download',
          run: () => api.cancelJob(job.id),
        });
      },
    }),
    [toast],
  );

  if (!settings || !options) return <div className="app" />;

  const result = probe.status === 'ready' ? probe.result : null;

  return (
    <div className="app">
      <header className="titlebar">
        <div className="brand">
          <BrandMark />
          Pluck
        </div>
        <div className="spacer" />
        {offline && (
          <span className="offline-pill">
            <WifiOff size={13} /> Offline
          </span>
        )}
        <div className="tb-actions">
          <IconButton label="Settings (Ctrl+,)" onClick={() => setSettingsOpen(true)}>
            <SettingsIcon size={17} />
          </IconButton>
        </div>
      </header>

      {update?.latest && settings.appUpdates !== 'manual' && dismissedUpdate !== update.latest && (
        <UpdateBanner update={update} onInstall={installUpdate} onWhatsNew={() => setWhatsNewOpen(true)} onDismiss={() => setDismissedUpdate(update.latest)} />
      )}

      <main className="layout">
        <section className="pane pane-left">
          <div className="pane-left-inner">
            <LinkInput
              ref={inputRef}
              value={link}
              loading={probe.status === 'loading'}
              onChange={(v) => {
                setLink(v);
                if (!v && probe.status !== 'loading') setProbe({ status: 'idle' });
              }}
              onSubmit={fetchLink}
              onCancel={cancelProbe}
              onPaste={pasteAndFetch}
            />

            {clipSuggestion && probe.status !== 'loading' && clipSuggestion !== link.trim() && (
              <div className="clip-suggest">
                <ClipboardPaste size={15} />
                <span className="url">{clipSuggestion}</span>
                <button
                  type="button"
                  onClick={() => {
                    setLink(clipSuggestion);
                    fetchLink(clipSuggestion);
                  }}
                >
                  Use link
                </button>
                <button type="button" aria-label="Dismiss" onClick={() => setClipSuggestion(null)}>
                  <X size={14} />
                </button>
              </div>
            )}

            {probe.status === 'idle' && <IdleState />}
            {probe.status === 'loading' && <LoadingCard />}
            {probe.status === 'error' && (
              <ErrorCard
                error={probe.error}
                url={probe.url}
                settings={settings}
                vpn={vpn}
                offline={offline}
                onRetry={() => fetchLink(probe.url)}
                onSettings={setSettings}
              />
            )}
            {result?.kind === 'video' && (
              <VideoPanel
                info={result}
                options={options}
                downloadDir={settings.downloadDir}
                onOptions={changeOptions}
                onChangeDir={chooseFolder}
                onDownload={() => downloadVideo(result)}
                onOpenPlaylist={(url) => {
                  setLink(url);
                  fetchLink(url);
                }}
              />
            )}
            {result?.kind === 'playlist' && (
              <PlaylistPanel
                key={result.id}
                info={result}
                options={options}
                downloadDir={settings.downloadDir}
                onOptions={changeOptions}
                onChangeDir={chooseFolder}
                onDownload={(entries) => downloadPlaylist(result, entries)}
              />
            )}
          </div>
        </section>

        <section className="pane pane-right">
          <DownloadsPanel
            jobs={jobs}
            offline={offline}
            speed={settings.speedProfile}
            onSpeed={(speedProfile) => updateSettings({ speedProfile })}
            {...handlers}
            onOpenFolder={() => api.openFolder()}
            onPauseAll={() => api.pauseAll()}
            onResumeAll={() => api.resumeAll()}
            onClearFinished={() => api.clearFinished()}
            onFixAuth={() => setSettingsOpen(true)}
          />
        </section>
      </main>

      {settingsOpen && (
        <SettingsSheet
          settings={settings}
          engine={engine}
          update={update}
          vpn={vpn}
          appVersion={appVersion}
          onClose={() => setSettingsOpen(false)}
          onChange={updateSettings}
          onChooseFolder={chooseFolder}
          onSettings={setSettings}
          onUpdateEngine={() => api.updateEngine()}
          onInstallUpdate={installUpdate}
          onWhatsNew={() => setWhatsNewOpen(true)}
        />
      )}

      {whatsNewOpen && update && <WhatsNew update={update} onInstall={installUpdate} onClose={closeWhatsNew} />}

      {confirm && (
        <>
          <div className="sheet-backdrop" onClick={() => setConfirm(null)} />
          <div className="card confirm" role="alertdialog" aria-label={confirm.title}>
            <h3>{confirm.title}</h3>
            <p>{confirm.body}</p>
            <div className="confirm-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setConfirm(null)} autoFocus>
                Keep downloading
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  confirm.run();
                  setConfirm(null);
                }}
              >
                {confirm.confirm}
              </button>
            </div>
          </div>
        </>
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            {t.tone === 'ok' && <CheckCircle2 size={16} className="ico-ok" />}
            {t.tone === 'bad' && <AlertTriangle size={16} className="ico-bad" />}
            <span>{t.text}</span>
            {t.action && (
              <button type="button" onClick={t.action.run}>
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function IdleState() {
  return (
    <div className="empty">
      <div className="art">
        <BrandMark size={22} />
      </div>
      <h3>What would you like to save?</h3>
      <p>
        Paste a link above, or press <kbd>Ctrl</kbd> <kbd>V</kbd> anywhere.
      </p>
      <div className="tips">
        <div className="tip">
          <Layers size={16} />
          <span>Any quality up to 8K, with an estimated size for each</span>
        </div>
        <div className="tip">
          <ListVideo size={16} />
          <span>Playlists and channels: choose exactly which videos to download</span>
        </div>
        <div className="tip">
          <Music2 size={16} />
          <span>Audio only as MP3, M4A, Opus, FLAC or WAV</span>
        </div>
        <div className="tip">
          <RotateCcw size={16} />
          <span>Interrupted downloads resume where they stopped</span>
        </div>
      </div>
    </div>
  );
}

function LoadingCard() {
  return (
    <div className="card preview loading-card">
      <div className="thumb skeleton" />
      <div className="lines">
        <div className="skeleton" style={{ height: 14, width: '88%' }} />
        <div className="skeleton" style={{ height: 14, width: '60%' }} />
        <div className="skeleton" style={{ height: 10, width: '35%', marginTop: 4 }} />
      </div>
      <div className="status">
        <span>Getting video details…</span>
        <span>Large playlists can take a moment</span>
      </div>
    </div>
  );
}

function ErrorCard({
  error,
  url,
  settings,
  vpn,
  offline,
  onRetry,
  onSettings,
}: {
  error: ProbeError;
  url: string;
  settings: Settings;
  vpn: string | null;
  offline: boolean;
  onRetry: () => void;
  onSettings: (settings: Settings) => void;
}) {
  const access = error.code === 'auth' || error.code === 'cookies';
  const title = offline
    ? 'You’re offline'
    : error.code === 'auth'
      ? 'YouTube needs a signed-in browser'
      : error.code === 'cookies'
        ? 'Couldn’t use that browser login'
        : error.code === 'invalid'
          ? 'That link didn’t work'
          : error.code === 'unavailable'
            ? 'Not available'
            : 'Couldn’t load this link';
  return (
    <div className="card error-card">
      <div className="head">
        <div className={`ico ${access ? 'warn' : ''}`}>{access ? <ShieldAlert size={18} /> : offline ? <WifiOff size={18} /> : <AlertTriangle size={18} />}</div>
        <div>
          <h4>{title}</h4>
          <p>{offline ? 'Connect to the internet and try again.' : error.message}</p>
        </div>
      </div>
      {access && !offline && vpn && (
        <div className="notice warn-notice">
          <WifiOff size={16} />
          <span className="grow">
            You’re connected through <b>{vpn}</b>. YouTube often blocks VPN addresses — turning it off usually fixes this without any login.
          </span>
        </div>
      )}
      {access && !offline && (
        <div className="field">
          <div className="field-label">Or use a browser where you’re signed in to YouTube</div>
          <BrowserAccess settings={settings} testUrl={url} onSettings={onSettings} onConnected={onRetry} />
        </div>
      )}
      {error.code !== 'invalid' && (
        <div className="actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
            <RotateCcw size={14} /> Try again
          </button>
        </div>
      )}
    </div>
  );
}
