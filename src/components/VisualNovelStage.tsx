import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, RotateCcw, Sparkles } from 'lucide-react';
import { audioEngine, playUiSfx } from '../audio/audioEngine';
import { CameraController } from '../camera/cameraController';
import { prefersReducedMotion } from '../config/constants';
import { PixiStageManager } from '../engine/rendering/pixiStage';
import { useGameStore } from '../state/gameStore';
import {
  preloadSceneAssets,
  resolveCharacterPlacement,
  resolveDialogueVoicePath,
  resolveSceneMusicPath,
  resolveSfxPath,
} from '../utils/storyLoader';
import { AudioSettingsControl } from './AudioSettingsControl';
import { SpeechBubble } from './SpeechBubble';

export function VisualNovelStage() {
  const chapters = useGameStore((s) => s.chapters);
  const config = useGameStore((s) => s.config);
  const assetRegistry = useGameStore((s) => s.assetRegistry);
  const activeChapter = useGameStore((s) => s.activeChapter);
  const currentSceneIndex = useGameStore((s) => s.currentSceneIndex);
  const currentDialogueIndex = useGameStore((s) => s.currentDialogueIndex);
  const isTransitioning = useGameStore((s) => s.isTransitioning);
  const isChapterComplete = useGameStore((s) => s.isChapterComplete);
  const audioUnlocked = useGameStore((s) => s.audioUnlocked);

  const unlockAudio = useGameStore((s) => s.unlockAudio);

  const setDialogueIndex = useGameStore((s) => s.setDialogueIndex);
  const setSceneIndex = useGameStore((s) => s.setSceneIndex);
  const setIsTransitioning = useGameStore((s) => s.setIsTransitioning);
  const completeCurrentChapter = useGameStore((s) => s.completeCurrentChapter);
  const restartCurrentChapter = useGameStore((s) => s.restartCurrentChapter);
  const startChapter = useGameStore((s) => s.startChapter);
  const setScreen = useGameStore((s) => s.setScreen);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<PixiStageManager | null>(null);
  const cameraRef = useRef<CameraController | null>(null);
  const loadedSceneIdRef = useRef<string | null>(null);
  const advanceLockRef = useRef(false);
  const [stageReady, setStageReady] = useState(false);

  const scene = activeChapter?.scenes[currentSceneIndex] ?? null;
  const dialogue = scene?.dialogues[currentDialogueIndex] ?? null;

  const lineKey = `${activeChapter?.id ?? ''}:${scene?.id ?? ''}:${currentDialogueIndex}`;
  const [typingState, setTypingState] = useState({ key: '', count: 0 });
  const revealedCount = typingState.key === lineKey ? typingState.count : 0;

  const setRevealedCount: React.Dispatch<React.SetStateAction<number>> = useCallback(
    (updater) => {
      setTypingState((prev) => {
        const current = prev.key === lineKey ? prev.count : 0;
        const next = typeof updater === 'function' ? updater(current) : updater;
        return { key: lineKey, count: next };
      });
    },
    [lineKey]
  );

  // Initialize single PixiJS Application + GSAP CameraController
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let cancelled = false;
    const stage = new PixiStageManager();
    const camera = new CameraController();
    stageRef.current = stage;
    cameraRef.current = camera;

    stage
      .init(host, (width, height) => {
        const layers = stage.getLayers();
        if (layers) {
          camera.recenter(layers.root, { width, height });
        }
      })
      .then((layers) => {
        if (!cancelled && layers) {
          setStageReady(true);
        }
      });

    return () => {
      cancelled = true;
      setStageReady(false);
      camera.dispose();
      stage.destroy();
      audioEngine.cleanupSceneAudio();
      stageRef.current = null;
      cameraRef.current = null;
      loadedSceneIdRef.current = null;
    };
  }, []);

  // Load initial scene or handle scene changes
  useEffect(() => {
    if (!stageReady || !scene || !config || !stageRef.current) return;
    if (loadedSceneIdRef.current === scene.id) return;

    let cancelled = false;
    const stage = stageRef.current;
    const camera = cameraRef.current;

    async function mountScene() {
      if (!scene || !config) return;
      loadedSceneIdRef.current = scene.id;
      await stage.loadScene(scene, config, assetRegistry);
      if (cancelled) return;

      const resumeIdx = useGameStore.getState().currentDialogueIndex;
      const currentDlg = scene.dialogues[resumeIdx] ?? scene.dialogues[0];
      if (currentDlg?.speakerId === 'boy' || currentDlg?.speakerId === 'girl') {
        const charPlacement = scene.characters.find((c) => c.characterId === currentDlg.speakerId);
        const charDef = config.characters[currentDlg.speakerId];
        const pose = currentDlg.pose ?? charPlacement?.pose ?? charDef.defaultPose;
        const expression =
          currentDlg.expression ?? charPlacement?.expression ?? charDef.defaultExpression;
        await stage.updateCharacterExpression(
          currentDlg.speakerId,
          pose,
          expression,
          config,
          assetRegistry
        );
      }
      stage.updateSpeakerHighlight(currentDlg?.speakerId ?? null, true);

      const layers = stage.getLayers();
      if (layers && camera && currentDlg?.cameraEffect) {
        camera.applyEffect(layers.root, currentDlg.cameraEffect, stage.getViewportSize());
      }

      preloadSceneAssets(scene, config, assetRegistry);
      const nextScene = activeChapter?.scenes[currentSceneIndex + 1];
      if (nextScene) {
        preloadSceneAssets(nextScene, config, assetRegistry);
      }
    }

    mountScene();
    return () => {
      cancelled = true;
    };
  }, [stageReady, scene, config, assetRegistry, activeChapter, currentSceneIndex]);

  // Play scene background music (crossfades only when track changes)
  useEffect(() => {
    if (!audioUnlocked || !scene) return;
    const musicPath = resolveSceneMusicPath(scene, assetRegistry);
    if (musicPath) {
      audioEngine.playMusic(
        musicPath,
        scene.audio?.crossfadeMs ?? 650,
        scene.audio?.musicVolume ?? 1
      );
    }
  }, [audioUnlocked, scene, assetRegistry]);

  // Play optional dialogue voice & dialogue sound effect; stop previous voice on change
  useEffect(() => {
    if (!audioUnlocked || !dialogue) return;
    const voicePath = resolveDialogueVoicePath(dialogue, assetRegistry);
    if (voicePath) {
      audioEngine.playVoice(voicePath);
    } else {
      audioEngine.stopVoice();
    }

    if (dialogue.soundEffect) {
      const sfxKey =
        dialogue.soundEffect === 'romantic' ||
        dialogue.soundEffect === 'unlock' ||
        dialogue.soundEffect === 'transition' ||
        dialogue.soundEffect === 'button' ||
        dialogue.soundEffect === 'dialogue'
          ? dialogue.soundEffect
          : null;
      const sfxPath = sfxKey ? resolveSfxPath(sfxKey, assetRegistry) : dialogue.soundEffect;
      if (sfxPath) {
        audioEngine.playOneShot(sfxPath, 'sfx');
      }
    }

    return () => {
      audioEngine.stopVoice();
    };
  }, [audioUnlocked, dialogue, assetRegistry]);

  // Apply dialogue updates: expression, speaker highlight, and camera preset
  useEffect(() => {
    if (!stageReady || !scene || !dialogue || !config || !stageRef.current) return;
    if (loadedSceneIdRef.current !== scene.id) return;

    const stage = stageRef.current;
    const camera = cameraRef.current;

    if (dialogue.speakerId === 'boy' || dialogue.speakerId === 'girl') {
      const charPlacement = scene.characters.find((c) => c.characterId === dialogue.speakerId);
      const charDef = config.characters[dialogue.speakerId];
      const pose = dialogue.pose ?? charPlacement?.pose ?? charDef.defaultPose;
      const expression =
        dialogue.expression ?? charPlacement?.expression ?? charDef.defaultExpression;
      stage.updateCharacterExpression(dialogue.speakerId, pose, expression, config, assetRegistry);
    }

    stage.updateSpeakerHighlight(dialogue.speakerId);

    const layers = stage.getLayers();
    if (layers && camera) {
      const effect = dialogue.cameraEffect ?? { preset: 'wide-shot' };
      camera.applyEffect(layers.root, effect, stage.getViewportSize());
    }
  }, [stageReady, scene, dialogue, config, assetRegistry]);

  const speakerDef = useMemo(() => {
    if (!dialogue || !config) return null;
    if (dialogue.speakerId === 'narrator') return null;
    return config.characters[dialogue.speakerId] ?? null;
  }, [dialogue, config]);

  const speakerXPercent = useMemo(() => {
    if (!dialogue || !scene || dialogue.speakerId === 'narrator') return null;
    const placement = scene.characters.find((c) => c.characterId === dialogue.speakerId);
    return placement ? resolveCharacterPlacement(placement, config).xPercent : 50;
  }, [dialogue, scene, config]);

  const isTypingComplete = useMemo(() => {
    if (!dialogue) return true;
    if (prefersReducedMotion()) return true;
    return revealedCount >= dialogue.text.length;
  }, [dialogue, revealedCount]);

  const isLastDialogue = scene ? currentDialogueIndex >= scene.dialogues.length - 1 : false;
  const isLastScene = activeChapter ? currentSceneIndex >= activeChapter.scenes.length - 1 : true;

  const nextChapter = useMemo(() => {
    if (!activeChapter) return null;
    const idx = chapters.findIndex((c) => c.id === activeChapter.id);
    return idx >= 0 ? (chapters[idx + 1] ?? null) : null;
  }, [activeChapter, chapters]);

  const transitionToNextScene = useCallback(async () => {
    if (!activeChapter || !scene || isTransitioning) return;

    if (isLastScene) {
      playUiSfx(resolveSfxPath('unlock', assetRegistry), 'sfx');
      completeCurrentChapter();
      return;
    }

    const nextIndex = currentSceneIndex + 1;
    const nextScene = activeChapter.scenes[nextIndex];
    if (!nextScene || !stageRef.current || !config) return;

    setIsTransitioning(true);
    playUiSfx(resolveSfxPath('transition', assetRegistry), 'sfx');
    const stage = stageRef.current;
    const camera = cameraRef.current;
    const durationMs = scene.transition?.durationMs ?? 550;

    try {
      await stage.playCharacterExit(240);
      await stage.fadeOut(durationMs);
      loadedSceneIdRef.current = nextScene.id;
      await stage.loadScene(nextScene, config, assetRegistry);

      const firstDlg = nextScene.dialogues[0];
      stage.updateSpeakerHighlight(firstDlg?.speakerId ?? null, true);

      const layers = stage.getLayers();
      if (layers && camera) {
        camera.applyEffect(
          layers.root,
          firstDlg?.cameraEffect ?? { preset: 'wide-shot' },
          stage.getViewportSize()
        );
      }

      setSceneIndex(nextIndex);
      await stage.fadeIn(durationMs);
    } finally {
      setIsTransitioning(false);
    }
  }, [
    activeChapter,
    scene,
    isTransitioning,
    isLastScene,
    currentSceneIndex,
    config,
    assetRegistry,
    completeCurrentChapter,
    setIsTransitioning,
    setSceneIndex,
  ]);

  const handleNext = useCallback(() => {
    unlockAudio();
    if (!dialogue || !scene || isTransitioning || isChapterComplete) return;
    if (advanceLockRef.current) return;

    advanceLockRef.current = true;
    window.setTimeout(() => {
      advanceLockRef.current = false;
    }, 160);

    playUiSfx(resolveSfxPath('dialogue', assetRegistry), 'ui');

    if (!isTypingComplete) {
      setRevealedCount(dialogue.text.length);
      return;
    }

    if (!isLastDialogue) {
      setDialogueIndex(currentDialogueIndex + 1);
      return;
    }

    void transitionToNextScene();
  }, [
    dialogue,
    scene,
    isTransitioning,
    isChapterComplete,
    isTypingComplete,
    isLastDialogue,
    currentDialogueIndex,
    assetRegistry,
    unlockAudio,
    setDialogueIndex,
    setRevealedCount,
    transitionToNextScene,
  ]);

  // Keyboard support: Space or Enter advances
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        if (
          document.activeElement instanceof HTMLButtonElement ||
          document.activeElement instanceof HTMLInputElement
        ) {
          return;
        }
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNext]);

  const nextButtonLabel = !isTypingComplete
    ? 'Reveal'
    : isLastDialogue
      ? isLastScene
        ? 'Finish'
        : 'Next Scene'
      : 'Next';

  const activeVoicePath = dialogue ? resolveDialogueVoicePath(dialogue, assetRegistry) : null;
  const isRomanticHighlight =
    dialogue?.soundEffect === 'romantic' ||
    scene?.id === 'ch03-scene-02' ||
    scene?.id === 'ch05-scene-02';
  const showChapterIntro =
    Boolean(activeChapter) &&
    currentSceneIndex === 0 &&
    currentDialogueIndex === 0 &&
    !isChapterComplete;

  return (
    <main
      className="relative h-[100dvh] w-screen overflow-hidden bg-[#0b0b12] select-none"
      onClick={() => {
        if (!isTypingComplete && dialogue && !isTransitioning && !isChapterComplete) {
          unlockAudio();
          setRevealedCount(dialogue.text.length);
        }
      }}
    >
      {/* Single PixiJS Canvas Host */}
      <div ref={canvasHostRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />

      {/* Warm romantic confession / ending atmosphere glow */}
      {isRomanticHighlight && (
        <div
          className="pointer-events-none absolute inset-0 z-10 bg-radial from-rose-300/12 via-transparent to-amber-900/15 transition-opacity duration-700"
          aria-hidden="true"
        />
      )}

      {/* Subtle cinematic letterbox framing */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-4 bg-gradient-to-b from-black/55 to-transparent sm:h-6"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-black/65 to-transparent sm:h-8"
        aria-hidden="true"
      />

      {/* Minimal Scene Title & Chapters Navigation */}
      {scene && (
        <header className="pointer-events-none absolute inset-x-4 top-4 z-20 flex items-center justify-between sm:inset-x-7 sm:top-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/35 px-3.5 py-1.5 backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-300/80" aria-hidden="true" />
            <span className="text-[11px] font-medium tracking-[0.14em] text-rose-100/90 uppercase sm:text-xs">
              {scene.title}
            </span>
          </div>

          <div
            className="pointer-events-auto flex items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <AudioSettingsControl
              hasVoiceForLine={Boolean(activeVoicePath)}
              onReplayVoice={() => audioEngine.replayLastVoice()}
            />
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                playUiSfx(resolveSfxPath('button', assetRegistry), 'ui');
                setScreen('chapter-selection');
              }}
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-black/40 px-3.5 py-1 text-[11px] font-medium tracking-wider text-rose-100/90 uppercase backdrop-blur-md transition-colors hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 sm:text-xs"
            >
              <BookOpen size={13} aria-hidden="true" />
              <span>Chapters</span>
            </button>
          </div>
        </header>
      )}

      {/* Subtle Chapter Opening Card on Chapter Start */}
      {showChapterIntro && activeChapter && (
        <div
          key={activeChapter.id}
          className="animate-bubble-enter pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4 sm:top-20"
          aria-hidden="true"
        >
          <div className="rounded-full border border-rose-200/20 bg-black/45 px-5 py-1.5 text-center backdrop-blur-md">
            <span className="text-[11px] font-medium tracking-[0.18em] text-rose-200/90 uppercase">
              Chapter {activeChapter.order} — {activeChapter.title}
            </span>
          </div>
        </div>
      )}

      {/* Accessible Dialogue Overlay */}
      {dialogue && !isChapterComplete && (
        <section
          className="pointer-events-none absolute inset-x-0 bottom-20 z-30 px-4 sm:bottom-24 sm:px-8"
          aria-label="Story dialogue"
        >
          <SpeechBubble
            dialogueId={dialogue.id}
            text={dialogue.text}
            speakerId={dialogue.speakerId}
            speaker={speakerDef}
            speakerXPercent={speakerXPercent}
            typingSpeedMs={dialogue.typingSpeedMs}
            revealedCount={revealedCount}
            setRevealedCount={setRevealedCount}
          />
        </section>
      )}

      {/* Romantic Next Button — Bottom-Right Corner */}
      {!isChapterComplete && dialogue && (
        <div
          className="absolute bottom-5 right-5 z-40 sm:bottom-7 sm:right-8"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleNext}
            disabled={isTransitioning}
            aria-label={nextButtonLabel}
            className="group inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-rose-200/45 bg-gradient-to-r from-[#f7d8dc]/95 via-[#fcebe8]/95 to-[#f5d5c8]/95 px-5 py-2.5 text-sm font-semibold tracking-wide text-[#3d2530] shadow-[0_10px_28px_-6px_rgba(244,175,180,0.45)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.03] hover:shadow-[0_14px_32px_-6px_rgba(244,175,180,0.65)] active:translate-y-0 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles
              size={15}
              className="text-rose-500 transition-transform duration-300 group-hover:rotate-12"
              aria-hidden="true"
            />
            <span>{nextButtonLabel}</span>
            <ArrowRight
              size={16}
              className="transition-transform duration-200 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </button>
        </div>
      )}

      {/* Scene / Chapter Completion Transition */}
      {isChapterComplete && (
        <div
          className="animate-bubble-enter absolute inset-0 z-50 flex items-center justify-center bg-black/55 px-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Chapter complete"
        >
          <div className="w-full max-w-md rounded-3xl border border-rose-200/25 bg-[#171320]/90 p-8 text-center shadow-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-300/90">
              {nextChapter ? 'Chapter Complete' : 'Our Little Universe — Fin'}
            </p>
            <h2
              className="mt-2 text-2xl font-medium text-[#f9f3ef]"
              style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
            >
              {activeChapter?.title ?? 'Chapter Complete'}
            </h2>
            <p className="mt-2 text-sm text-zinc-300/85">
              {nextChapter
                ? `Chapter ${nextChapter.order} is now unlocked.`
                : 'All available chapters completed. Thank you for sharing this story.'}
            </p>
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              {nextChapter && (
                <button
                  type="button"
                  onClick={() => startChapter(nextChapter.id)}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border border-rose-200/40 bg-rose-200/90 px-5 py-2.5 text-sm font-semibold text-[#3a222d] shadow-lg transition-all duration-200 hover:scale-[1.03] hover:bg-rose-100 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
                >
                  <span>Next Chapter</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={restartCurrentChapter}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.08] px-5 py-2.5 text-sm font-medium text-rose-50 transition-all duration-200 hover:bg-white/[0.14] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Replay</span>
              </button>
              <button
                type="button"
                onClick={() => setScreen('chapter-selection')}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-zinc-200 transition-all duration-200 hover:bg-white/[0.12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
              >
                <BookOpen size={15} aria-hidden="true" />
                <span>Chapters</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
