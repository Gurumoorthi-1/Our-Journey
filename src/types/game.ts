export type StageCharacterId = 'boy' | 'girl' | 'priya' | 'sreeja' | 'amma';
export type CharacterId = StageCharacterId | 'narrator';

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
  mobileFocalX?: number;
  mobileFocalY?: number;
}

export type MusicCategory =
  | 'menu'
  | 'romantic'
  | 'playful'
  | 'emotional'
  | 'cinematic'
  | 'school-breeze'
  | 'classroom-banter'
  | 'first-spark'
  | 'corridor-tension'
  | 'lockdown-rain'
  | 'quiet-longing'
  | 'unspoken-ache'
  | 'reunion-spark'
  | 'college-warmth'
  | 'playful-jealousy'
  | 'midnight-promise'
  | 'amma-blessing'
  | 'forever-finale';

export type AmbientCategory = 'campus-breeze' | 'gentle-rain' | 'night-breeze';

export type SfxEvent = 'dialogue' | 'button' | 'transition' | 'unlock' | 'romantic';

export interface AudioRegistry {
  music: Record<MusicCategory, string>;
  ambient?: Record<AmbientCategory, string>;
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
  | 'wide-shot'
  | 'medium-shot'
  | 'two-shot'
  | 'boy-close-up'
  | 'girl-close-up'
  | 'character-close-up'
  | 'slow-zoom'
  | 'slow-zoom-in'
  | 'slow-zoom-out'
  | 'pan'
  | 'pan-left'
  | 'pan-right'
  | 'memory-shot'
  | 'static-shot'
  | 'fade'
  | 'custom';

export interface CameraEffect {
  preset: CameraPreset;
  targetCharacterId?: StageCharacterId;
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
  ambientCategory?: AmbientCategory;
  ambientVolume?: number;
  crossfadeMs?: number;
}

export interface SceneTransition {
  type: 'fade' | 'crossfade' | 'none';
  durationMs: number;
}

export type RelationshipTone = 'playful' | 'caring' | 'romantic';

export interface RelationshipStats {
  playful: number;
  caring: number;
  romantic: number;
}

export interface DialogueChoiceEffect {
  playful?: number;
  caring?: number;
  romantic?: number;
  unlockMemoryId?: string;
}

export interface DialogueChoice {
  id: string;
  label: string;
  tone: RelationshipTone;
  nextDialogueId: string;
  effects?: DialogueChoiceEffect;
}

export type BackgroundMood =
  | 'default'
  | 'warm-golden'
  | 'cool-tense'
  | 'cool-muted'
  | 'rainy-melancholy'
  | 'twilight-hope'
  | 'blue-hour'
  | 'cool-melancholy'
  | 'starlit-romantic'
  | 'lavender-dream';

export interface DialogueVariant {
  tone?: RelationshipTone;
  minScore?: Partial<RelationshipStats> & { total?: number };
  text: string;
  expression?: CharacterExpression;
  romanticHighlight?: boolean;
  backgroundId?: string;
  backgroundFadeMs?: number;
  backgroundMood?: BackgroundMood;
  musicCategory?: MusicCategory;
  musicVolume?: number;
  musicFadeMs?: number;
}

export interface EndingRoute {
  endingId: string;
  tone: RelationshipTone;
  startDialogueId: string;
  title: string;
  subtitle: string;
  badge: string;
  summary: string;
  backgroundId?: string;
  backgroundMood?: BackgroundMood;
  musicCategory?: MusicCategory;
  romanticHighlight?: boolean;
  unlockMemoryId?: string;
}

export type MemoryMood = 'playful' | 'caring' | 'romantic' | 'milestone';

export interface MemoryEntry {
  id: string;
  title: string;
  chapterId: string;
  sceneId: string;
  imageId?: string;
  imagePath?: string;
  caption: string;
  unlockHint: string;
  mood: MemoryMood;
  endingId?: string;
}

export interface Dialogue {
  id: string;
  speakerId: CharacterId;
  speakerLabel?: string;
  text: string;
  expression?: CharacterExpression;
  characterExpressions?: Partial<Record<StageCharacterId, CharacterExpression>>;
  pose?: CharacterPose;
  voiceAudio?: string;
  soundEffect?: string;
  backgroundId?: string;
  backgroundFadeMs?: number;
  backgroundMood?: BackgroundMood;
  music?: string;
  musicCategory?: MusicCategory;
  musicVolume?: number;
  musicFadeMs?: number;
  stopMusic?: boolean;
  ambient?: string;
  ambientCategory?: AmbientCategory;
  ambientVolume?: number;
  cameraEffect?: CameraEffect;
  romanticHighlight?: boolean;
  typingSpeedMs?: number;
  pauseDurationMs?: number;
  choices?: DialogueChoice[];
  nextDialogueId?: string;
  isSceneEnd?: boolean;
  selectEnding?: boolean;
  variants?: DialogueVariant[];
  unlockMemoryId?: string;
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
  backgroundMood?: BackgroundMood;
  mobileFocalX?: number;
  mobileFocalY?: number;
  characters: SceneCharacterPlacement[];
  audio?: AudioConfig;
  transition: SceneTransition;
  romanticHighlight?: boolean;
  unlockMemoryId?: string;
  endingRoutes?: EndingRoute[];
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
  storyId?: string;
  currentChapterId: string;
  currentSceneId: string;
  currentDialogueId?: string;
  currentDialogueIndex: number;
  unlockedChapterIds: string[];
  completedChapterIds: string[];
  selectedChoices?: Record<string, string>;
  relationshipStats?: RelationshipStats;
  unlockedMemoryIds?: string[];
  unlockedEndingIds?: string[];
  activeEndingId?: string | null;
  audioPreferences: AudioPreferences;
  updatedAt: number;
}
