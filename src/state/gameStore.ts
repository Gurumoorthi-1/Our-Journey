import { create } from 'zustand';
import { DEFAULT_AUDIO_PREFERENCES } from '../config/constants';
import type { AudioPreferences, Chapter, CharacterId, GameConfig } from '../types/game';

export type GameScreen = 'title' | 'chapter-selection' | 'game';
export type AsyncStatus = 'idle' | 'loading' | 'saving' | 'ready' | 'error';

export interface GameRuntimeState {
  currentScreen: GameScreen;
  config: GameConfig | null;
  activeChapter: Chapter | null;
  currentChapterId: string | null;
  currentSceneIndex: number;
  currentSceneId: string | null;
  currentDialogueIndex: number;
  activeSpeakerId: CharacterId | null;
  isTransitioning: boolean;
  isChapterComplete: boolean;
  unlockedChapterIds: string[];
  completedChapterIds: string[];
  audioPreferences: AudioPreferences;
  saveStatus: AsyncStatus;
  loadStatus: AsyncStatus;

  setScreen: (screen: GameScreen) => void;
  setStoryData: (config: GameConfig, chapter: Chapter) => void;
  setDialogueIndex: (index: number) => void;
  setSceneIndex: (index: number) => void;
  setActiveSpeakerId: (speakerId: CharacterId | null) => void;
  setIsTransitioning: (transitioning: boolean) => void;
  setChapterComplete: (complete: boolean) => void;
  restartChapter: () => void;
  setAudioPreferences: (prefs: Partial<AudioPreferences>) => void;
  setLoadStatus: (status: AsyncStatus) => void;
  setSaveStatus: (status: AsyncStatus) => void;
}

export const useGameStore = create<GameRuntimeState>((set) => ({
  currentScreen: 'game',
  config: null,
  activeChapter: null,
  currentChapterId: null,
  currentSceneIndex: 0,
  currentSceneId: null,
  currentDialogueIndex: 0,
  activeSpeakerId: null,
  isTransitioning: false,
  isChapterComplete: false,
  unlockedChapterIds: ['chapter-01'],
  completedChapterIds: [],
  audioPreferences: DEFAULT_AUDIO_PREFERENCES,
  saveStatus: 'idle',
  loadStatus: 'idle',

  setScreen: (screen) => set({ currentScreen: screen }),

  setStoryData: (config, chapter) => {
    const firstScene = chapter.scenes[0] ?? null;
    const firstSpeaker = firstScene?.dialogues[0]?.speakerId ?? null;
    set({
      config,
      activeChapter: chapter,
      currentChapterId: chapter.id,
      currentSceneIndex: 0,
      currentSceneId: firstScene?.id ?? null,
      currentDialogueIndex: 0,
      activeSpeakerId: firstSpeaker,
      isChapterComplete: false,
      isTransitioning: false,
    });
  },

  setDialogueIndex: (index) =>
    set((state) => {
      const scene = state.activeChapter?.scenes[state.currentSceneIndex];
      const speaker = scene?.dialogues[index]?.speakerId ?? null;
      return {
        currentDialogueIndex: index,
        activeSpeakerId: speaker,
      };
    }),

  setSceneIndex: (index) =>
    set((state) => {
      const scene = state.activeChapter?.scenes[index] ?? null;
      const firstSpeaker = scene?.dialogues[0]?.speakerId ?? null;
      return {
        currentSceneIndex: index,
        currentSceneId: scene?.id ?? null,
        currentDialogueIndex: 0,
        activeSpeakerId: firstSpeaker,
        isChapterComplete: false,
      };
    }),

  setActiveSpeakerId: (activeSpeakerId) => set({ activeSpeakerId }),
  setIsTransitioning: (isTransitioning) => set({ isTransitioning }),
  setChapterComplete: (isChapterComplete) => set({ isChapterComplete }),

  restartChapter: () =>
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
    }),

  setAudioPreferences: (prefs) =>
    set((state) => ({
      audioPreferences: { ...state.audioPreferences, ...prefs },
    })),

  setLoadStatus: (loadStatus) => set({ loadStatus }),
  setSaveStatus: (saveStatus) => set({ saveStatus }),
}));
