import { useEffect } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import type { Settings, UpdateMode, UpdateState } from '../types';
import { IconButton, ProgressBar, Segmented } from './ui';

const MODE_HINTS: Record<UpdateMode, string> = {
  auto: 'New versions download in the background and install when you close Pluck.',
  ask: 'Pluck tells you about a new version and waits for you.',
  manual: 'Pluck only looks for a new version when you press Check.',
};

function isBusy(update: UpdateState) {
  return update.status === 'checking' || update.status === 'downloading' || update.status === 'installing';
}

function statusText(update: UpdateState) {
  if (update.message) return update.message;
  switch (update.status) {
    case 'checking':
      return 'Checking for updates…';
    case 'downloading':
      return `Downloading ${update.latest} · ${Math.round(update.progress * 100)}%`;
    case 'installing':
      return 'Installing. Pluck will reopen by itself.';
    case 'ready':
      return `Version ${update.latest} is ready to install`;
    default:
      if (update.latest) return `Version ${update.latest} is available`;
      return update.checkedAt ? `Up to date · Checked ${new Date(update.checkedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Not checked yet';
  }
}

export function UpdateSettings({
  update,
  settings,
  onChange,
  onInstall,
  onWhatsNew,
}: {
  update: UpdateState;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onInstall: () => void;
  onWhatsNew: () => void;
}) {
  const busy = isBusy(update);
  return (
    <div className="update-settings">
      <div className="group">
        <div className="row">
          <div className="text">
            <div className="title">Pluck {update.version}</div>
            <div className="engine-line">{statusText(update)}</div>
          </div>
          {update.latest && update.status !== 'failed' ? (
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={onInstall}>
              {busy && <Loader2 size={14} className="spin" />}
              {!update.canInstall ? 'Open website' : update.status === 'ready' ? 'Restart now' : 'Update'}
            </button>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => window.api.checkUpdate()}>
              {busy && <Loader2 size={14} className="spin" />}
              Check
            </button>
          )}
        </div>
        {update.releases.length > 0 && (
          <div className="row">
            <div className="text">
              <div className="title">What’s new</div>
              <div className="desc">{update.releases[0].notes[0]}</div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onWhatsNew}>
              Show
            </button>
          </div>
        )}
      </div>
      {update.status === 'failed' && update.latest && (
        <button type="button" className="text-link" onClick={() => window.api.openReleases()}>
          Download it from the website
        </button>
      )}
      <Segmented<UpdateMode>
        label="New versions"
        value={settings.appUpdates}
        onChange={(appUpdates) => onChange({ appUpdates })}
        options={[
          { value: 'auto', label: 'Automatic' },
          { value: 'ask', label: 'Ask me first' },
          { value: 'manual', label: 'Manual' },
        ]}
      />
      <div className="field-hint">{MODE_HINTS[settings.appUpdates]}</div>
    </div>
  );
}

export function UpdateBanner({ update, onInstall, onWhatsNew, onDismiss }: { update: UpdateState; onInstall: () => void; onWhatsNew: () => void; onDismiss: () => void }) {
  const busy = isBusy(update);
  return (
    <div className="update-banner" role="status">
      <Sparkles size={16} />
      <div className="grow">
        <span>{busy || update.message ? statusText(update) : `Pluck ${update.latest} is ${update.status === 'ready' ? 'ready' : 'available'}`}</span>
        {update.status === 'downloading' && <ProgressBar value={update.progress} />}
      </div>
      {!busy && (
        <>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onWhatsNew}>
            What’s new
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onInstall}>
            {!update.canInstall ? 'Open website' : update.status === 'ready' ? 'Restart now' : 'Update'}
          </button>
          <IconButton label="Later" size="sm" onClick={onDismiss}>
            <X size={15} />
          </IconButton>
        </>
      )}
    </div>
  );
}

export function WhatsNew({ update, onInstall, onClose }: { update: UpdateState; onInstall: () => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="card confirm whats-new" role="dialog" aria-label="What’s new">
        <h3>What’s new in Pluck</h3>
        <div className="releases">
          {update.releases.map((release) => (
            <section key={release.version}>
              <h4>
                {release.version}
                {release.date && <span>{release.date}</span>}
              </h4>
              <ul>
                {release.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="confirm-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} autoFocus>
            {update.latest ? 'Later' : 'Close'}
          </button>
          {update.latest && (
            <button type="button" className="btn btn-primary" disabled={isBusy(update)} onClick={onInstall}>
              {!update.canInstall ? 'Open website' : update.status === 'ready' ? 'Restart now' : 'Update'}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
