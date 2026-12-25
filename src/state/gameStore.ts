import { create } from 'zustand';
import { audioEngine } from '../audio/audioEngine';
import { DEFAULT_AUDIO_PREFERENCES, SAVE_SCHEMA_VERSION } from '../config/constants';
import { resetProgress, saveAudioPreferences, saveProgress } from '../storage/progressStorage';
import type {
  AssetRegistry,
  AudioPreferences,
  Chapter,
  CharacterId,
  GameConfig,
  GameProgress,
} from '../types/game';

export type GameScreen = 'title' | 'chapter-selection' | 'game';
export type AsyncStatus = 'idle' | 'loading' | 'saving' | 'ready' | 'error';

export interface GameRuntimeState {
  currentScreen: GameScreen;
  config: GameConfig | null;
  assetRegistry: AssetRegistry | null;
  chapters: Chapter[];
  activeChapter: Chapter | null;
  currentChapterId: string | null;
  currentSceneIndex: number;
  currentSceneId: string | null;
  currentDialogueIndex: number;
  activeSpeakerId: CharacterId | null;
  isTransitioning: boolean;
  isChapterComplete: boolean;
  hasSavedProgress: boolean;
  unlockedChapterIds: string[];
  completedChapterIds: string[];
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
    progress: GameProgress,
    hadValidSave: boolean
  ) => void;
  continueStory: () => void;
  startChapter: (chapterId: string) => void;
  setDialogueIndex: (index: number) => void;
  setSceneIndex: (index: number) => void;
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
    currentChapterId: state.currentChapterId,
    currentSceneId: state.currentSceneId,
    currentDialogueIndex: state.currentDialogueIndex,
    unlockedChapterIds: state.unlockedChapterIds,
    completedChapterIds: state.completedChapterIds,
    audioPreferences: state.audioPreferences,
    updatedAt: Date.now(),
  };
  void saveProgress(payload);
}

export const useGameStore = create<GameRuntimeState>((set, get) => ({
  currentScreen: 'title',
  config: null,
  assetRegistry: null,
  chapters: [],
  activeChapter: null,
  currentChapterId: null,
  currentSceneIndex: 0,
  currentSceneId: null,
  currentDialogueIndex: 0,
  activeSpeakerId: null,
  isTransitioning: false,
  isChapterComplete: false,
  hasSavedProgress: false,
  unlockedChapterIds: ['chapter-01'],
  completedChapterIds: [],
  audioUnlocked: false,
  audioPreferences: DEFAULT_AUDIO_PREFERENCES,
  saveStatus: 'idle',
  loadStatus: 'idle',

  setScreen: (screen) => set({ currentScreen: screen }),

  unlockAudio: () => {
    audioEngine.unlock();
    set({ audioUnlocked: true });
  },

  initializeStory: (config, assetRegistry, chapters, progress, hadValidSave) => {
    const chapter = chapters.find((c) => c.id === progress.currentChapterId) ?? chapters[0] ?? null;
    const sceneIdx = Math.max(
      0,
      chapter?.scenes.findIndex((s) => s.id === progress.currentSceneId) ?? 0
    );
    const scene = chapter?.scenes[sceneIdx] ?? chapter?.scenes[0] ?? null;
    const dlgIdx = Math.min(
      Math.max(0, progress.currentDialogueIndex),
      Math.max(0, (scene?.dialogues.length ?? 1) - 1)
    );
    const speaker = scene?.dialogues[dlgIdx]?.speakerId ?? null;

    audioEngine.applyPreferences(progress.audioPreferences);

    set({
      config,
      assetRegistry,
      chapters,
      activeChapter: chapter,
      currentChapterId: chapter?.id ?? null,
      currentSceneIndex: sceneIdx,
      currentSceneId: scene?.id ?? null,
      currentDialogueIndex: dlgIdx,
      activeSpeakerId: speaker,
      unlockedChapterIds: progress.unlockedChapterIds,
      completedChapterIds: progress.completedChapterIds,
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
    const dlgIdx = Math.min(
      Math.max(0, state.currentDialogueIndex),
      Math.max(0, (scene?.dialogues.length ?? 1) - 1)
    );
    const speaker = scene?.dialogues[dlgIdx]?.speakerId ?? null;

    set({
      activeChapter: chapter,
      currentChapterId: chapter.id,
      currentSceneIndex: sceneIdx,
      currentSceneId: scene?.id ?? null,
      currentDialogueIndex: dlgIdx,
      activeSpeakerId: speaker,
      isChapterComplete: false,
      isTransitioning: false,
      currentScreen: 'game',
    });
  },

  startChapter: (chapterId) => {
    const state = get();
    if (!state.unlockedChapterIds.includes(chapterId)) return;
    const chapter = state.chapters.find((c) => c.id === chapterId);
    if (!chapter) return;

    const firstScene = chapter.scenes[0] ?? null;
    const firstSpeaker = firstScene?.dialogues[0]?.speakerId ?? null;

    set({
      activeChapter: chapter,
      currentChapterId: chapter.id,
      currentSceneIndex: 0,
      currentSceneId: firstScene?.id ?? null,
      currentDialogueIndex: 0,
      activeSpeakerId: firstSpeaker,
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
      const speaker = scene?.dialogues[index]?.speakerId ?? null;
      return {
        currentDialogueIndex: index,
        activeSpeakerId: speaker,
        hasSavedProgress: true,
      };
    });
    persistState(get());
  },

  setSceneIndex: (index) => {
    set((state) => {
      const scene = state.activeChapter?.scenes[index] ?? null;
      const firstSpeaker = scene?.dialogues[0]?.speakerId ?? null;
      return {
        currentSceneIndex: index,
        currentSceneId: scene?.id ?? null,
        currentDialogueIndex: 0,
        activeSpeakerId: firstSpeaker,
        isChapterComplete: false,
        hasSavedProgress: true,
      };
    });
    persistState(get());
  },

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
    set((state) => {
      const firstScene = state.activeChapter?.scenes[0] ?? null;
      const firstSpeaker = firstScene?.dialogues[0]?.speakerId ?? null;
      return {
        currentSceneIndex: 0,
        currentSceneId: firstScene?.id ?? null,
        currentDialogueIndex: 0,
        activeSpeakerId: firstSpeaker,
        isChapterComplete: false,
        isTransitioning: false,
      };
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
    const firstSpeaker = firstScene?.dialogues[0]?.speakerId ?? null;

    set({
      activeChapter: firstChapter,
      currentChapterId: firstChapter?.id ?? initialId,
      currentSceneIndex: 0,
      currentSceneId: firstScene?.id ?? null,
      currentDialogueIndex: 0,
      activeSpeakerId: firstSpeaker,
      unlockedChapterIds: [firstChapter?.id ?? initialId],
      completedChapterIds: [],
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
