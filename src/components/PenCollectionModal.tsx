import { Check, Lock, X } from 'lucide-react';
import { CUSTOM_COLOR_SWATCHES, getPenById, PEN_CATALOG } from '../game/pens';
import { getPenClassForPen } from '../game/stages';
import { PenPreviewSvg } from './PenPreviewSvg';
import type { CustomPenColors, PenId, PlayerProfileData } from '../game/types';

interface Props {
  profile: PlayerProfileData;
  onSelectPen: (penId: PenId) => void;
  onChangeCustomColors: (colors: CustomPenColors) => void;
  onClose: () => void;
}

export function PenCollectionModal({
  profile,
  onSelectPen,
  onChangeCustomColors,
  onClose,
}: Props) {
  const customUnlocked = profile.unlockedPens.includes('custom_colorful');

  return (
    <div
      className="fixed inset-0 z-50 bg-[#140d07]/82 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pen-collection-title"
    >
      <div className="notebook-paper w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#d6cab2] shadow-2xl p-6 sm:p-8 pl-12 sm:pl-14 text-[#1f1a16]">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 id="pen-collection-title" className="font-hand text-4xl font-bold text-[#1e3a8a]">
              Pen Collection
            </h2>
            <p className="text-xs sm:text-sm text-[#5a4d41] mt-0.5">
              Ranked always uses equal physics · Toggle <strong>Pen Classes</strong> in Friendly &amp; Practice to activate class stats · {profile.unlockedPens.length}/{PEN_CATALOG.length} unlocked
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Pen Collection"
            className="p-2 rounded-lg bg-[#ede5d4] hover:bg-[#e2d6be] text-[#1f1a16] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pen Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {PEN_CATALOG.map((basePen) => {
            const unlocked = profile.unlockedPens.includes(basePen.id);
            const selected = profile.selectedPenId === basePen.id;
            const skin = getPenById(basePen.id, profile.customPenColors);
            const penClass = getPenClassForPen(basePen.id);

            return (
              <div
                key={basePen.id}
                className={`p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                  selected
                    ? 'bg-[#eff6ff] border-[#2563eb] shadow-sm'
                    : unlocked
                    ? 'bg-white/90 border-[#d6cab2]'
                    : 'bg-[#f3ede1]/80 border-[#ddd3c0] opacity-85'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-bold text-base text-[#1f1a16]">{skin.name}</h3>
                    <span className="text-xs font-medium text-[#6b5c4d] whitespace-nowrap">
                      {unlocked ? (selected ? 'Equipped' : 'Unlocked') : skin.unlockRequirement.label}
                    </span>
                  </div>
                  <p className="text-xs text-[#6b5c4d] mt-0.5">{skin.subtitle}</p>
                </div>

                <div className="py-2 flex items-center justify-center bg-[#f8f3e8] rounded-lg border border-[#e6dcc8]">
                  <PenPreviewSvg
                    skin={skin}
                    accentColor={profile.profileColor}
                    className="w-48 h-10"
                  />
                </div>

                {/* Friendly Class Stat Preview */}
                <div className="px-2.5 py-1.5 rounded-lg bg-[#f3ecdc]/80 border border-[#e2d7c1] flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-[#1e3a8a] shrink-0">{penClass.label}</span>
                  <div className="flex items-center gap-2.5 text-[10px] font-semibold text-[#5a4d41] tabular-nums">
                    <span>WT {penClass.bars.weight}/5</span>
                    <span>SPD {penClass.bars.speed}/5</span>
                    <span>SPIN {penClass.bars.spin}/5</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#6b5c4d] tabular-nums">
                    {skin.unlockRequirement.type === 'default'
                      ? 'Starter issue'
                      : skin.unlockRequirement.type === 'wins'
                      ? `${Math.min(profile.wins, skin.unlockRequirement.count)}/${skin.unlockRequirement.count} wins`
                      : `${Math.min(profile.knockouts, skin.unlockRequirement.count)}/${skin.unlockRequirement.count} KOs`}
                  </span>

                  {unlocked ? (
                    <button
                      type="button"
                      onClick={() => onSelectPen(basePen.id)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'bg-[#1d4ed8] text-white'
                          : 'bg-[#ede5d4] hover:bg-[#dfcfb2] text-[#1f1a16]'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      <span>{selected ? 'Equipped' : 'Equip Pen'}</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#7c6d5c]">
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Locked</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Custom Colourful Pen Studio */}
        <div className="mt-6 pt-5 border-t border-[#d8cdb8]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-hand text-2xl font-bold text-[#1f1a16]">
                Custom Colourful Pen Paintbox
              </h3>
              <p className="text-xs text-[#6b5c4d]">
                {customUnlocked
                  ? 'Pick barrel, cap, and trim ink colors for your custom pen.'
                  : 'Score 3 knockouts to unlock your custom paintbox pen (you can preview colors now).'}
              </p>
            </div>
            <PenPreviewSvg
              skin={getPenById('custom_colorful', profile.customPenColors)}
              accentColor={profile.profileColor}
              className="w-44 h-9"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {(['barrel', 'cap', 'trim'] as const).map((part) => (
              <div key={part}>
                <span className="block text-xs font-semibold text-[#4a3e33] capitalize mb-2">
                  {part} Color
                </span>
                <div className="flex flex-wrap gap-2">
                  {CUSTOM_COLOR_SWATCHES.map((swatch) => {
                    const active = profile.customPenColors[part] === swatch;
                    return (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Set ${part} color ${swatch}`}
                        onClick={() =>
                          onChangeCustomColors({
                            ...profile.customPenColors,
                            [part]: swatch,
                          })
                        }
                        className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                          active ? 'border-[#1f1a16] scale-110' : 'border-white shadow-sm'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
