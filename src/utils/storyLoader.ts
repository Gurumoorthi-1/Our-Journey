import type { Chapter, GameConfig, Scene } from '../types/game';

const chapterModules = import.meta.glob<Chapter>('../story-data/chapters/*.json');

export async function loadGameConfig(): Promise<GameConfig> {
  const mod = await import('../story-data/config.json');
  return mod.default as GameConfig;
}

export async function loadChapterByPath(relativePath: string): Promise<Chapter | null> {
  const key = `../story-data/${relativePath}`;
  const loader = chapterModules[key];
  if (!loader) return null;
  const mod = await loader();
  return (mod as unknown as { default?: Chapter }).default ?? mod;
}

export async function loadAllChapters(config: GameConfig): Promise<Chapter[]> {
  const sortedFiles = [...config.chapterFiles].sort((a, b) => a.order - b.order);
  const loaded = await Promise.all(sortedFiles.map((entry) => loadChapterByPath(entry.path)));
  return loaded.filter((ch): ch is Chapter => ch !== null);
}

const preloadedAssets = new Set<string>();

function preloadImageUrl(url: string): void {
  if (!url || preloadedAssets.has(url)) return;
  preloadedAssets.add(url);
  if (
    url.endsWith('.webp') ||
    url.endsWith('.png') ||
    url.endsWith('.jpg') ||
    url.endsWith('.jpeg') ||
    url.endsWith('.svg')
  ) {
    const img = new Image();
    img.src = url;
  }
}

export function resolveCharacterSpritePath(
  config: GameConfig | null,
  characterId: 'boy' | 'girl',
  pose: string,
  expression: string
): string | null {
  const charDef = config?.characters[characterId];
  if (!charDef) return null;
  const key = `${pose}:${expression}`;
  return (
    charDef.sprites[key] ??
    charDef.sprites[`${charDef.defaultPose}:${expression}`] ??
    charDef.sprites[`${pose}:${charDef.defaultExpression}`] ??
    charDef.sprites[`${charDef.defaultPose}:${charDef.defaultExpression}`] ??
    Object.values(charDef.sprites)[0] ??
    null
  );
}

export function preloadSceneAssets(scene: Scene, config?: GameConfig | null): void {
  preloadImageUrl(scene.backgroundAssetPath);

  if (config) {
    for (const placement of scene.characters) {
      const baseSprite = resolveCharacterSpritePath(
        config,
        placement.characterId,
        placement.pose,
        placement.expression
      );
      if (baseSprite) preloadImageUrl(baseSprite);
    }

    for (const dlg of scene.dialogues) {
      if (dlg.speakerId === 'boy' || dlg.speakerId === 'girl') {
        const pose = dlg.pose ?? config.characters[dlg.speakerId].defaultPose;
        const expr = dlg.expression ?? config.characters[dlg.speakerId].defaultExpression;
        const sprite = resolveCharacterSpritePath(config, dlg.speakerId, pose, expr);
        if (sprite) preloadImageUrl(sprite);
      }
    }
  }
}
