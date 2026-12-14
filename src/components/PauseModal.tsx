import { Play, RotateCcw, Settings, LogOut } from 'lucide-react';
import type { GameMode } from '../game/types';

interface Props {
  mode: GameMode;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onQuit: () => void;
}

export function PauseModal({ mode, onResume, onRestart, onOpenSettings, onQuit }: Props) {
  return (
    <div
      className="fixed inset-0 z-40 bg-[#140d07]/78 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div className="notebook-paper w-full max-w-sm rounded-xl border border-[#d6cab2] shadow-2xl p-6 pl-12 text-[#1f1a16]">
        <h2 id="pause-title" className="font-hand text-4xl font-bold text-[#1e3a8a] mb-1">
          Match Paused
        </h2>
        <p className="text-xs text-[#6b5c4d] mb-5">
          {mode === 'online'
            ? 'Your online desk remains active while paused.'
            : 'Simulation is frozen until you resume.'}
        </p>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 px-4 rounded-xl bg-[#15803d] hover:bg-[#166534] text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            <span>Resume Match</span>
          </button>

          {mode !== 'online' && (
            <button
              type="button"
              onClick={onRestart}
              className="w-full py-2.5 px-4 rounded-xl bg-[#ede5d4] hover:bg-[#e1d6c0] border border-[#d1c4aa] text-[#1f1a16] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Restart Match</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full py-2.5 px-4 rounded-xl bg-[#ede5d4] hover:bg-[#e1d6c0] border border-[#d1c4aa] text-[#1f1a16] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={onQuit}
            className="w-full py-2.5 px-4 rounded-xl bg-[#fee2e2] hover:bg-[#fecaca] text-[#991b1b] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>{mode === 'online' ? 'Leave Online Match' : 'Return to Main Menu'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
