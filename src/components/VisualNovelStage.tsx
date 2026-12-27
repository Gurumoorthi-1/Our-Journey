import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  HeartHandshake,
  Images,
  RotateCcw,
  Smile,
  Sparkles,
} from 'lucide-react';
import { audioEngine, playUiSfx } from '../audio/audioEngine';
import { CameraController } from '../camera/cameraController';
import { prefersReducedMotion } from '../config/constants';
import { PixiStageManager } from '../engine/rendering/pixiStage';
import { useGameStore } from '../state/gameStore';
import type { DialogueChoice, RelationshipTone } from '../types/game';
import {
  getDominantTone,
  getTotalRelationshipScore,
  resolveActiveCameraEffect,
  resolveActiveSceneAudio,
  resolveActiveSceneBackground,
  resolveDialogueVariant,
  resolveNextDialogueStep,
} from '../utils/storyEngine';
import {
  preloadSceneAssets,
  resolveBackgroundPath,
  resolveBackgroundPathById,
  resolveCharacterPlacement,
  resolveDialogueAmbientPath,
  resolveDialogueMusicPath,
  resolveDialogueVoicePath,
  resolveSceneAmbientPath,
  resolveSceneMusicPath,
  resolveSfxPath,
} from '../utils/storyLoader';
import { AudioSettingsControl } from './AudioSettingsControl';
import { ChoicePanel } from './ChoicePanel';
import { SpeechBubble } from './SpeechBubble';

const TONE_LABELS: Record<RelationshipTone, { label: string; colorClass: string }> = {
  playful: { label: 'Playful', colorClass: 'border-amber-200/35 bg-amber-300/15 text-amber-200' },
  caring: { label: 'Caring', colorClass: 'border-sky-200/35 bg-sky-300/15 text-sky-200' },
  romantic: { label: 'Romantic', colorClass: 'border-rose-200/40 bg-rose-300/20 text-rose-200' },
};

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
  const relationshipStats = useGameStore((s) => s.relationshipStats);
  const activeEndingId = useGameStore((s) => s.activeEndingId);
  const unlockedEndingIds = useGameStore((s) => s.unlockedEndingIds);
  const lastRelationshipFeedback = useGameStore((s) => s.lastRelationshipFeedback);
  const lastMemoryToast = useGameStore((s) => s.lastMemoryToast);

  const unlockAudio = useGameStore((s) => s.unlockAudio);

  const setDialogueIndex = useGameStore((s) => s.setDialogueIndex);
  const setSceneIndex = useGameStore((s) => s.setSceneIndex);
  const selectChoice = useGameStore((s) => s.selectChoice);
  const activateEnding = useGameStore((s) => s.activateEnding);
  const unlockMemory = useGameStore((s) => s.unlockMemory);
  const clearMemoryToast = useGameStore((s) => s.clearMemoryToast);
  const clearRelationshipFeedback = useGameStore((s) => s.clearRelationshipFeedback);
  const setIsTransitioning = useGameStore((s) => s.setIsTransitioning);
  const completeCurrentChapter = useGameStore((s) => s.completeCurrentChapter);
  const restartCurrentChapter = useGameStore((s) => s.restartCurrentChapter);
  const startChapter = useGameStore((s) => s.startChapter);
  const setScreen = useGameStore((s) => s.setScreen);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<PixiStageManager | null>(null);
  const cameraRef = useRef<CameraController | null>(null);
  const loadedSceneIdRef = useRef<string | null>(null);
  const activeAudioSceneIdRef = useRef<string | null>(null);
  const activeEndingRouteIdRef = useRef<string | null>(null);
  const advanceLockRef = useRef(false);
  const [stageReady, setStageReady] = useState(false);

  const scene = activeChapter?.scenes[currentSceneIndex] ?? null;
  const dialogue = scene?.dialogues[currentDialogueIndex] ?? null;

  const resolvedVariant = useMemo(
    () =>
      dialogue
        ? resolveDialogueVariant(dialogue, relationshipStats)
        : { text: '', expression: undefined, romanticHighlight: false },
    [dialogue, relationshipStats]
  );

  const activeEndingRoute = useMemo(() => {
    if (!activeEndingId || !scene?.endingRoutes?.length) return null;
    return scene.endingRoutes.find((r) => r.endingId === activeEndingId) ?? null;
  }, [activeEndingId, scene]);

  const chapterEndingRoutes = useMemo(
    () => activeChapter?.scenes.flatMap((sc) => sc.endingRoutes ?? []) ?? [],
    [activeChapter]
  );

  const totalRelationshipScore = getTotalRelationshipScore(relationshipStats);
  const dominantTone = getDominantTone(relationshipStats);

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
          camera.recenter(layers.root, { width, height }, stage.getCharacterFocusMap());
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
      audioEngine.stopVoice();
      audioEngine.stopAmbient(550);
      stageRef.current = null;
      cameraRef.current = null;
      loadedSceneIdRef.current = null;
      activeAudioSceneIdRef.current = null;
      activeEndingRouteIdRef.current = null;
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

      // Pre-decode current scene cues + next scene + next chapter opening BEFORE awaiting stage assets
      const urlsToWarm: Array<string | null | undefined> = [
        resolveSceneMusicPath(scene, assetRegistry),
        resolveSceneAmbientPath(scene, assetRegistry),
      ];
      for (const dlg of scene.dialogues) {
        if (dlg.musicCategory && assetRegistry?.audio?.music[dlg.musicCategory]) {
          urlsToWarm.push(assetRegistry.audio.music[dlg.musicCategory]);
        }
        if (dlg.ambientCategory && assetRegistry?.audio?.ambient?.[dlg.ambientCategory]) {
          urlsToWarm.push(assetRegistry.audio.ambient[dlg.ambientCategory]);
        }
      }
      for (const route of scene.endingRoutes ?? []) {
        if (route.musicCategory && assetRegistry?.audio?.music[route.musicCategory]) {
          urlsToWarm.push(assetRegistry.audio.music[route.musicCategory]);
        }
      }
      const nextScene = activeChapter?.scenes[currentSceneIndex + 1];
      if (nextScene) {
        urlsToWarm.push(resolveSceneMusicPath(nextScene, assetRegistry));
        urlsToWarm.push(resolveSceneAmbientPath(nextScene, assetRegistry));
      } else if (activeChapter) {
        const chIdx = chapters.findIndex((c) => c.id === activeChapter.id);
        const upcomingChapterScene = chIdx >= 0 ? chapters[chIdx + 1]?.scenes[0] : undefined;
        if (upcomingChapterScene) {
          urlsToWarm.push(resolveSceneMusicPath(upcomingChapterScene, assetRegistry));
          urlsToWarm.push(resolveSceneAmbientPath(upcomingChapterScene, assetRegistry));
        }
      }
      audioEngine.warmTracks(urlsToWarm);

      const resumeState = useGameStore.getState();
      const resumeIdx = resumeState.currentDialogueIndex;
      const currentDlg = scene.dialogues[resumeIdx] ?? scene.dialogues[0];
      const currentStats = resumeState.relationshipStats;
      const resolvedBg = resolveActiveSceneBackground(
        scene,
        resumeIdx,
        currentStats,
        resumeState.activeEndingId
      );

      await stage.loadScene(scene, config, assetRegistry, resolvedBg);
      if (cancelled) return;
      loadedSceneIdRef.current = scene.id;
      if (currentDlg?.characterExpressions) {
        for (const [charId, expr] of Object.entries(currentDlg.characterExpressions)) {
          if (!expr) continue;
          const typedId = charId as Exclude<typeof currentDlg.speakerId, 'narrator'>;
          const charPlacement = scene.characters.find((c) => c.characterId === typedId);
          const charDef = config.characters[typedId];
          if (!charDef) continue;
          const pose = charPlacement?.pose ?? charDef.defaultPose;
          await stage.updateCharacterExpression(typedId, pose, expr, config, assetRegistry);
        }
      }
      if (currentDlg && currentDlg.speakerId !== 'narrator') {
        const charPlacement = scene.characters.find((c) => c.characterId === currentDlg.speakerId);
        const charDef = config.characters[currentDlg.speakerId];
        if (charDef) {
          const variant = resolveDialogueVariant(currentDlg, currentStats);
          const pose = currentDlg.pose ?? charPlacement?.pose ?? charDef.defaultPose;
          const expression =
            variant.expression ??
            currentDlg.expression ??
            charPlacement?.expression ??
            charDef.defaultExpression;
          await stage.updateCharacterExpression(
            currentDlg.speakerId,
            pose,
            expression,
            config,
            assetRegistry
          );
        }
      }
      stage.updateSpeakerHighlight(currentDlg?.speakerId ?? null, true);

      const layers = stage.getLayers();
      if (layers && camera) {
        const restoredEffect = resolveActiveCameraEffect(
          scene,
          resumeIdx,
          resumeState.activeEndingId
        );
        camera.applyEffect(
          layers.root,
          restoredEffect ?? { preset: 'wide-shot' },
          stage.getViewportSize(),
          {
            immediate: true,
            speakerId: currentDlg?.speakerId ?? null,
            characterFocusMap: stage.getCharacterFocusMap(),
          }
        );
      }

      preloadSceneAssets(scene, config, assetRegistry);
      if (nextScene) {
        preloadSceneAssets(nextScene, config, assetRegistry);
      }
    }

    mountScene();
    return () => {
      cancelled = true;
    };
  }, [stageReady, scene, config, assetRegistry, activeChapter, chapters, currentSceneIndex]);

  // Unlock scene and dialogue memories automatically when visited
  useEffect(() => {
    if (scene?.unlockMemoryId) {
      unlockMemory(scene.unlockMemoryId);
    }
  }, [scene?.id, scene?.unlockMemoryId, unlockMemory]);

  useEffect(() => {
    if (dialogue?.unlockMemoryId) {
      unlockMemory(dialogue.unlockMemoryId);
    }
  }, [dialogue?.id, dialogue?.unlockMemoryId, unlockMemory]);

  // Auto-dismiss transient relationship & memory unlock toasts
  useEffect(() => {
    if (!lastRelationshipFeedback) return;
    const timer = window.setTimeout(() => clearRelationshipFeedback(), 2300);
    return () => window.clearTimeout(timer);
  }, [lastRelationshipFeedback, clearRelationshipFeedback]);

  useEffect(() => {
    if (!lastMemoryToast) return;
    const timer = window.setTimeout(() => clearMemoryToast(), 3200);
    return () => window.clearTimeout(timer);
  }, [lastMemoryToast, clearMemoryToast]);

  // Dynamic scene, dialogue, variant, ambient & ending background music choreography
  useEffect(() => {
    if (!audioUnlocked || !scene) return;

    const isNewScene = activeAudioSceneIdRef.current !== scene.id;
    const endingId = activeEndingRoute?.endingId ?? null;
    const isEndingChanged = activeEndingRouteIdRef.current !== endingId;

    const endingMusic =
      activeEndingRoute?.musicCategory &&
      assetRegistry?.audio?.music[activeEndingRoute.musicCategory]
        ? assetRegistry.audio.music[activeEndingRoute.musicCategory]
        : null;
    const dialogueMusic = dialogue
      ? resolveDialogueMusicPath(dialogue, resolvedVariant.musicCategory, assetRegistry)
      : null;

    const fadeMs =
      resolvedVariant.musicFadeMs ?? dialogue?.musicFadeMs ?? scene.audio?.crossfadeMs ?? 650;
    const targetVolume =
      resolvedVariant.musicVolume ?? dialogue?.musicVolume ?? scene.audio?.musicVolume ?? 1;

    if (isNewScene) {
      activeAudioSceneIdRef.current = scene.id;
      activeEndingRouteIdRef.current = endingId;

      const resolvedAudio = resolveActiveSceneAudio(
        scene,
        currentDialogueIndex,
        relationshipStats,
        activeEndingId
      );
      const resolvedMusicPath =
        resolvedAudio.music ??
        (resolvedAudio.musicCategory
          ? (assetRegistry?.audio?.music[resolvedAudio.musicCategory] ?? null)
          : null);

      if (resolvedAudio.stopMusic) {
        audioEngine.stopMusic(resolvedAudio.fadeMs);
      } else if (resolvedMusicPath) {
        audioEngine.playMusic(resolvedMusicPath, resolvedAudio.fadeMs, resolvedAudio.musicVolume);
      }

      const resolvedAmbientPath =
        resolvedAudio.ambient ??
        (resolvedAudio.ambientCategory
          ? (assetRegistry?.audio?.ambient?.[resolvedAudio.ambientCategory] ?? null)
          : null);
      if (resolvedAmbientPath) {
        audioEngine.playAmbient(
          resolvedAmbientPath,
          Math.max(850, resolvedAudio.fadeMs),
          resolvedAudio.ambientVolume
        );
      } else {
        audioEngine.stopAmbient(750);
      }
      return;
    }

    if (dialogue?.stopMusic) {
      audioEngine.stopMusic(fadeMs);
    } else if (dialogueMusic) {
      audioEngine.playMusic(dialogueMusic, fadeMs, targetVolume);
    } else if (isEndingChanged && endingMusic) {
      audioEngine.playMusic(endingMusic, fadeMs, targetVolume);
    } else if (resolvedVariant.musicVolume !== undefined || dialogue?.musicVolume !== undefined) {
      audioEngine.setMusicVolumeMultiplier(targetVolume, fadeMs);
    }

    activeEndingRouteIdRef.current = endingId;

    if (dialogue) {
      const dialogueAmbient = resolveDialogueAmbientPath(dialogue, assetRegistry);
      if (dialogueAmbient) {
        audioEngine.playAmbient(
          dialogueAmbient,
          Math.max(850, fadeMs),
          dialogue.ambientVolume ?? scene.audio?.ambientVolume ?? 1
        );
      }
    }
  }, [
    audioUnlocked,
    scene,
    dialogue,
    currentDialogueIndex,
    relationshipStats,
    activeEndingId,
    resolvedVariant,
    assetRegistry,
    activeEndingRoute,
  ]);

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

  // Apply dialogue updates: expression, speaker highlight, dynamic background/mood, and camera preset
  useEffect(() => {
    if (!stageReady || !scene || !dialogue || !config || !stageRef.current) return;
    if (loadedSceneIdRef.current !== scene.id) return;

    const stage = stageRef.current;
    const camera = cameraRef.current;

    const resolvedBg = resolveActiveSceneBackground(
      scene,
      currentDialogueIndex,
      relationshipStats,
      activeEndingId
    );
    const nextBgPath =
      (resolvedBg.backgroundId
        ? resolveBackgroundPathById(resolvedBg.backgroundId, assetRegistry)
        : null) ??
      resolvedBg.backgroundAssetPath ??
      resolveBackgroundPath(scene, assetRegistry);
    if (nextBgPath) {
      const bgId = resolvedBg.backgroundId ?? scene.backgroundId;
      const bgMeta = bgId ? assetRegistry?.backgrounds[bgId] : undefined;
      void stage.crossfadeBackground(
        nextBgPath,
        resolvedBg.fadeMs,
        assetRegistry?.fallbacks?.background,
        {
          x: scene.mobileFocalX ?? bgMeta?.mobileFocalX,
          y: scene.mobileFocalY ?? bgMeta?.mobileFocalY,
        }
      );
    }
    stage.setMoodOverlay(resolvedBg.backgroundMood, Math.max(450, resolvedBg.fadeMs));

    if (dialogue.characterExpressions) {
      for (const [charId, expr] of Object.entries(dialogue.characterExpressions)) {
        if (!expr) continue;
        const typedId = charId as Exclude<typeof dialogue.speakerId, 'narrator'>;
        const charPlacement = scene.characters.find((c) => c.characterId === typedId);
        const charDef = config.characters[typedId];
        if (!charDef) continue;
        const pose = charPlacement?.pose ?? charDef.defaultPose;
        stage.updateCharacterExpression(typedId, pose, expr, config, assetRegistry);
      }
    }
    if (dialogue.speakerId !== 'narrator') {
      const charPlacement = scene.characters.find((c) => c.characterId === dialogue.speakerId);
      const charDef = config.characters[dialogue.speakerId];
      if (charDef) {
        const pose = dialogue.pose ?? charPlacement?.pose ?? charDef.defaultPose;
        const expression =
          resolvedVariant.expression ??
          dialogue.expression ??
          charPlacement?.expression ??
          charDef.defaultExpression;
        stage.updateCharacterExpression(
          dialogue.speakerId,
          pose,
          expression,
          config,
          assetRegistry
        );
      }
    }

    stage.updateSpeakerHighlight(dialogue.speakerId);

    const layers = stage.getLayers();
    if (layers && camera) {
      // Only animate camera when this dialogue specifies an explicit cameraEffect;
      // otherwise hold the existing shot for natural cinematic continuity.
      if (dialogue.cameraEffect) {
        camera.applyEffect(layers.root, dialogue.cameraEffect, stage.getViewportSize(), {
          speakerId: dialogue.speakerId,
          characterFocusMap: stage.getCharacterFocusMap(),
        });
      }
    }
  }, [
    stageReady,
    scene,
    dialogue,
    currentDialogueIndex,
    relationshipStats,
    activeEndingId,
    resolvedVariant,
    config,
    assetRegistry,
  ]);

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
    return revealedCount >= resolvedVariant.text.length;
  }, [dialogue, resolvedVariant.text.length, revealedCount]);

  const hasPendingChoices = Boolean(dialogue?.choices?.length) && isTypingComplete;

  useEffect(() => {
    if (!stageReady || !stageRef.current) return;
    stageRef.current.setChoicePresentation(
      hasPendingChoices && !isChapterComplete && !isTransitioning
    );
  }, [stageReady, hasPendingChoices, isChapterComplete, isTransitioning]);
  const isEndOfCurrentScene = Boolean(
    dialogue?.isSceneEnd ||
    (scene &&
      !dialogue?.choices?.length &&
      !dialogue?.nextDialogueId &&
      !dialogue?.selectEnding &&
      currentDialogueIndex >= scene.dialogues.length - 1)
  );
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

    // Start the next scene's music & ambient immediately as the transition begins (don't wait for fade/load)
    if (audioUnlocked) {
      const nextFadeMs = Math.min(nextScene.audio?.crossfadeMs ?? 500, 500);
      const nextFirstDlg = nextScene.dialogues[0];
      const nextMusicPath =
        (nextFirstDlg ? resolveDialogueMusicPath(nextFirstDlg, null, assetRegistry) : null) ??
        resolveSceneMusicPath(nextScene, assetRegistry);
      if (nextFirstDlg?.stopMusic) {
        audioEngine.stopMusic(nextFadeMs);
      } else if (nextMusicPath) {
        audioEngine.playMusic(
          nextMusicPath,
          nextFadeMs,
          nextFirstDlg?.musicVolume ?? nextScene.audio?.musicVolume ?? 1
        );
      }

      const nextAmbientPath =
        (nextFirstDlg ? resolveDialogueAmbientPath(nextFirstDlg, assetRegistry) : null) ??
        resolveSceneAmbientPath(nextScene, assetRegistry);
      if (nextAmbientPath) {
        audioEngine.playAmbient(
          nextAmbientPath,
          Math.max(450, nextFadeMs),
          nextFirstDlg?.ambientVolume ?? nextScene.audio?.ambientVolume ?? 1
        );
      } else {
        audioEngine.stopAmbient(450);
      }
      activeAudioSceneIdRef.current = nextScene.id;
    }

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
        // Snap camera immediately behind the black fadeOverlay so no previous-scene transform leaks in
        camera.applyEffect(
          layers.root,
          firstDlg?.cameraEffect ?? { preset: 'wide-shot' },
          stage.getViewportSize(),
          {
            immediate: true,
            speakerId: firstDlg?.speakerId ?? null,
            characterFocusMap: stage.getCharacterFocusMap(),
          }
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
    audioUnlocked,
    completeCurrentChapter,
    setIsTransitioning,
    setSceneIndex,
  ]);

  const handleChoiceSelect = useCallback(
    (choice: DialogueChoice) => {
      unlockAudio();
      if (isTransitioning || isChapterComplete) return;
      const sfxEvent = choice.tone === 'romantic' ? 'romantic' : 'dialogue';
      playUiSfx(resolveSfxPath(sfxEvent, assetRegistry), sfxEvent === 'romantic' ? 'sfx' : 'ui');
      selectChoice(choice);
    },
    [unlockAudio, isTransitioning, isChapterComplete, assetRegistry, selectChoice]
  );

  const handleNext = useCallback(() => {
    unlockAudio();
    if (!dialogue || !scene || isTransitioning || isChapterComplete) return;
    if (advanceLockRef.current) return;

    advanceLockRef.current = true;
    window.setTimeout(() => {
      advanceLockRef.current = false;
    }, 160);

    if (!isTypingComplete) {
      playUiSfx(resolveSfxPath('dialogue', assetRegistry), 'ui');
      setRevealedCount(resolvedVariant.text.length);
      return;
    }

    // Require player to pick a branching choice before advancing
    if (dialogue.choices?.length) {
      return;
    }

    playUiSfx(resolveSfxPath('dialogue', assetRegistry), 'ui');

    const step = resolveNextDialogueStep(scene, currentDialogueIndex, relationshipStats);
    if (step.type === 'ending') {
      if (step.route.romanticHighlight) {
        playUiSfx(resolveSfxPath('romantic', assetRegistry), 'sfx');
      }
      activateEnding(step.route, step.index);
      return;
    }

    if (step.type === 'dialogue') {
      setDialogueIndex(step.index);
      return;
    }

    void transitionToNextScene();
  }, [
    dialogue,
    scene,
    isTransitioning,
    isChapterComplete,
    isTypingComplete,
    resolvedVariant.text.length,
    currentDialogueIndex,
    relationshipStats,
    assetRegistry,
    unlockAudio,
    setDialogueIndex,
    activateEnding,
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
    : dialogue?.selectEnding
      ? 'Continue'
      : isEndOfCurrentScene
        ? isLastScene
          ? 'Finish'
          : 'Next Scene'
        : 'Next';

  const activeVoicePath = dialogue ? resolveDialogueVoicePath(dialogue, assetRegistry) : null;
  const isRomanticHighlight = Boolean(
    resolvedVariant.romanticHighlight ||
    activeEndingRoute?.romanticHighlight ||
    (scene?.romanticHighlight && !activeEndingRoute) ||
    dialogue?.soundEffect === 'romantic'
  );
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
          setRevealedCount(resolvedVariant.text.length);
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

      {/* Minimal Scene Title & Menu/Chapters Navigation */}
      {scene && (
        <header className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-center justify-between gap-2 sm:inset-x-7 sm:top-6 mobile-landscape:inset-x-[max(0.75rem,env(safe-area-inset-left))] mobile-landscape:top-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              aria-label="Back to Menu"
              onClick={(e) => {
                e.stopPropagation();
                unlockAudio();
                playUiSfx(resolveSfxPath('button', assetRegistry), 'ui');
                setScreen('title');
              }}
              className="pointer-events-auto inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-black/40 px-3 py-1 text-[11px] font-medium tracking-wider text-rose-100/90 uppercase backdrop-blur-md transition-colors hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 sm:px-3.5 sm:text-xs"
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span className="hidden sm:inline">Back</span>
            </button>
            <div
              title={scene.title}
              className="inline-flex min-w-0 max-w-[calc(100vw-15rem)] items-center gap-2 rounded-full border border-white/15 bg-black/35 px-3 py-1.5 backdrop-blur-md sm:max-w-[46vw] sm:px-3.5"
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-300/80"
                aria-hidden="true"
              />
              <span className="truncate text-[11px] font-medium tracking-[0.12em] text-rose-100/90 uppercase sm:text-xs sm:tracking-[0.14em]">
                {scene.title}
              </span>
            </div>
          </div>

          <div
            className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {totalRelationshipScore > 0 && (
              <div
                className={`hidden items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] backdrop-blur-md md:inline-flex ${TONE_LABELS[dominantTone].colorClass}`}
                aria-label={`Bond lean: ${TONE_LABELS[dominantTone].label}`}
              >
                {dominantTone === 'playful' && <Smile size={12} aria-hidden="true" />}
                {dominantTone === 'caring' && <HeartHandshake size={12} aria-hidden="true" />}
                {dominantTone === 'romantic' && <Sparkles size={12} aria-hidden="true" />}
                <span>{TONE_LABELS[dominantTone].label}</span>
              </div>
            )}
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
          className="animate-bubble-enter pointer-events-none absolute inset-x-0 top-14 z-20 flex justify-center px-3 sm:top-20 sm:px-4 mobile-landscape:top-11"
          aria-hidden="true"
        >
          <div className="max-w-[92vw] rounded-full border border-rose-200/20 bg-black/45 px-4 py-1 text-center backdrop-blur-md sm:max-w-xl sm:px-5 sm:py-1.5">
            <span className="block truncate text-[10px] font-medium tracking-[0.15em] text-rose-200/90 uppercase sm:text-[11px] sm:tracking-[0.18em]">
              Chapter {activeChapter.order} — {activeChapter.title}
            </span>
          </div>
        </div>
      )}

      {/* Subtle transient feedback pills for relationship shift & memory unlocks (offset below chapter intro) */}
      {(lastRelationshipFeedback || lastMemoryToast) && !isChapterComplete && (
        <div
          className={`pointer-events-none absolute inset-x-0 z-30 flex flex-col items-center gap-2 px-4 transition-all ${
            showChapterIntro ? 'top-24 sm:top-32' : 'top-14 sm:top-20'
          }`}
          aria-live="polite"
        >
          {lastRelationshipFeedback && (
            <div
              key={lastRelationshipFeedback.nonce}
              className={`animate-bubble-enter inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] shadow-lg backdrop-blur-md ${
                TONE_LABELS[lastRelationshipFeedback.tone].colorClass
              }`}
            >
              <Sparkles size={12} aria-hidden="true" />
              <span>
                {TONE_LABELS[lastRelationshipFeedback.tone].label} +{lastRelationshipFeedback.delta}
              </span>
            </div>
          )}

          {lastMemoryToast && (
            <div
              key={lastMemoryToast.nonce}
              className="animate-bubble-enter inline-flex items-center gap-2 rounded-full border border-rose-200/35 bg-[#1b1426]/90 px-4 py-1.5 text-xs text-rose-50 shadow-xl backdrop-blur-md"
            >
              <Images size={13} className="text-rose-300" aria-hidden="true" />
              <span>Memory Unlocked: {lastMemoryToast.memory.title}</span>
            </div>
          )}
        </div>
      )}

      {/* Accessible Dialogue Overlay & Optional Branching Choices (hidden during scene transitions) */}
      {dialogue && !isChapterComplete && !isTransitioning && (
        <section
          className={`pointer-events-none absolute inset-x-0 bottom-[max(4.15rem,calc(3.6rem+env(safe-area-inset-bottom)))] z-30 px-2.5 sm:bottom-24 sm:px-8 mobile-landscape:bottom-[max(0.55rem,env(safe-area-inset-bottom))] mobile-landscape:pl-[max(1rem,env(safe-area-inset-left))] ${
            hasPendingChoices
              ? 'mobile-landscape:pr-[max(1rem,env(safe-area-inset-right))]'
              : 'mobile-landscape:pr-[max(11.75rem,calc(11.25rem+env(safe-area-inset-right)))]'
          }`}
          aria-label="Story dialogue"
        >
          {hasPendingChoices && dialogue.choices && (
            <ChoicePanel
              choices={dialogue.choices}
              onSelect={handleChoiceSelect}
              disabled={isTransitioning}
            />
          )}
          <SpeechBubble
            dialogueId={dialogue.id}
            text={resolvedVariant.text}
            speakerId={dialogue.speakerId}
            speakerLabel={dialogue.speakerLabel}
            speaker={speakerDef}
            speakerXPercent={speakerXPercent}
            typingSpeedMs={dialogue.typingSpeedMs}
            revealedCount={revealedCount}
            setRevealedCount={setRevealedCount}
          />
        </section>
      )}

      {/* Romantic Next Button — Bottom-Right Corner (hidden while awaiting choice selection) */}
      {!isChapterComplete && dialogue && !hasPendingChoices && (
        <div
          className="absolute bottom-[max(0.85rem,env(safe-area-inset-bottom))] right-3.5 z-40 sm:bottom-7 sm:right-8 mobile-landscape:bottom-[max(0.55rem,env(safe-area-inset-bottom))] mobile-landscape:right-[max(0.75rem,env(safe-area-inset-right))]"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleNext}
            disabled={isTransitioning}
            aria-label={nextButtonLabel}
            className="group inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-rose-200/45 bg-gradient-to-r from-[#f7d8dc]/95 via-[#fcebe8]/95 to-[#f5d5c8]/95 px-5 py-2.5 text-sm font-semibold tracking-wide text-[#3d2530] shadow-[0_10px_28px_-6px_rgba(244,175,180,0.45)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.03] hover:shadow-[0_14px_32px_-6px_rgba(244,175,180,0.65)] active:translate-y-0 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 disabled:cursor-not-allowed disabled:opacity-50 mobile-landscape:min-h-[38px] mobile-landscape:px-4 mobile-landscape:py-1.5 mobile-landscape:text-xs"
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
          <div className="chapter-scroll w-full max-w-lg rounded-3xl border border-rose-200/25 bg-[#171320]/92 p-7 text-center shadow-2xl sm:p-8 mobile-landscape:max-h-[90dvh] mobile-landscape:overflow-y-auto mobile-landscape:p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-300/90">
              {nextChapter
                ? 'Chapter Complete'
                : activeEndingRoute
                  ? `${activeEndingRoute.badge} · ${config?.title ?? 'OUR JOURNEY'}`
                  : `${config?.title ?? 'OUR JOURNEY'} — Fin`}
            </p>
            <h2
              className="mt-2 text-2xl font-medium text-[#f9f3ef]"
              style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
            >
              {activeEndingRoute && !nextChapter
                ? activeEndingRoute.title
                : (activeChapter?.title ?? 'Chapter Complete')}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300/85">
              {nextChapter
                ? `Chapter ${nextChapter.order} is now unlocked.`
                : activeEndingRoute
                  ? activeEndingRoute.summary
                  : 'All available chapters completed. Thank you for sharing this story.'}
            </p>

            {/* Relationship tone breakdown */}
            {totalRelationshipScore > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {(['playful', 'caring', 'romantic'] as RelationshipTone[]).map((tone) => (
                  <span
                    key={tone}
                    className={`rounded-full border px-3 py-1 text-[11px] font-medium ${TONE_LABELS[tone].colorClass}`}
                  >
                    {TONE_LABELS[tone].label}: {relationshipStats[tone]}
                  </span>
                ))}
              </div>
            )}

            {/* Endings collection progress on finale */}
            {!nextChapter && chapterEndingRoutes.length > 0 && (
              <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-rose-200/80">
                  Endings Unlocked:{' '}
                  {chapterEndingRoutes.filter((r) => unlockedEndingIds.includes(r.endingId)).length}{' '}
                  / {chapterEndingRoutes.length}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                  {chapterEndingRoutes.map((route) => {
                    const unlocked = unlockedEndingIds.includes(route.endingId);
                    return (
                      <span
                        key={route.endingId}
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                          unlocked
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-white/[0.06] text-zinc-400'
                        }`}
                      >
                        {unlocked ? route.badge : 'Locked Ending'}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:justify-center">
              {nextChapter && (
                <button
                  type="button"
                  onClick={() => startChapter(nextChapter.id, { resetBranchState: false })}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border border-rose-200/40 bg-rose-200/90 px-5 py-2.5 text-sm font-semibold text-[#3a222d] shadow-lg transition-all duration-200 hover:scale-[1.03] hover:bg-rose-100 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
                >
                  <span>Next Chapter</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
              {!nextChapter && (
                <button
                  type="button"
                  onClick={() => setScreen('memories')}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border border-rose-200/40 bg-rose-200/90 px-5 py-2.5 text-sm font-semibold text-[#3a222d] shadow-lg transition-all duration-200 hover:scale-[1.03] hover:bg-rose-100 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
                >
                  <Images size={15} aria-hidden="true" />
                  <span>Memories</span>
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
