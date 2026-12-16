import { useState, type ReactNode } from 'react';
import { Check, ImageOff, Minus } from 'lucide-react';

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size,
  label,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
  size?: 'lg';
  label?: string;
}) {
  return (
    <div className={`segmented ${size ?? ''}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          title={o.title}
          className={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />;
}

export function Checkbox({ state }: { state: 'on' | 'off' | 'mixed' }) {
  return (
    <span className={`checkbox ${state}`} aria-hidden>
      {state === 'on' && <Check size={12} strokeWidth={3.2} />}
      {state === 'mixed' && <Minus size={12} strokeWidth={3.2} />}
    </span>
  );
}

export function Thumb({ src, alt = '', fallbackSrc }: { src: string | null; alt?: string; fallbackSrc?: string | null }) {
  const [current, setCurrent] = useState(src);
  const [failed, setFailed] = useState(false);
  if (!current || failed) {
    return (
      <div className="thumb-fallback">
        <ImageOff size={18} />
      </div>
    );
  }
  return (
    <img
      src={current}
      alt={alt}
      loading="lazy"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => {
        if (fallbackSrc && current !== fallbackSrc) setCurrent(fallbackSrc);
        else setFailed(true);
      }}
    />
  );
}

export function ProgressBar({ value, tone, indeterminate }: { value: number; tone?: 'paused' | 'done' | 'error'; indeterminate?: boolean }) {
  return (
    <div
      className={`progress ${tone ?? ''} ${indeterminate ? 'indeterminate' : ''}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <div className="bar" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export function IconButton({
  label,
  onClick,
  children,
  danger,
  size,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
  size?: 'sm';
  disabled?: boolean;
}) {
  return (
    <button type="button" className={`icon-btn ${danger ? 'danger' : ''} ${size ?? ''}`} title={label} aria-label={label} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function BrandMark({ size = 13 }: { size?: number }) {
  return (
    <span className="brand-mark">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 4v11" />
        <path d="m7 10 5 5 5-5" />
        <path d="M5 20h14" />
      </svg>
    </span>
  );
}
