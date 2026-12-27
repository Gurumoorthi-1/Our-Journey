import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../config/constants';
import type { Character, CharacterId } from '../types/game';

interface SpeechBubbleProps {
  dialogueId: string;
  text: string;
  speakerId: CharacterId;
  speakerLabel?: string;
  speaker: Character | null;
  speakerXPercent: number | null;
  typingSpeedMs?: number;
  revealedCount: number;
  setRevealedCount: React.Dispatch<React.SetStateAction<number>>;
}

export function SpeechBubble({
  dialogueId,
  text,
  speakerId,
  speakerLabel,
  speaker,
  speakerXPercent,
  typingSpeedMs = 24,
  revealedCount,
  setRevealedCount,
}: SpeechBubbleProps) {
  const timerRef = useRef<number | null>(null);
  const reducedMotion = prefersReducedMotion();
  const effectiveRevealed = reducedMotion ? text.length : revealedCount;
  const isComplete = effectiveRevealed >= text.length;

  useEffect(() => {
    if (reducedMotion || isComplete) return;

    timerRef.current = window.setTimeout(() => {
      setRevealedCount((prev) => Math.min(text.length, prev + 1));
    }, typingSpeedMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [effectiveRevealed, text, isComplete, typingSpeedMs, reducedMotion, setRevealedCount]);

  const isNarrator = speakerId === 'narrator' || !speaker;
  const hasSupportingSpeaker = isNarrator && Boolean(speakerLabel);
  const bubbleBg = speaker?.bubbleColor ?? '#fcf8f5';
  const nameColor = speaker?.accentColor ?? '#6d4c5b';

  // Align bubble toward the active speaker while keeping it inside safe horizontal bounds
  const alignClass =
    isNarrator || speakerXPercent === null
      ? 'mx-auto'
      : speakerXPercent < 45
        ? 'mr-auto md:ml-[6%]'
        : speakerXPercent > 55
          ? 'ml-auto md:mr-[6%] mobile-landscape:mr-0'
          : 'mx-auto';

  // Position cloud tail relative to the bubble's own width
  const tailLeftPercent =
    isNarrator || speakerXPercent === null
      ? 50
      : speakerXPercent < 45
        ? 26
        : speakerXPercent > 55
          ? 74
          : 50;

  return (
    <div
      key={dialogueId}
      className={`animate-bubble-enter relative w-full max-w-[min(94vw,36rem)] mobile-landscape:max-w-[min(64vw,30rem)] ${alignClass}`}
      role="region"
      aria-label={
        hasSupportingSpeaker
          ? `${speakerLabel} dialogue`
          : speaker
            ? `${speaker.displayName} dialogue`
            : 'Narration'
      }
    >
      {/* Cloud-puff tail pointing upward toward the active speaker */}
      {!isNarrator && (
        <div
          className="pointer-events-none absolute -top-5 -translate-x-1/2 flex flex-col items-center gap-1"
          style={{ left: `${tailLeftPercent}%` }}
          aria-hidden="true"
        >
          <span
            className="h-2.5 w-2.5 rounded-full shadow-sm"
            style={{ backgroundColor: bubbleBg }}
          />
          <span className="h-4 w-4 rounded-full shadow-sm" style={{ backgroundColor: bubbleBg }} />
        </div>
      )}

      <div
        className={`cloud-bubble-surface px-4 py-3 sm:px-7 sm:py-5 mobile-landscape:px-4 mobile-landscape:py-2 ${
          isNarrator ? 'cloud-bubble-narrator text-center' : 'text-[#2b2228]'
        }`}
        style={isNarrator ? undefined : { backgroundColor: bubbleBg }}
      >
        {speaker && !isNarrator && (
          <div className="mb-1.5 flex items-center gap-2 mobile-landscape:mb-0.5">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: nameColor }}
              aria-hidden="true"
            />
            <span
              className="text-xs font-bold uppercase tracking-[0.14em] sm:text-sm"
              style={{ color: nameColor }}
            >
              {speaker.displayName}
            </span>
          </div>
        )}

        {hasSupportingSpeaker && (
          <div className="mb-1.5 flex items-center justify-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-rose-300/85" aria-hidden="true" />
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-rose-200 sm:text-sm">
              {speakerLabel}
            </span>
          </div>
        )}

        <p
          className={`break-words text-[14px] leading-[1.45] sm:text-[17px] sm:leading-relaxed mobile-landscape:text-[13.5px] mobile-landscape:leading-[1.35] ${
            hasSupportingSpeaker
              ? 'font-normal text-[#faf3ee]'
              : isNarrator
                ? 'italic tracking-wide text-[#f6efe9]'
                : 'font-normal text-[#2e242b]'
          }`}
          style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
          aria-live="polite"
        >
          {text.slice(0, effectiveRevealed)}
          {!isComplete && <span className="typing-cursor" aria-hidden="true" />}
        </p>
      </div>
    </div>
  );
}
