import { forwardRef, useState } from 'react';
import { ArrowRight, ClipboardPaste, Link2, Loader2, X } from 'lucide-react';

interface Props {
  value: string;
  loading: boolean;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onCancel: () => void;
  onPaste: () => void;
}

export const LinkInput = forwardRef<HTMLInputElement, Props>(function LinkInput({ value, loading, onChange, onSubmit, onCancel, onPaste }, ref) {
  const [drag, setDrag] = useState(false);
  return (
    <form
      className={`link-bar ${drag ? 'drag' : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit(value);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
        if (text) {
          onChange(text.trim());
          onSubmit(text.trim());
        }
      }}
    >
      <Link2 size={17} className="lead" />
      <input
        ref={ref}
        value={value}
        spellCheck={false}
        autoFocus
        placeholder="Paste a YouTube video or playlist link"
        aria-label="YouTube link"
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => {
          const text = e.clipboardData.getData('text').trim();
          if (text && !value.trim()) {
            e.preventDefault();
            onChange(text);
            onSubmit(text);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (loading) onCancel();
            else onChange('');
          }
        }}
      />
      {loading ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} aria-label="Cancel">
          <Loader2 size={15} className="spin" />
          Cancel
        </button>
      ) : value.trim() ? (
        <>
          <button type="button" className="icon-btn sm" aria-label="Clear" title="Clear" onClick={() => onChange('')}>
            <X size={15} />
          </button>
          <button type="submit" className="btn btn-primary btn-sm" aria-label="Fetch">
            Fetch
            <ArrowRight size={15} />
          </button>
        </>
      ) : (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onPaste}>
          <ClipboardPaste size={15} />
          Paste
        </button>
      )}
    </form>
  );
});
