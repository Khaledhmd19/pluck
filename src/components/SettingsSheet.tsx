import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FolderOpen, Loader2, Minus, Plus, RefreshCw, ShieldAlert, X } from 'lucide-react';
import type { EngineState, Settings, Theme, UpdateState } from '../types';
import { BrowserAccess } from './BrowserAccess';
import { UpdateSettings } from './Updates';
import { IconButton, Segmented, Switch } from './ui';

interface Props {
  settings: Settings;
  engine: EngineState;
  update: UpdateState | null;
  vpn: string | null;
  appVersion: string;
  onClose: () => void;
  onChange: (patch: Partial<Settings>) => void;
  onChooseFolder: () => void;
  onSettings: (settings: Settings) => void;
  onUpdateEngine: () => void;
  onInstallUpdate: () => void;
  onWhatsNew: () => void;
}

function engineStatus(engine: EngineState) {
  switch (engine.status) {
    case 'updating':
      return (
        <>
          <Loader2 size={13} className="spin" /> Checking for updates…
        </>
      );
    case 'updated':
      return (
        <>
          <CheckCircle2 size={13} style={{ color: 'var(--success)' }} /> Updated to the latest version
        </>
      );
    case 'current':
      return (
        <>
          <CheckCircle2 size={13} style={{ color: 'var(--success)' }} /> Up to date
        </>
      );
    case 'failed':
      return <>Update failed{engine.message ? `: ${engine.message}` : ''}</>;
    default:
      return null;
  }
}

export function SettingsSheet(props: Props) {
  const { settings, engine, onChange } = props;
  const [closing, setClosing] = useState(false);
  const close = () => setClosing(true);

  const onCloseRef = useRef(props.onClose);
  onCloseRef.current = props.onClose;

  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => onCloseRef.current(), 240);
    return () => clearTimeout(timer);
  }, [closing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || (e.ctrlKey && e.key === ',')) {
        e.preventDefault();
        e.stopPropagation();
        setClosing(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <>
      <div className={`sheet-backdrop ${closing ? 'closing' : ''}`} onClick={close} />
      <aside
        className={`sheet ${closing ? 'closing' : ''}`}
        role="dialog"
        aria-label="Settings"
      >
        <div className="sheet-head">
          <h2>Settings</h2>
          <IconButton label="Close" onClick={close}>
            <X size={18} />
          </IconButton>
        </div>
        <div className="sheet-body">
          <section className="section">
            <h3>Downloads</h3>
            <div className="group">
              <div className="row">
                <FolderOpen size={18} style={{ color: 'var(--text-3)', flex: 'none' }} />
                <div className="text">
                  <div className="title">Download folder</div>
                  <div className="desc" title={settings.downloadDir} style={{ direction: 'rtl', textAlign: 'left', whiteSpace: 'nowrap' }}>
                    <bdi>{settings.downloadDir}</bdi>
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={props.onChooseFolder}>
                  Change
                </button>
              </div>
              <div className="row">
                <div className="text">
                  <div className="title">Simultaneous downloads</div>
                  <div className="desc">Videos downloaded at the same time</div>
                </div>
                <div className="stepper">
                  <button type="button" aria-label="Fewer" disabled={settings.maxConcurrent <= 1} onClick={() => onChange({ maxConcurrent: settings.maxConcurrent - 1 })}>
                    <Minus size={14} />
                  </button>
                  <span className="tabular">{settings.maxConcurrent}</span>
                  <button type="button" aria-label="More" disabled={settings.maxConcurrent >= 6} onClick={() => onChange({ maxConcurrent: settings.maxConcurrent + 1 })}>
                    <Plus size={14} />
                  </button>
                </div>
              </div>
              <div className="row">
                <div className="text">
                  <div className="title">Notify when finished</div>
                  <div className="desc">Shows a notification while Pluck is in the background</div>
                </div>
                <Switch label="Notify when finished" on={settings.notify} onChange={(notify) => onChange({ notify })} />
              </div>
            </div>
          </section>

          <section className="section">
            <h3>Appearance</h3>
            <Segmented<Theme>
              label="Theme"
              value={settings.theme}
              onChange={(theme) => onChange({ theme })}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </section>

          <section className="section">
            <h3>YouTube access</h3>
            <div className="field-hint access-intro">
              Only needed when YouTube asks you to confirm you’re not a bot, or for age-restricted and members-only videos. Pick a browser where you’re
              signed in to YouTube.
            </div>
            {props.vpn && (
              <div className="notice warn-notice">
                <ShieldAlert size={16} />
                <span className="grow">
                  You’re connected through <b>{props.vpn}</b>. YouTube often blocks VPN addresses. Turn it off, or exclude Pluck in its split tunneling settings.
                </span>
              </div>
            )}
            <BrowserAccess settings={settings} onSettings={props.onSettings} />
          </section>

          {props.update && (
            <section className="section">
              <h3>Pluck updates</h3>
              <UpdateSettings update={props.update} settings={settings} onChange={onChange} onInstall={props.onInstallUpdate} onWhatsNew={props.onWhatsNew} />
            </section>
          )}

          <section className="section">
            <h3>Download engine</h3>
            <div className="group">
              <div className="row">
                <div className="text">
                  <div className="title">yt-dlp {engine.version ?? '…'}</div>
                  <div className="engine-line">{engineStatus(engine) ?? 'YouTube changes often — keep this up to date'}</div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" disabled={engine.status === 'updating'} onClick={props.onUpdateEngine}>
                  <RefreshCw size={14} className={engine.status === 'updating' ? 'spin' : ''} />
                  Update
                </button>
              </div>
              <div className="row">
                <div className="text">
                  <div className="title">Update automatically</div>
                  <div className="desc">Checks for a new version each time Pluck starts</div>
                </div>
                <Switch label="Update automatically" on={settings.autoUpdateEngine} onChange={(autoUpdateEngine) => onChange({ autoUpdateEngine })} />
              </div>
            </div>
          </section>

          <div className="field-hint" style={{ textAlign: 'center' }}>
            Pluck {props.appVersion} · Download only content you have the right to save.
          </div>
        </div>
      </aside>
    </>
  );
}
