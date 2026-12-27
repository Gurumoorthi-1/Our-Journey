import { useState } from 'react';
import { BookOpen, Images, LogOut, Play, RotateCcw, Sparkles } from 'lucide-react';
import { audioEngine, playUiSfx } from '../audio/audioEngine';
import { useGameStore } from '../state/gameStore';
import { resolveSfxPath } from '../utils/storyLoader';
import { AudioSettingsControl } from './AudioSettingsControl';
import { MenuAmbientParticles } from './MenuAmbientParticles';

export function TitleScreen() {
  const config = useGameStore((s) => s.config);
  const assetRegistry = useGameStore((s) => s.assetRegistry);
  const chapters = useGameStore((s) => s.chapters);
  const currentChapterId = useGameStore((s) => s.currentChapterId);
  const currentSceneId = useGameStore((s) => s.currentSceneId);
  const hasSavedProgress = useGameStore((s) => s.hasSavedProgress);
  const completedChapterIds = useGameStore((s) => s.completedChapterIds);
  const memories = useGameStore((s) => s.memories);
  const unlockedMemoryIds = useGameStore((s) => s.unlockedMemoryIds);

  const unlockAudio = useGameStore((s) => s.unlockAudio);
  const continueStory = useGameStore((s) => s.continueStory);
  const startChapter = useGameStore((s) => s.startChapter);
  const setScreen = useGameStore((s) => s.setScreen);
  const restartAllProgress = useGameStore((s) => s.restartAllProgress);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [exited, setExited] = useState(false);

  const savedChapter = chapters.find((c) => c.id === currentChapterId);
  const savedScene = savedChapter?.scenes.find((s) => s.id === currentSceneId);
  const initialChapterId = config?.initialChapterId ?? chapters[0]?.id ?? 'chapter-01';
  const canRestart = hasSavedProgress || completedChapterIds.length > 0;
  const menuBgPath = assetRegistry?.backgrounds.menu?.path ?? null;

  const handleConfirmReset = async () => {
    await restartAllProgress();
    setConfirmResetOpen(false);
  };

  const triggerButtonSfx = () => {
    unlockAudio();
    playUiSfx(resolveSfxPath('button', assetRegistry), 'ui');
  };

  const handleExitGame = async () => {
    triggerButtonSfx();
    audioEngine.stopMusic(300);
    audioEngine.stopAmbient(300);

    try {
      const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
      if (document.fullscreenElement) {
        if (typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await Promise.resolve(doc.webkitExitFullscreen());
        }
      }
    } catch {
      // Ignore fullscreen exit errors
    }

    try {
      window.screen?.orientation?.unlock?.();
    } catch {
      // Ignore orientation unlock errors
    }

    window.close();
    setExited(true);
  };

  if (exited) {
    return (
      <main className="flex h-[100dvh] w-screen flex-col items-center justify-center bg-[#140e1a] px-6 text-center text-[#f4f1ee]">
        <div className="w-full max-w-sm rounded-3xl border border-rose-200/20 bg-[#1c1424]/95 p-7 shadow-2xl">
          <h1
            className="text-2xl font-normal text-[#fff5ee]"
            style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
          >
            See You Soon
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-rose-100/80">
            Your progress is saved. You can now close this browser tab.
          </p>
          <button
            type="button"
            onClick={() => setExited(false)}
            className="mt-6 inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-full border border-rose-200/35 bg-white/[0.08] px-6 py-2 text-xs font-medium uppercase tracking-wider text-rose-100 transition-colors hover:bg-white/[0.14]"
          >
            Return to Menu
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="chapter-scroll relative flex h-[100dvh] w-screen touch-pan-y flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#211620] text-[#f4f1ee] md:flex-row md:items-center md:overflow-hidden md:overflow-y-hidden">
      {/* Full-screen sunset couple menu background */}
      {menuBgPath && (
        <img
          src={menuBgPath}
          alt=""
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 h-full w-full object-cover object-[76%_18%] select-none md:absolute md:object-right"
        />
      )}

      {/* Smooth left-side dark-plum gradient on desktop & mobile-landscape */}
      <div
        className="pointer-events-none absolute inset-0 hidden md:block mobile-landscape:block"
        style={{
          background:
            'linear-gradient(90deg, #211620 0%, #241822 33%, rgba(36, 24, 34, 0.92) 41%, rgba(36, 24, 34, 0.25) 54%, rgba(36, 24, 34, 0) 68%)',
        }}
        aria-hidden="true"
      />
      {/* Mobile portrait-only: keep upper couple artwork crisp & clear, fade softly only under bottom menu */}
      <div
        className="pointer-events-none fixed inset-0 md:hidden mobile-landscape:hidden"
        style={{
          background:
            'linear-gradient(180deg, rgba(33, 22, 32, 0.1) 0%, rgba(33, 22, 32, 0.08) 38%, rgba(28, 18, 28, 0.68) 62%, rgba(24, 15, 25, 0.92) 85%, rgba(22, 14, 24, 0.96) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Top-right Audio Controls */}
      <div className="fixed right-4 top-4 z-30 md:absolute md:right-5 md:top-5 mobile-landscape:right-[max(1rem,env(safe-area-inset-right))] mobile-landscape:top-3">
        <AudioSettingsControl />
      </div>

      <MenuAmbientParticles />

      {/* Left-aligned Menu Column on desktop & mobile-landscape; scrollable lower-half sheet on mobile portrait */}
      <section className="relative z-10 mx-auto mt-[42dvh] flex w-full max-w-6xl px-6 pb-10 pt-4 sm:px-10 md:mt-0 md:px-14 md:py-0 mobile-landscape:my-auto mobile-landscape:mt-0 mobile-landscape:px-[max(1.5rem,env(safe-area-inset-left))] mobile-landscape:py-4">
        <div className="w-full max-w-md text-center md:text-left mobile-landscape:max-w-sm mobile-landscape:text-left">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-200/25 bg-rose-200/10 px-3.5 py-1 text-[11px] font-medium tracking-[0.18em] text-rose-200 uppercase backdrop-blur-sm mobile-landscape:px-3 mobile-landscape:py-0.5 mobile-landscape:text-[10px]">
            <Sparkles size={13} aria-hidden="true" />
            <span>Interactive Visual Novel</span>
          </div>

          <h1
            className="mt-4 text-4xl font-normal leading-[1.15] tracking-tight text-[#fff5ee] drop-shadow-[0_4px_20px_rgba(255,190,165,0.28)] sm:text-5xl mobile-landscape:mt-2 mobile-landscape:text-3xl"
            style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
          >
            {config?.title ?? 'OUR JOURNEY'}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-rose-100/80 mobile-landscape:mt-1.5 mobile-landscape:text-xs">
            {config?.subtitle ?? '1,200 fights, countless memories, and not a single second apart.'}
          </p>

          {hasSavedProgress && savedChapter && (
            <p className="mt-5 inline-block rounded-full border border-rose-200/20 bg-black/30 px-4 py-1.5 text-xs text-rose-100/90 backdrop-blur-sm mobile-landscape:mt-2.5 mobile-landscape:px-3 mobile-landscape:py-1 mobile-landscape:text-[11px]">
              Saved: {savedChapter.title}
              {savedScene ? ` · ${savedScene.title}` : ''}
            </p>
          )}

          <div className="mt-7 flex flex-col gap-3 sm:max-w-xs md:mx-0 mx-auto mobile-landscape:mx-0 mobile-landscape:mt-3.5 mobile-landscape:grid mobile-landscape:max-w-sm mobile-landscape:grid-cols-2 mobile-landscape:gap-2">
            {hasSavedProgress ? (
              <button
                type="button"
                onClick={() => {
                  triggerButtonSfx();
                  continueStory();
                }}
                className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2.5 rounded-full border border-amber-200/50 bg-gradient-to-r from-[#f7d8dc] via-[#fcebe8] to-[#f3d1bd] px-7 py-3 text-sm font-semibold tracking-wider text-[#3d2530] uppercase shadow-[0_10px_28px_-6px_rgba(248,196,178,0.45)] transition-all duration-200 hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 mobile-landscape:min-h-[40px] mobile-landscape:gap-1.5 mobile-landscape:px-3.5 mobile-landscape:py-2 mobile-landscape:text-xs"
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
                className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2.5 rounded-full border border-amber-200/50 bg-gradient-to-r from-[#f7d8dc] via-[#fcebe8] to-[#f3d1bd] px-7 py-3 text-sm font-semibold tracking-wider text-[#3d2530] uppercase shadow-[0_10px_28px_-6px_rgba(248,196,178,0.45)] transition-all duration-200 hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 mobile-landscape:min-h-[40px] mobile-landscape:gap-1.5 mobile-landscape:px-3.5 mobile-landscape:py-2 mobile-landscape:text-xs"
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
              className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2.5 rounded-full border border-rose-100/25 bg-black/35 px-7 py-2.5 text-sm font-medium tracking-wider text-rose-50 uppercase backdrop-blur-md transition-all duration-200 hover:bg-black/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 mobile-landscape:min-h-[40px] mobile-landscape:gap-1.5 mobile-landscape:px-3 mobile-landscape:py-2 mobile-landscape:text-[11px]"
            >
              <BookOpen size={16} aria-hidden="true" />
              <span>Chapter Selection</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerButtonSfx();
                setScreen('memories');
              }}
              className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2.5 rounded-full border border-rose-100/20 bg-black/30 px-7 py-2.5 text-sm font-medium tracking-wider text-rose-50 uppercase backdrop-blur-md transition-all duration-200 hover:bg-black/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 mobile-landscape:min-h-[40px] mobile-landscape:gap-1.5 mobile-landscape:px-3 mobile-landscape:py-2 mobile-landscape:text-[11px]"
            >
              <Images size={16} aria-hidden="true" />
              <span>Memories</span>
              {memories.length > 0 && (
                <span className="rounded-full bg-rose-200/20 px-2 py-0.5 text-[10px] font-semibold tracking-normal text-rose-100">
                  {unlockedMemoryIds.length}/{memories.length}
                </span>
              )}
            </button>

            {canRestart && (
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-full border border-rose-200/20 bg-black/25 px-6 py-2 text-xs font-medium tracking-wider text-rose-200/90 uppercase backdrop-blur-sm transition-colors hover:bg-rose-500/15 hover:text-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 mobile-landscape:min-h-[40px] mobile-landscape:gap-1.5 mobile-landscape:px-3 mobile-landscape:py-2 mobile-landscape:text-[11px]"
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Restart Story</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleExitGame()}
              className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 bg-black/30 px-6 py-2 text-xs font-medium tracking-wider text-zinc-200 uppercase backdrop-blur-sm transition-colors hover:bg-rose-500/15 hover:text-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 md:hidden mobile-landscape:inline-flex mobile-landscape:min-h-[40px] mobile-landscape:gap-1.5 mobile-landscape:px-3 mobile-landscape:py-2 mobile-landscape:text-[11px] mobile-landscape:col-span-2"
            >
              <LogOut size={14} aria-hidden="true" />
              <span>Exit</span>
            </button>
          </div>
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
              This will clear your saved dialogue position, choices, relationship scores, unlocked
              memories, endings, and chapters back to Chapter 1.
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
