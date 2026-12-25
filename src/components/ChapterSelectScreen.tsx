import { ArrowLeft, CheckCircle2, Lock, Play, RotateCcw } from 'lucide-react';
import { playUiSfx } from '../audio/audioEngine';
import { useGameStore } from '../state/gameStore';
import { resolveSfxPath } from '../utils/storyLoader';
import { AudioSettingsControl } from './AudioSettingsControl';

export function ChapterSelectScreen() {
  const chapters = useGameStore((s) => s.chapters);
  const assetRegistry = useGameStore((s) => s.assetRegistry);
  const unlockedChapterIds = useGameStore((s) => s.unlockedChapterIds);
  const completedChapterIds = useGameStore((s) => s.completedChapterIds);
  const unlockAudio = useGameStore((s) => s.unlockAudio);
  const startChapter = useGameStore((s) => s.startChapter);
  const setScreen = useGameStore((s) => s.setScreen);

  const menuBgPath = assetRegistry?.backgrounds.menu?.path ?? null;

  const triggerButtonSfx = () => {
    unlockAudio();
    playUiSfx(resolveSfxPath('button', assetRegistry), 'ui');
  };

  return (
    <main className="relative flex min-h-[100dvh] w-screen flex-col items-center justify-center overflow-y-auto bg-[#211620] px-4 py-10 text-[#f4f1ee] sm:px-6">
      {menuBgPath && (
        <img
          src={menuBgPath}
          alt=""
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 h-full w-full object-cover object-right opacity-45 blur-[3px] select-none"
        />
      )}
      <div className="pointer-events-none fixed inset-0 bg-[#1c131d]/75" aria-hidden="true" />

      <section className="relative z-10 w-full max-w-2xl">
        <div className="mb-6 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              triggerButtonSfx();
              setScreen('title');
            }}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-medium text-rose-100 transition-colors hover:bg-white/[0.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back</span>
          </button>

          <h1
            className="text-xl font-normal tracking-tight text-[#faf4f0] sm:text-2xl"
            style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
          >
            Chapter Selection
          </h1>

          <AudioSettingsControl />
        </div>

        <div className="grid gap-4">
          {chapters.map((chapter) => {
            const isUnlocked = unlockedChapterIds.includes(chapter.id);
            const isCompleted = completedChapterIds.includes(chapter.id);

            return (
              <article
                key={chapter.id}
                className={`rounded-2xl border p-5 transition-all backdrop-blur-md sm:p-6 ${
                  isUnlocked
                    ? 'border-rose-200/20 bg-[#171322]/90 shadow-xl'
                    : 'border-white/8 bg-[#12101a]/60 opacity-65'
                }`}
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-[0.16em] text-rose-300/90">
                        Chapter {chapter.order}
                      </span>

                      {isCompleted && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                          <CheckCircle2 size={12} aria-hidden="true" />
                          <span>Completed</span>
                        </span>
                      )}

                      {!isUnlocked && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                          <Lock size={12} aria-hidden="true" />
                          <span>Locked</span>
                        </span>
                      )}
                    </div>

                    <h2
                      className="text-lg font-medium text-[#faf4f0] sm:text-xl"
                      style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
                    >
                      {chapter.title}
                    </h2>
                    <p className="text-xs leading-relaxed text-zinc-300/80 sm:text-sm">
                      {chapter.description}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {isUnlocked ? (
                      <button
                        type="button"
                        onClick={() => {
                          triggerButtonSfx();
                          startChapter(chapter.id);
                        }}
                        className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-full border border-rose-200/40 bg-gradient-to-r from-[#f7d8dc] via-[#fcebe8] to-[#f5d5c8] px-5 py-2 text-xs font-semibold tracking-wide text-[#3d2530] shadow-md transition-all duration-200 hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
                      >
                        {isCompleted ? (
                          <>
                            <RotateCcw size={14} aria-hidden="true" />
                            <span>Replay</span>
                          </>
                        ) : (
                          <>
                            <Play size={14} aria-hidden="true" />
                            <span>Play</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        aria-label={`Chapter ${chapter.order} locked`}
                        className="inline-flex min-h-[42px] cursor-not-allowed items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-5 py-2 text-xs font-medium text-zinc-400"
                      >
                        <Lock size={14} aria-hidden="true" />
                        <span>Locked</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}
