import { Layers, Sparkles } from 'lucide-react';
import { DESK_STAGES, getDeskStageById } from '../game/stages';
import type { DeskStageId, FriendlyMatchConfig } from '../game/types';

interface Props {
  config: FriendlyMatchConfig;
  disabled?: boolean;
  compact?: boolean;
  label?: string;
  onChange: (next: FriendlyMatchConfig) => void;
}

export function FriendlyStagePicker({
  config,
  disabled = false,
  compact = false,
  label = 'Friendly Desk Stage & Physics',
  onChange,
}: Props) {
  const activeStage = getDeskStageById(config.stageId);

  const handleSelectStage = (stageId: DeskStageId) => {
    if (disabled) return;
    onChange({ ...config, stageId });
  };

  const handleToggleClasses = () => {
    if (disabled) return;
    onChange({ ...config, penClassesEnabled: !config.penClassesEnabled });
  };

  return (
    <div
      className={`rounded-xl bg-[#ede5d4]/90 border border-[#d6cab2] ${
        compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#5a4d41]">
          <Layers className="w-3.5 h-3.5 text-[#1e3a8a]" aria-hidden="true" />
          <span>{label}</span>
        </span>

        <button
          type="button"
          role="switch"
          aria-checked={config.penClassesEnabled}
          disabled={disabled}
          data-testid="pen-classes-toggle"
          onClick={handleToggleClasses}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 ${
            config.penClassesEnabled
              ? 'bg-[#1e3a8a] text-white border-[#1d4ed8]'
              : 'bg-[#fbf8f1] text-[#4a3e33] border-[#cbbda3] hover:bg-white'
          }`}
        >
          <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Pen Classes: {config.penClassesEnabled ? 'ON' : 'Equal'}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="radiogroup" aria-label="Desk stage">
        {DESK_STAGES.map((stage) => {
          const selected = stage.id === config.stageId;
          return (
            <button
              key={stage.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              data-testid={`stage-option-${stage.id}`}
              onClick={() => handleSelectStage(stage.id)}
              className={`px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer disabled:opacity-50 ${
                selected
                  ? 'bg-[#1e3a8a] text-white border-[#1d4ed8] shadow-xs'
                  : 'bg-[#fbf8f1] hover:bg-white text-[#1f1a16] border-[#d6cab2]'
              }`}
            >
              <div className="text-xs font-bold leading-tight truncate">{stage.shortName}</div>
              <div
                className={`text-[10px] leading-tight mt-0.5 truncate ${
                  selected ? 'text-blue-100' : 'text-[#6b5c4d]'
                }`}
              >
                {stage.obstacles.length === 0
                  ? 'Clean desk'
                  : `${stage.obstacles.length} props`}
              </div>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-[#5a4d41] leading-snug">
        <strong className="text-[#1f1a16]">{activeStage.name}:</strong> {activeStage.tagline}.{' '}
        {config.penClassesEnabled
          ? 'Pen classes active (Speedster, Spinner, Bruiser).'
          : 'All pens share equal tournament physics.'}
      </p>
    </div>
  );
}
