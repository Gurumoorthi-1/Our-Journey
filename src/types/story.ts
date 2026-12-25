export interface CharacterDef {
  id: string;
  name: string;
  nameColor?: string;
  bubbleColor?: string;
  expressions: Record<string, string>;
}

export interface ChapterMeta {
  id: string;
  number: number;
  title: string;
  description?: string;
  thumbnail?: string;
  file: string;
}

export interface StoryManifest {
  title: string;
  subtitle?: string;
  titleBackground?: string;
  titleMusic?: string;
  typingSound?: string;
  characters: Record<string, CharacterDef>;
  chapters: ChapterMeta[];
}

export type CharacterPosition = 'left' | 'center' | 'right' | number;

export interface SceneCharacter {
  id: string;
  position: CharacterPosition;
  expression?: string;
  scale?: number;
}

export interface CameraInstruction {
  zoom?: number;
  panX?: number;
  panY?: number;
  focusSpeaker?: boolean;
  duration?: number;
}

export interface DialogueLine {
  id?: string;
  speaker: string | null;
  expression?: string;
  text: string;
  voice?: string;
  camera?: CameraInstruction;
  characters?: SceneCharacter[];
}

export interface SceneTransition {
  type?: 'fade';
  duration?: number;
}

export interface SceneData {
  id: string;
  title?: string;
  background: string;
  music?: string;
  musicVolume?: number;
  letterbox?: boolean;
  transition?: SceneTransition;
  characters?: SceneCharacter[];
  dialogues: DialogueLine[];
}

export interface ChapterData {
  id: string;
  title: string;
  scenes: SceneData[];
}
