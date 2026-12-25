import { Howl } from 'howler';
import type { CharacterDef, SceneData } from '../types/story';

const preloadedImages = new Set<string>();
const preloadedAudio = new Map<string, Howl>();

export function preloadImage(src?: string): void {
  if (!src || preloadedImages.has(src)) return;
  preloadedImages.add(src);
  const img = new Image();
  img.src = src;
}

export function preloadAudio(src?: string): void {
  if (!src || preloadedAudio.has(src)) return;
  const howl = new Howl({
    src: [src],
    preload: true,
    volume: 0,
    onloaderror: () => {
      preloadedAudio.delete(src);
    },
  });
  preloadedAudio.set(src, howl);
}

export function preloadScene(
  scene: SceneData | undefined,
  characters: Record<string, CharacterDef> | undefined
): void {
  if (!scene) return;

  preloadImage(scene.background);
  preloadAudio(scene.music);

  if (characters) {
    for (const sc of scene.characters ?? []) {
      const def = characters[sc.id];
      const exprKey = sc.expression ?? 'neutral';
      if (def?.expressions[exprKey]) {
        preloadImage(def.expressions[exprKey]);
      }
    }

    for (const line of scene.dialogues) {
      if (line.speaker && line.expression) {
        const def = characters[line.speaker];
        if (def?.expressions[line.expression]) {
          preloadImage(def.expressions[line.expression]);
        }
      }
      if (line.voice) {
        preloadAudio(line.voice);
      }
    }
  }
}
