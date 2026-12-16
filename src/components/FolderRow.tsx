import { FolderOpen } from 'lucide-react';

export function FolderRow({ dir, suffix, onChange }: { dir: string; suffix?: string; onChange: () => void }) {
  const full = suffix ? `${dir}\\${suffix}` : dir;
  return (
    <div className="field">
      <div className="field-label">Save to</div>
      <div className="folder-row" title={full}>
        <FolderOpen size={16} />
        <span className="path">
          <bdi>{full}</bdi>
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onChange}>
          Change
        </button>
      </div>
    </div>
  );
}
