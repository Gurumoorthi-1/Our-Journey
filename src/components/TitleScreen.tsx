import { useState } from 'react';
import { BookOpen, Play, RotateCcw, Sparkles } from 'lucide-react';
import { playUiSfx } from '../audio/audioEngine';
import { useGameStore } from '../state/gameStore';
import { resolveSfxPath } from '../utils/storyLoader';
import { AudioSettingsControl } from './AudioSettingsControl';

export function TitleScreen() {
  const config = useGameStore((s) => s.config);
  const assetRegistry = useGameStore((s) => s.assetRegistry);
  const chapters = useGameStore((s) => s.chapters);
  const currentChapterId = useGameStore((s) => s.currentChapterId);
  const currentSceneId = useGameStore((s) => s.currentSceneId);
  const hasSavedProgress = useGameStore((s) => s.hasSavedProgress);
  const completedChapterIds = useGameStore((s) => s.completedChapterIds);

  const unlockAudio = useGameStore((s) => s.unlockAudio);
  const continueStory = useGameStore((s) => s.continueStory);
  const startChapter = useGameStore((s) => s.startChapter);
  const setScreen = useGameStore((s) => s.setScreen);
  const restartAllProgress = useGameStore((s) => s.restartAllProgress);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const savedChapter = chapters.find((c) => c.id === currentChapterId);
  const savedScene = savedChapter?.scenes.find((s) => s.id === currentSceneId);
  const initialChapterId = config?.initialChapterId ?? chapters[0]?.id ?? 'chapter-01';
  const canRestart = hasSavedProgress || completedChapterIds.length > 0;

  const handleConfirmReset = async () => {
    await restartAllProgress();
    setConfirmResetOpen(false);
  };

  const triggerButtonSfx = () => {
    unlockAudio();
    playUiSfx(resolveSfxPath('button', assetRegistry), 'ui');
  };

  return (
    <main className="relative flex h-[100dvh] w-screen items-center justify-center overflow-hidden bg-[#0b0b12] px-6 text-[#f4f1ee]">
      <div className="absolute right-5 top-5 z-30">
        <AudioSettingsControl />
      </div>
      {/* Soft romantic ambient glow */}
      <div
        className="pointer-events-none absolute -top-24 left-1/2 h-[420px] w-[420px] -translate-x-1/2 rounded-full bg-rose-400/10 blur-[120px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-0 right-1/4 h-[320px] w-[320px] rounded-full bg-amber-300/10 blur-[110px]"
        aria-hidden="true"
      />

      <section className="relative z-10 w-full max-w-lg rounded-3xl border border-rose-200/15 bg-[#15121e]/85 p-8 text-center shadow-2xl backdrop-blur-md sm:p-10">
        <div className="inline-flex items-center gap-2 rounded-full border border-rose-200/20 bg-rose-200/10 px-3.5 py-1 text-xs font-medium tracking-[0.18em] text-rose-200 uppercase">
          <Sparkles size={13} aria-hidden="true" />
          <span>Interactive Visual Novel</span>
        </div>

        <h1
          className="mt-5 text-4xl font-normal tracking-tight text-[#faf4f0] sm:text-5xl"
          style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
        >
          {config?.title ?? 'OwnStory'}
        </h1>
        <p className="mt-2 text-sm text-zinc-300/80">
          {config?.subtitle ?? 'Cinematic Visual Novel Prototype'}
        </p>

        {hasSavedProgress && savedChapter && (
          <p className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs text-rose-100/80">
            Saved: {savedChapter.title}
            {savedScene ? ` · ${savedScene.title}` : ''}
          </p>
        )}

        <div className="mt-7 flex flex-col gap-3">
          {hasSavedProgress ? (
            <button
              type="button"
              onClick={() => {
                triggerButtonSfx();
                continueStory();
              }}
              className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full border border-rose-200/45 bg-gradient-to-r from-[#f7d8dc] via-[#fcebe8] to-[#f5d5c8] px-6 py-3 text-sm font-semibold tracking-wide text-[#3d2530] shadow-lg transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
            >
              <Play size={16} aria-hidden="true" />
              <span>Continue</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                triggerButtonSfx();
                startChapter(initialChapterId);
              }}
              className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full border border-rose-200/45 bg-gradient-to-r from-[#f7d8dc] via-[#fcebe8] to-[#f5d5c8] px-6 py-3 text-sm font-semibold tracking-wide text-[#3d2530] shadow-lg transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
            >
              <Play size={16} aria-hidden="true" />
              <span>Start Story</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              triggerButtonSfx();
              setScreen('chapter-selection');
            }}
            className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-6 py-2.5 text-sm font-medium text-rose-50 transition-all duration-200 hover:bg-white/[0.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
          >
            <BookOpen size={16} aria-hidden="true" />
            <span>Chapter Selection</span>
          </button>

          {canRestart && (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border border-rose-300/20 bg-transparent px-6 py-2 text-xs font-medium tracking-wide text-rose-200/80 transition-colors hover:bg-rose-500/10 hover:text-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Restart Story</span>
            </button>
          )}
        </div>
      </section>

      {/* Confirmation dialog before resetting all progress */}
      {confirmResetOpen && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 px-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-confirm-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-rose-200/20 bg-[#181422] p-6 text-center shadow-2xl">
            <h2
              id="reset-confirm-title"
              className="text-lg font-medium text-[#faf4f0]"
              style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
            >
              Restart All Progress?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-zinc-300/85">
              This will clear your saved dialogue position, completed chapters, and unlocked
              chapters back to Chapter 1.
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="min-h-[40px] cursor-pointer rounded-full border border-white/15 bg-white/[0.06] px-5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.12]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmReset()}
                className="min-h-[40px] cursor-pointer rounded-full border border-rose-300/40 bg-rose-400/90 px-5 py-2 text-xs font-semibold text-[#231018] hover:bg-rose-300"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
