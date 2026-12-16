import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Compass, FileText, Loader2 } from 'lucide-react';
import type { BrowserInfo, CookieSource, Settings } from '../types';

interface Props {
  settings: Settings;
  testUrl?: string;
  onSettings: (settings: Settings) => void;
  onConnected?: () => void;
}

type Status = { id: string; state: 'checking' | 'ok' | 'bad'; message?: string } | null;

function sourceName(source: CookieSource, browsers: BrowserInfo[]) {
  if (source === 'file') return 'your cookies.txt file';
  if (source.startsWith('browser:')) {
    const id = source.slice(8);
    return `your ${browsers.find((b) => b.id === id)?.name ?? id} login`;
  }
  return null;
}

export function BrowserAccess({ settings, testUrl, onSettings, onConnected }: Props) {
  const [browsers, setBrowsers] = useState<BrowserInfo[] | null>(null);
  const [status, setStatus] = useState<Status>(null);

  useEffect(() => {
    window.api.detectBrowsers().then(setBrowsers);
  }, []);

  const check = async (id: string, source: CookieSource, name: string, file?: string) => {
    const label = source === 'file' ? 'your cookies.txt file' : `your ${name} login`;
    setStatus({ id, state: 'checking', message: `Checking ${label} with YouTube…` });
    const res = await window.api.checkAccess(source, file, testUrl);
    onSettings(res.settings);
    if (res.ok) {
      setStatus({ id, state: 'ok', message: `Connected — Pluck will use ${label}.` });
      onConnected?.();
      return;
    }
    const authHint =
      source === 'file' ? 'Export the file again while signed in to YouTube.' : `Open ${name}, sign in to YouTube, then try again.`;
    setStatus({ id, state: 'bad', message: res.code === 'auth' ? `YouTube still isn’t accepting it. ${authHint}` : res.message });
  };

  const pickFile = async () => {
    const file = await window.api.chooseCookieFile();
    if (file) check('file', 'file', 'cookies.txt', file);
  };

  const current = sourceName(settings.cookieSource, browsers ?? []);
  const busy = status?.state === 'checking';
  const ordered = [...(browsers ?? [])].sort((a, b) => Number(a.chromium) - Number(b.chromium));

  return (
    <div className="access">
      <div className="access-grid" role="radiogroup" aria-label="Use a browser login">
        {browsers === null && <div className="field-hint">Looking for browsers…</div>}
        {ordered.map((b) => {
          const source = `browser:${b.id}` as CookieSource;
          const on = settings.cookieSource === source;
          return (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={busy}
              className={`access-option ${on ? 'on' : ''}`}
              onClick={() => check(b.id, source, b.name)}
            >
              {status?.id === b.id && busy ? <Loader2 size={16} className="spin" /> : <Compass size={16} />}
              <span className="access-name">{b.name}</span>
              {!b.chromium && <span className="access-tag good">Recommended</span>}
              {b.chromium && <span className="access-tag">Close it first</span>}
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={settings.cookieSource === 'file'}
          disabled={busy}
          className={`access-option ${settings.cookieSource === 'file' ? 'on' : ''}`}
          onClick={pickFile}
        >
          {status?.id === 'file' && busy ? <Loader2 size={16} className="spin" /> : <FileText size={16} />}
          <span className="access-name">cookies.txt file</span>
        </button>
      </div>

      {status ? (
        <div className={`access-status ${status.state}`} role="status">
          {status.state === 'checking' && <Loader2 size={14} className="spin" />}
          {status.state === 'ok' && <CheckCircle2 size={14} />}
          {status.state === 'bad' && <AlertCircle size={14} />}
          <span>{status.message}</span>
        </div>
      ) : (
        <div className="field-hint">
          {current
            ? `Currently using ${current}.`
            : 'Sign in to YouTube in that browser first. Pluck only reads the browser’s YouTube session — your password never passes through it.'}
        </div>
      )}

      {settings.cookieSource !== 'none' && !busy && (
        <button
          type="button"
          className="btn btn-ghost btn-sm access-off"
          onClick={async () => {
            onSettings(await window.api.setSettings({ cookieSource: 'none' }));
            setStatus(null);
          }}
        >
          Stop using a browser login
        </button>
      )}
    </div>
  );
}
