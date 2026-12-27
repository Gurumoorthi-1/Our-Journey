import { create } from 'zustand';
import { audioEngine } from '../audio/audioEngine';
import { DEFAULT_AUDIO_PREFERENCES, SAVE_SCHEMA_VERSION, STORY_ID } from '../config/constants';
import { resetProgress, saveAudioPreferences, saveProgress } from '../storage/progressStorage';
import type {
  AssetRegistry,
  AudioPreferences,
  Chapter,
  CharacterId,
  Dialogue,
  DialogueChoice,
  EndingRoute,
  GameConfig,
  GameProgress,
  MemoryEntry,
  RelationshipStats,
  RelationshipTone,
  Scene,
} from '../types/game';
import {
  cloneEmptyRelationshipStats,
  computeRelationshipStats,
  findDialogueIndexById,
  resolveChoiceTarget,
  resolveDialogueVariant,
  stripChapterChoices,
} from '../utils/storyEngine';
import {
  resolveDialogueAmbientPath,
  resolveDialogueMusicPath,
  resolveSceneAmbientPath,
  resolveSceneMusicPath,
} from '../utils/storyLoader';

export type GameScreen = 'title' | 'chapter-selection' | 'memories' | 'game';
export type AsyncStatus = 'idle' | 'loading' | 'saving' | 'ready' | 'error';

export interface RelationshipFeedback {
  tone: RelationshipTone;
  delta: number;
  nonce: number;
}

export interface MemoryUnlockToast {
  memory: MemoryEntry;
  nonce: number;
}

export interface GameRuntimeState {
  currentScreen: GameScreen;
  config: GameConfig | null;
  assetRegistry: AssetRegistry | null;
  chapters: Chapter[];
  memories: MemoryEntry[];
  activeChapter: Chapter | null;
  currentChapterId: string | null;
  currentSceneIndex: number;
  currentSceneId: string | null;
  currentDialogueIndex: number;
  currentDialogueId: string | null;
  activeSpeakerId: CharacterId | null;
  isTransitioning: boolean;
  isChapterComplete: boolean;
  hasSavedProgress: boolean;
  unlockedChapterIds: string[];
  completedChapterIds: string[];
  selectedChoices: Record<string, string>;
  relationshipStats: RelationshipStats;
  unlockedMemoryIds: string[];
  unlockedEndingIds: string[];
  activeEndingId: string | null;
  lastRelationshipFeedback: RelationshipFeedback | null;
  lastMemoryToast: MemoryUnlockToast | null;
  audioUnlocked: boolean;
  audioPreferences: AudioPreferences;
  saveStatus: AsyncStatus;
  loadStatus: AsyncStatus;

  setScreen: (screen: GameScreen) => void;
  unlockAudio: () => void;
  initializeStory: (
    config: GameConfig,
    assetRegistry: AssetRegistry,
    chapters: Chapter[],
    memories: MemoryEntry[],
    progress: GameProgress,
    hadValidSave: boolean
  ) => void;
  continueStory: () => void;
  startChapter: (chapterId: string, options?: { resetBranchState?: boolean }) => void;
  setDialogueIndex: (index: number) => void;
  setSceneIndex: (index: number) => void;
  selectChoice: (choice: DialogueChoice) => boolean;
  activateEnding: (route: EndingRoute, startIndex: number) => void;
  unlockMemory: (memoryId?: string) => void;
  clearMemoryToast: () => void;
  clearRelationshipFeedback: () => void;
  completeCurrentChapter: () => void;
  restartCurrentChapter: () => void;
  restartAllProgress: () => Promise<void>;
  setActiveSpeakerId: (speakerId: CharacterId | null) => void;
  setIsTransitioning: (transitioning: boolean) => void;
  setChapterComplete: (complete: boolean) => void;
  setAudioPreferences: (prefs: Partial<AudioPreferences>) => void;
  setLoadStatus: (status: AsyncStatus) => void;
  setSaveStatus: (status: AsyncStatus) => void;
}

function persistState(state: GameRuntimeState): void {
  if (!state.currentChapterId || !state.currentSceneId) return;
  const payload: GameProgress = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    storyId: STORY_ID,
    currentChapterId: state.currentChapterId,
    currentSceneId: state.currentSceneId,
    currentDialogueId: state.currentDialogueId ?? undefined,
    currentDialogueIndex: state.currentDialogueIndex,
    unlockedChapterIds: state.unlockedChapterIds,
    completedChapterIds: state.completedChapterIds,
    selectedChoices: state.selectedChoices,
    relationshipStats: state.relationshipStats,
    unlockedMemoryIds: state.unlockedMemoryIds,
    unlockedEndingIds: state.unlockedEndingIds,
    activeEndingId: state.activeEndingId,
    audioPreferences: state.audioPreferences,
    updatedAt: Date.now(),
  };
  void saveProgress(payload);
}

let toastNonce = 1;

function addMemoryIfNew(
  unlockedMemoryIds: string[],
  memories: MemoryEntry[],
  memoryId?: string
): { nextIds: string[]; newlyUnlocked: MemoryEntry | null } {
  if (!memoryId || unlockedMemoryIds.includes(memoryId)) {
    return { nextIds: unlockedMemoryIds, newlyUnlocked: null };
  }
  const entry = memories.find((m) => m.id === memoryId) ?? null;
  if (!entry) {
    return { nextIds: unlockedMemoryIds, newlyUnlocked: null };
  }
  return { nextIds: [...unlockedMemoryIds, memoryId], newlyUnlocked: entry };
}

function triggerSceneAudioImmediately(
  scene: Scene | null,
  dialogue: Dialogue | null,
  stats: RelationshipStats,
  registry: AssetRegistry | null,
  fadeMs = 300
): void {
  if (!scene || !audioEngine.isUnlocked()) return;
  const variant = dialogue ? resolveDialogueVariant(dialogue, stats) : null;
  const dlgMusic = dialogue
    ? resolveDialogueMusicPath(dialogue, variant?.musicCategory, registry)
    : null;
  const sceneMusic = resolveSceneMusicPath(scene, registry);
  const targetVol = variant?.musicVolume ?? dialogue?.musicVolume ?? scene.audio?.musicVolume ?? 1;

  if (dialogue?.stopMusic) {
    audioEngine.stopMusic(fadeMs);
  } else {
    const musicPath = dlgMusic ?? sceneMusic;
    if (musicPath) {
      audioEngine.playMusic(musicPath, fadeMs, targetVol);
    }
  }

  const dlgAmbient = dialogue ? resolveDialogueAmbientPath(dialogue, registry) : null;
  const sceneAmbient = resolveSceneAmbientPath(scene, registry);
  const ambientPath = dlgAmbient ?? sceneAmbient;
  if (ambientPath) {
    audioEngine.playAmbient(
      ambientPath,
      Math.max(400, fadeMs),
      dialogue?.ambientVolume ?? scene.audio?.ambientVolume ?? 1
    );
  } else {
    audioEngine.stopAmbient(350);
  }
}

export const useGameStore = create<GameRuntimeState>((set, get) => ({
  currentScreen: 'title',
  config: null,
  assetRegistry: null,
  chapters: [],
  memories: [],
  activeChapter: null,
  currentChapterId: null,
  currentSceneIndex: 0,
  currentSceneId: null,
  currentDialogueIndex: 0,
  currentDialogueId: null,
  activeSpeakerId: null,
  isTransitioning: false,
  isChapterComplete: false,
  hasSavedProgress: false,
  unlockedChapterIds: ['chapter-01'],
  completedChapterIds: [],
  selectedChoices: {},
  relationshipStats: cloneEmptyRelationshipStats(),
  unlockedMemoryIds: [],
  unlockedEndingIds: [],
  activeEndingId: null,
  lastRelationshipFeedback: null,
  lastMemoryToast: null,
  audioUnlocked: false,
  audioPreferences: DEFAULT_AUDIO_PREFERENCES,
  saveStatus: 'idle',
  loadStatus: 'idle',

  setScreen: (screen) => set({ currentScreen: screen }),

  unlockAudio: () => {
    audioEngine.unlock();
    set({ audioUnlocked: true });
  },

  initializeStory: (config, assetRegistry, chapters, memories, progress, hadValidSave) => {
    const chapter = chapters.find((c) => c.id === progress.currentChapterId) ?? chapters[0] ?? null;
    const sceneIdx = Math.max(
      0,
      chapter?.scenes.findIndex((s) => s.id === progress.currentSceneId) ?? 0
    );
    const scene = chapter?.scenes[sceneIdx] ?? chapter?.scenes[0] ?? null;
    const matchedDlgIdx = findDialogueIndexById(scene, progress.currentDialogueId);
    const dlgIdx =
      matchedDlgIdx >= 0
        ? matchedDlgIdx
        : Math.min(
            Math.max(0, progress.currentDialogueIndex),
            Math.max(0, (scene?.dialogues.length ?? 1) - 1)
          );
    const dialogue = scene?.dialogues[dlgIdx] ?? null;
    const speaker = dialogue?.speakerId ?? null;
    const selectedChoices = progress.selectedChoices ?? {};
    const relationshipStats = computeRelationshipStats(chapters, selectedChoices);

    audioEngine.applyPreferences(progress.audioPreferences);

    set({
      config,
      assetRegistry,
      chapters,
      memories,
      activeChapter: chapter,
      currentChapterId: chapter?.id ?? null,
      currentSceneIndex: sceneIdx,
      currentSceneId: scene?.id ?? null,
      currentDialogueIndex: dlgIdx,
      currentDialogueId: dialogue?.id ?? null,
      activeSpeakerId: speaker,
      unlockedChapterIds: progress.unlockedChapterIds,
      completedChapterIds: progress.completedChapterIds,
      selectedChoices,
      relationshipStats,
      unlockedMemoryIds: progress.unlockedMemoryIds ?? [],
      unlockedEndingIds: progress.unlockedEndingIds ?? [],
      activeEndingId: progress.activeEndingId ?? null,
      lastRelationshipFeedback: null,
      lastMemoryToast: null,
      audioPreferences: progress.audioPreferences,
      hasSavedProgress: hadValidSave,
      isChapterComplete: false,
      isTransitioning: false,
      currentScreen: 'title',
    });
  },

  continueStory: () => {
    const state = get();
    const chapter =
      state.chapters.find((c) => c.id === state.currentChapterId) ?? state.chapters[0] ?? null;
    if (!chapter) return;

    const sceneIdx = Math.max(
      0,
      chapter.scenes.findIndex((s) => s.id === state.currentSceneId)
    );
    const scene = chapter.scenes[sceneIdx] ?? chapter.scenes[0] ?? null;
    const matchedDlgIdx = findDialogueIndexById(scene, state.currentDialogueId);
    const dlgIdx =
      matchedDlgIdx >= 0
        ? matchedDlgIdx
        : Math.min(
            Math.max(0, state.currentDialogueIndex),
            Math.max(0, (scene?.dialogues.length ?? 1) - 1)
          );
    const dialogue = scene?.dialogues[dlgIdx] ?? null;
    const speaker = dialogue?.speakerId ?? null;

    // Kick off scene BGM immediately on the user gesture (before PixiJS stage finishes mounting)
    triggerSceneAudioImmediately(
      scene,
      dialogue,
      state.relationshipStats,
      state.assetRegistry,
      300
    );

    set({
      activeChapter: chapter,
      currentChapterId: chapter.id,
      currentSceneIndex: sceneIdx,
      currentSceneId: scene?.id ?? null,
      currentDialogueIndex: dlgIdx,
      currentDialogueId: dialogue?.id ?? null,
      activeSpeakerId: speaker,
      isChapterComplete: false,
      isTransitioning: false,
      currentScreen: 'game',
    });
  },

  startChapter: (chapterId, options) => {
    const state = get();
    if (!state.unlockedChapterIds.includes(chapterId)) return;
    const chapter = state.chapters.find((c) => c.id === chapterId);
    if (!chapter) return;

    const shouldResetBranch = options?.resetBranchState ?? false;
    const nextChoices = shouldResetBranch
      ? stripChapterChoices(state.selectedChoices, chapter)
      : state.selectedChoices;
    const nextStats = computeRelationshipStats(state.chapters, nextChoices);
    const hasEndingRoutes = chapter.scenes.some((s) => Boolean(s.endingRoutes?.length));
    const nextActiveEndingId =
      shouldResetBranch && hasEndingRoutes ? null : hasEndingRoutes ? null : state.activeEndingId;

    const firstScene = chapter.scenes[0] ?? null;
    const firstDialogue = firstScene?.dialogues[0] ?? null;
    const firstSpeaker = firstDialogue?.speakerId ?? null;

    // Start the chapter's opening soundtrack immediately on button click (zero React/PixiJS delay)
    triggerSceneAudioImmediately(firstScene, firstDialogue, nextStats, state.assetRegistry, 300);

    set({
      activeChapter: chapter,
      currentChapterId: chapter.id,
      currentSceneIndex: 0,
      currentSceneId: firstScene?.id ?? null,
      currentDialogueIndex: 0,
      currentDialogueId: firstDialogue?.id ?? null,
      activeSpeakerId: firstSpeaker,
      selectedChoices: nextChoices,
      relationshipStats: nextStats,
      activeEndingId: nextActiveEndingId,
      lastRelationshipFeedback: null,
      isChapterComplete: false,
      isTransitioning: false,
      hasSavedProgress: true,
      currentScreen: 'game',
    });

    persistState(get());
  },

  setDialogueIndex: (index) => {
    set((state) => {
      const scene = state.activeChapter?.scenes[state.currentSceneIndex];
      const dialogue = scene?.dialogues[index] ?? null;
      const speaker = dialogue?.speakerId ?? null;
      return {
        currentDialogueIndex: index,
        currentDialogueId: dialogue?.id ?? null,
        activeSpeakerId: speaker,
        hasSavedProgress: true,
      };
    });
    persistState(get());
  },

  setSceneIndex: (index) => {
    set((state) => {
      const scene = state.activeChapter?.scenes[index] ?? null;
      const firstDialogue = scene?.dialogues[0] ?? null;
      const firstSpeaker = firstDialogue?.speakerId ?? null;
      return {
        currentSceneIndex: index,
        currentSceneId: scene?.id ?? null,
        currentDialogueIndex: 0,
        currentDialogueId: firstDialogue?.id ?? null,
        activeSpeakerId: firstSpeaker,
        isChapterComplete: false,
        hasSavedProgress: true,
      };
    });
    persistState(get());
  },

  selectChoice: (choice) => {
    const state = get();
    const scene = state.activeChapter?.scenes[state.currentSceneIndex] ?? null;
    const currentDialogue = scene?.dialogues[state.currentDialogueIndex] ?? null;
    if (!scene || !currentDialogue) return false;

    const target = resolveChoiceTarget(scene, choice);
    if (!target) return false;

    const nextChoices = {
      ...state.selectedChoices,
      [currentDialogue.id]: choice.id,
    };
    const nextStats = computeRelationshipStats(state.chapters, nextChoices);
    const { nextIds: nextMemories, newlyUnlocked } = addMemoryIfNew(
      state.unlockedMemoryIds,
      state.memories,
      choice.effects?.unlockMemoryId
    );

    const delta =
      (choice.effects?.playful ?? 0) +
      (choice.effects?.caring ?? 0) +
      (choice.effects?.romantic ?? 0);
    const feedback: RelationshipFeedback | null =
      delta > 0 ? { tone: choice.tone, delta, nonce: toastNonce++ } : null;

    set({
      selectedChoices: nextChoices,
      relationshipStats: nextStats,
      unlockedMemoryIds: nextMemories,
      lastRelationshipFeedback: feedback,
      lastMemoryToast: newlyUnlocked
        ? { memory: newlyUnlocked, nonce: toastNonce++ }
        : state.lastMemoryToast,
      currentDialogueIndex: target.index,
      currentDialogueId: target.dialogue.id,
      activeSpeakerId: target.dialogue.speakerId,
      hasSavedProgress: true,
    });

    persistState(get());
    return true;
  },

  activateEnding: (route, startIndex) => {
    set((state) => {
      const scene = state.activeChapter?.scenes[state.currentSceneIndex] ?? null;
      const dialogue = scene?.dialogues[startIndex] ?? null;
      const unlockedEndings = state.unlockedEndingIds.includes(route.endingId)
        ? state.unlockedEndingIds
        : [...state.unlockedEndingIds, route.endingId];
      const { nextIds: nextMemories, newlyUnlocked } = addMemoryIfNew(
        state.unlockedMemoryIds,
        state.memories,
        route.unlockMemoryId
      );

      return {
        activeEndingId: route.endingId,
        unlockedEndingIds: unlockedEndings,
        unlockedMemoryIds: nextMemories,
        lastMemoryToast: newlyUnlocked
          ? { memory: newlyUnlocked, nonce: toastNonce++ }
          : state.lastMemoryToast,
        currentDialogueIndex: startIndex,
        currentDialogueId: dialogue?.id ?? route.startDialogueId,
        activeSpeakerId: dialogue?.speakerId ?? null,
        hasSavedProgress: true,
      };
    });
    persistState(get());
  },

  unlockMemory: (memoryId) => {
    const state = get();
    const { nextIds, newlyUnlocked } = addMemoryIfNew(
      state.unlockedMemoryIds,
      state.memories,
      memoryId
    );
    if (!newlyUnlocked) return;
    set({
      unlockedMemoryIds: nextIds,
      lastMemoryToast: { memory: newlyUnlocked, nonce: toastNonce++ },
    });
    persistState(get());
  },

  clearMemoryToast: () => set({ lastMemoryToast: null }),
  clearRelationshipFeedback: () => set({ lastRelationshipFeedback: null }),

  completeCurrentChapter: () => {
    set((state) => {
      const currentId = state.currentChapterId;
      if (!currentId) return { isChapterComplete: true };

      const completed = Array.from(new Set([...state.completedChapterIds, currentId]));
      const unlocked = new Set(state.unlockedChapterIds);

      const currentIdx = state.chapters.findIndex((c) => c.id === currentId);
      const nextChapter = currentIdx >= 0 ? state.chapters[currentIdx + 1] : undefined;
      if (nextChapter) {
        unlocked.add(nextChapter.id);
      }

      return {
        completedChapterIds: completed,
        unlockedChapterIds: Array.from(unlocked),
        isChapterComplete: true,
        hasSavedProgress: true,
      };
    });
    persistState(get());
  },

  restartCurrentChapter: () => {
    const prev = get();
    const chapter = prev.activeChapter;
    const firstScene = chapter?.scenes[0] ?? null;
    const firstDialogue = firstScene?.dialogues[0] ?? null;
    const firstSpeaker = firstDialogue?.speakerId ?? null;
    const nextChoices = chapter
      ? stripChapterChoices(prev.selectedChoices, chapter)
      : prev.selectedChoices;
    const nextStats = computeRelationshipStats(prev.chapters, nextChoices);
    const hasEndingRoutes = Boolean(chapter?.scenes.some((s) => Boolean(s.endingRoutes?.length)));

    triggerSceneAudioImmediately(firstScene, firstDialogue, nextStats, prev.assetRegistry, 280);

    set({
      currentSceneIndex: 0,
      currentSceneId: firstScene?.id ?? null,
      currentDialogueIndex: 0,
      currentDialogueId: firstDialogue?.id ?? null,
      activeSpeakerId: firstSpeaker,
      selectedChoices: nextChoices,
      relationshipStats: nextStats,
      activeEndingId: hasEndingRoutes ? null : prev.activeEndingId,
      lastRelationshipFeedback: null,
      isChapterComplete: false,
      isTransitioning: false,
    });
    persistState(get());
  },

  restartAllProgress: async () => {
    await resetProgress();
    const state = get();
    const initialId = state.config?.initialChapterId ?? state.chapters[0]?.id ?? 'chapter-01';
    const firstChapter =
      state.chapters.find((c) => c.id === initialId) ?? state.chapters[0] ?? null;
    const firstScene = firstChapter?.scenes[0] ?? null;
    const firstDialogue = firstScene?.dialogues[0] ?? null;
    const firstSpeaker = firstDialogue?.speakerId ?? null;

    set({
      activeChapter: firstChapter,
      currentChapterId: firstChapter?.id ?? initialId,
      currentSceneIndex: 0,
      currentSceneId: firstScene?.id ?? null,
      currentDialogueIndex: 0,
      currentDialogueId: firstDialogue?.id ?? null,
      activeSpeakerId: firstSpeaker,
      unlockedChapterIds: [firstChapter?.id ?? initialId],
      completedChapterIds: [],
      selectedChoices: {},
      relationshipStats: cloneEmptyRelationshipStats(),
      unlockedMemoryIds: [],
      unlockedEndingIds: [],
      activeEndingId: null,
      lastRelationshipFeedback: null,
      lastMemoryToast: null,
      isChapterComplete: false,
      isTransitioning: false,
      hasSavedProgress: false,
    });
  },

  setActiveSpeakerId: (activeSpeakerId) => set({ activeSpeakerId }),
  setIsTransitioning: (isTransitioning) => set({ isTransitioning }),
  setChapterComplete: (isChapterComplete) => set({ isChapterComplete }),

  setAudioPreferences: (prefs) =>
    set((state) => {
      const updated = { ...state.audioPreferences, ...prefs };
      audioEngine.applyPreferences(updated);
      void saveAudioPreferences(updated);
      return { audioPreferences: updated };
    }),

  setLoadStatus: (loadStatus) => set({ loadStatus }),
  setSaveStatus: (saveStatus) => set({ saveStatus }),
}));
