export type CharacterId = 'boy' | 'girl' | 'narrator';

export type CharacterPose = 'standing' | 'sitting' | 'leaning' | 'custom';

export type CharacterExpression =
  'neutral' | 'happy' | 'sad' | 'angry' | 'surprised' | 'shy' | 'smiling' | 'thoughtful' | 'custom';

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
  defaultPosition: CharacterPosition;
  scale?: number;
  flipX?: boolean;
  defaultPose: CharacterPose;
  defaultExpression: CharacterExpression;
  sprites: Record<string, string>;
  accentColor?: string;
  bubbleColor?: string;
}

export interface AssetEntry {
  id: string;
  path: string;
  label?: string;
}

export type MusicCategory = 'menu' | 'romantic' | 'playful' | 'emotional' | 'cinematic';

export type SfxEvent = 'dialogue' | 'button' | 'transition' | 'unlock' | 'romantic';

export interface AudioRegistry {
  music: Record<MusicCategory, string>;
  sfx: Record<SfxEvent, string>;
  voices?: Partial<Record<Exclude<CharacterId, 'narrator'>, Record<string, string>>>;
}

export interface AssetRegistry {
  version: string;
  backgrounds: Record<string, AssetEntry>;
  characters: Record<Exclude<CharacterId, 'narrator'>, Record<string, string>>;
  audio?: AudioRegistry;
  fallbacks?: {
    background?: string;
    character?: Partial<Record<Exclude<CharacterId, 'narrator'>, string>>;
  };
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
  musicCategory?: MusicCategory;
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
  position?: Partial<CharacterPosition>;
  scale?: number;
  flipX?: boolean;
  visible?: boolean;
  pose?: CharacterPose;
  expression?: CharacterExpression;
}

export interface Scene {
  id: string;
  title: string;
  backgroundId?: string;
  backgroundAssetPath?: string;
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
  assetsPath?: string;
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
