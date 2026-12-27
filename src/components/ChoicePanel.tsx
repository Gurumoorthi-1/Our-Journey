import { useEffect } from 'react';
import { HeartHandshake, Smile, Sparkles } from 'lucide-react';
import type { DialogueChoice, RelationshipTone } from '../types/game';

interface ChoicePanelProps {
  choices: DialogueChoice[];
  onSelect: (choice: DialogueChoice) => void;
  disabled?: boolean;
}

const TONE_META: Record<
  RelationshipTone,
  { badge: string; borderClass: string; badgeClass: string; icon: typeof Smile }
> = {
  playful: {
    badge: 'Playful',
    borderClass: 'border-amber-200/35 hover:border-amber-200/75 hover:bg-[#2a2029]/95',
    badgeClass: 'bg-amber-300/15 text-amber-200 border-amber-200/30',
    icon: Smile,
  },
  caring: {
    badge: 'Caring',
    borderClass: 'border-sky-200/35 hover:border-sky-200/75 hover:bg-[#1e2330]/95',
    badgeClass: 'bg-sky-300/15 text-sky-200 border-sky-200/30',
    icon: HeartHandshake,
  },
  romantic: {
    badge: 'Romantic',
    borderClass: 'border-rose-200/40 hover:border-rose-200/80 hover:bg-[#2b1a28]/95',
    badgeClass: 'bg-rose-300/20 text-rose-200 border-rose-200/35',
    icon: Sparkles,
  },
};

export function ChoicePanel({ choices, onSelect, disabled = false }: ChoicePanelProps) {
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx >= 0 && choices[idx]) {
        e.preventDefault();
        onSelect(choices[idx]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [choices, onSelect, disabled]);

  const useDesktopGrid = choices.length >= 3;

  return (
    <div
      className={`animate-bubble-enter pointer-events-auto mx-auto mb-7 flex w-full flex-col gap-1.5 sm:mb-7 sm:gap-2 mobile-landscape:mb-6 mobile-landscape:gap-1.5 ${
        useDesktopGrid
          ? 'max-w-[min(94vw,34rem)] md:grid md:max-w-[min(94vw,54rem)] md:grid-cols-3 md:gap-2.5 mobile-landscape:max-w-[min(86vw,44rem)] mobile-landscape:gap-2'
          : 'max-w-[min(94vw,36rem)] mobile-landscape:grid mobile-landscape:max-w-[min(78vw,36rem)] mobile-landscape:grid-cols-2 mobile-landscape:gap-2'
      }`}
      role="group"
      aria-label="Dialogue choices"
      onClick={(e) => e.stopPropagation()}
    >
      {choices.map((choice, index) => {
        const meta = TONE_META[choice.tone] ?? TONE_META.playful;
        const Icon = meta.icon;

        return (
          <button
            key={choice.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(choice)}
            className={`group flex w-full cursor-pointer items-center gap-2.5 rounded-2xl border bg-[#191423]/90 px-3 py-2 text-left text-[#faf4f0] shadow-[0_12px_30px_-10px_rgba(0,0,0,0.65)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.01] active:translate-y-0 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 disabled:cursor-not-allowed disabled:opacity-50 sm:gap-3 sm:px-4 sm:py-2.5 mobile-landscape:px-2.5 mobile-landscape:py-1.5 ${
              useDesktopGrid
                ? 'md:h-full md:flex-col md:items-start md:justify-between md:p-3.5 mobile-landscape:p-2'
                : ''
            } ${meta.borderClass}`}
          >
            <div
              className={`flex items-center gap-2 ${
                useDesktopGrid ? 'md:w-full md:justify-between' : 'shrink-0'
              }`}
            >
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[10px] font-semibold text-rose-100/90 sm:h-6 sm:w-6 sm:text-[11px]"
                aria-hidden="true"
              >
                {index + 1}
              </span>

              {useDesktopGrid && (
                <span
                  className={`hidden items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] md:inline-flex ${meta.badgeClass}`}
                >
                  <Icon size={11} aria-hidden="true" />
                  <span>{meta.badge}</span>
                </span>
              )}
            </div>

            <span className="min-w-0 flex-1 text-[11px] leading-snug text-[#fdf6f2] sm:text-xs md:text-[13px]">
              {choice.label}
            </span>

            <span
              className={`hidden shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] sm:inline-flex ${
                useDesktopGrid ? 'md:hidden' : ''
              } ${meta.badgeClass}`}
            >
              <Icon size={11} aria-hidden="true" />
              <span>{meta.badge}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
