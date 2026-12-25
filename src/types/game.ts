export type CharacterId = 'boy' | 'girl' | 'narrator';

export type CharacterPose = 'standing' | 'sitting' | 'leaning' | 'custom';

export type CharacterExpression =
  'neutral' | 'happy' | 'smiling' | 'surprised' | 'thoughtful' | 'sad' | 'custom';

export interface CharacterPosition {
  preset?: 'left' | 'center' | 'right';
  xPercent: number;
  yPercent?: number;
  scale?: number;
  flipX?: boolean;
}

export interface Character {
  id: CharacterId;
  displayName: string;
  defaultPose: CharacterPose;
  defaultExpression: CharacterExpression;
  sprites: Record<string, string>;
  accentColor?: string;
  bubbleColor?: string;
}

export type CameraPreset =
  'wide-shot' | 'boy-close-up' | 'girl-close-up' | 'slow-zoom' | 'pan' | 'fade' | 'custom';

export interface CameraEffect {
  preset: CameraPreset;
  zoom?: number;
  panX?: number;
  panY?: number;
  durationSeconds?: number;
  ease?: string;
}

export interface AudioConfig {
  music?: string;
  musicVolume?: number;
  ambient?: string;
  ambientVolume?: number;
  crossfadeMs?: number;
}

export interface SceneTransition {
  type: 'fade' | 'crossfade' | 'none';
  durationMs: number;
}

export interface Dialogue {
  id: string;
  speakerId: CharacterId;
  text: string;
  expression?: CharacterExpression;
  pose?: CharacterPose;
  voiceAudio?: string;
  soundEffect?: string;
  cameraEffect?: CameraEffect;
  typingSpeedMs?: number;
  pauseDurationMs?: number;
}

export interface SceneCharacterPlacement {
  characterId: Exclude<CharacterId, 'narrator'>;
  position: CharacterPosition;
  pose: CharacterPose;
  expression: CharacterExpression;
}

export interface Scene {
  id: string;
  title: string;
  backgroundAssetPath: string;
  characters: SceneCharacterPlacement[];
  audio?: AudioConfig;
  transition: SceneTransition;
  dialogues: Dialogue[];
}

export interface Chapter {
  id: string;
  title: string;
  description: string;
  order: number;
  scenes: Scene[];
}

export interface GameConfig {
  title: string;
  subtitle: string;
  version: string;
  initialChapterId: string;
  characters: Record<Exclude<CharacterId, 'narrator'>, Character>;
  chapterFiles: Array<{
    id: string;
    order: number;
    path: string;
  }>;
}

export interface AudioPreferences {
  masterVolume: number;
  musicVolume: number;
  voiceVolume: number;
  ambientVolume: number;
  sfxVolume: number;
  muted: boolean;
}

export interface GameProgress {
  schemaVersion: number;
  currentChapterId: string;
  currentSceneId: string;
  currentDialogueIndex: number;
  unlockedChapterIds: string[];
  completedChapterIds: string[];
  audioPreferences: AudioPreferences;
  updatedAt: number;
}
