import { useEffect, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';

interface Props {
  displayName: string;
  disabled?: boolean;
  showEditLabel?: boolean;
  onSave: (newName: string) => void;
}

export function UsernameInlineEditor({
  displayName,
  disabled = false,
  showEditLabel = false,
  onSave,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(displayName);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    if (!editing) {
      setDraft(displayName);
    }
  }, [displayName, editing]);

  const handleOpen = () => {
    if (disabled) return;
    setDraft(displayName);
    setEditing(true);
  };

  const handleCancel = () => {
    setDraft(displayName);
    setEditing(false);
  };

  const handleCommit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = draft.trim().slice(0, 24);
    if (!cleaned) return;
    if (cleaned !== displayName) {
      onSave(cleaned);
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 2000);
    }
    setEditing(false);
  };

  if (editing) {
    const canSave = draft.trim().length >= 1;
    return (
      <form
        onSubmit={handleCommit}
        className="flex items-center gap-1.5 min-w-0 flex-1"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, 24))}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              handleCancel();
            }
          }}
          maxLength={24}
          autoFocus
          aria-label="Custom username"
          placeholder="Custom username"
          className="min-w-0 flex-1 max-w-[180px] px-2 py-1 rounded-md bg-white border border-[#1d4ed8] text-xs sm:text-sm font-semibold text-[#1f1a16] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/35"
        />
        <button
          type="submit"
          disabled={!canSave}
          aria-label="Save username"
          className="p-1.5 rounded-md bg-[#15803d] hover:bg-[#166534] disabled:opacity-40 text-white cursor-pointer shrink-0"
        >
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleCancel}
          aria-label="Cancel editing username"
          className="p-1.5 rounded-md bg-[#e7decb] hover:bg-[#dbd0ba] text-[#4a3e33] cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </form>
    );
  }

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <span className="font-semibold text-sm text-[#1f1a16] truncate">
        {displayName}
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={handleOpen}
        aria-label="Edit custom username"
        title="Change custom username"
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold text-[#1d4ed8] hover:bg-[#dbeafe]/80 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
      >
        <Pencil className="w-3 h-3" aria-hidden="true" />
        {showEditLabel && <span>Edit Name</span>}
      </button>
      {justSaved && (
        <span className="text-[11px] font-bold text-[#15803d] shrink-0">
          Saved
        </span>
      )}
    </div>
  );
}
