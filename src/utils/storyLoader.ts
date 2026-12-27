import type {
  AssetRegistry,
  Chapter,
  CharacterId,
  CharacterPosition,
  Dialogue,
  GameConfig,
  MemoryEntry,
  Scene,
  SceneCharacterPlacement,
  SfxEvent,
} from '../types/game';

const chapterModules = import.meta.glob<Chapter>('../story-data/chapters/*.json');

export async function loadGameConfig(): Promise<GameConfig> {
  const mod = await import('../story-data/config.json');
  return mod.default as GameConfig;
}

export async function loadAssetRegistry(): Promise<AssetRegistry> {
  const mod = await import('../story-data/assets.json');
  return mod.default as AssetRegistry;
}

export async function loadMemories(): Promise<MemoryEntry[]> {
  try {
    const mod = await import('../story-data/memories.json');
    const data = mod.default as { memories?: MemoryEntry[] } | MemoryEntry[];
    if (Array.isArray(data)) return data;
    return Array.isArray(data?.memories) ? data.memories : [];
  } catch {
    return [];
  }
}

export function resolveMemoryImagePath(
  memory: MemoryEntry,
  registry?: AssetRegistry | null
): string {
  if (memory.imagePath) return memory.imagePath;
  if (memory.imageId && registry?.backgrounds[memory.imageId]?.path) {
    return registry.backgrounds[memory.imageId].path;
  }
  return registry?.fallbacks?.background ?? '';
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
  const lower = url.toLowerCase();
  if (
    lower.endsWith('.webp') ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.svg')
  ) {
    const img = new Image();
    img.src = url;
  }
}

export function isStageCharacterId(
  id: string | null | undefined
): id is Exclude<CharacterId, 'narrator'> {
  return Boolean(id && id !== 'narrator');
}

export function resolveBackgroundPathById(
  backgroundId?: string | null,
  registry?: AssetRegistry | null
): string | null {
  if (!backgroundId) return null;
  return registry?.backgrounds[backgroundId]?.path ?? null;
}

export function resolveBackgroundPath(scene: Scene, registry?: AssetRegistry | null): string {
  if (scene.backgroundId && registry?.backgrounds[scene.backgroundId]?.path) {
    return registry.backgrounds[scene.backgroundId].path;
  }
  if (scene.backgroundAssetPath) {
    return scene.backgroundAssetPath;
  }
  return registry?.fallbacks?.background ?? '';
}

export function resolveCharacterPlacement(
  placement: SceneCharacterPlacement,
  config: GameConfig | null
): Required<CharacterPosition> {
  const charDef = config?.characters[placement.characterId];
  const defPos = charDef?.defaultPosition;

  return {
    preset: placement.position?.preset ?? defPos?.preset ?? 'center',
    xPercent: placement.position?.xPercent ?? defPos?.xPercent ?? 50,
    yPercent: placement.position?.yPercent ?? defPos?.yPercent ?? 100,
    scale: placement.scale ?? placement.position?.scale ?? charDef?.scale ?? defPos?.scale ?? 1,
    flipX: placement.flipX ?? placement.position?.flipX ?? charDef?.flipX ?? defPos?.flipX ?? false,
  };
}

export function resolveCharacterSpritePath(
  config: GameConfig | null,
  characterId: Exclude<CharacterId, 'narrator'>,
  pose: string,
  expression: string,
  registry?: AssetRegistry | null
): string | null {
  const charDef = config?.characters[characterId];
  const registryMap = registry?.characters[characterId];

  const resolveFromKey = (key: string): string | null => {
    const mapped = charDef?.sprites[key];
    if (mapped) {
      if (mapped.startsWith('/') || mapped.startsWith('http')) {
        return mapped;
      }
      if (registryMap?.[mapped]) {
        return registryMap[mapped];
      }
    }
    if (registryMap?.[key]) {
      return registryMap[key];
    }
    return null;
  };

  const defaultExpr = charDef?.defaultExpression ?? 'neutral';
  const defaultPose = charDef?.defaultPose ?? 'standing';

  return (
    resolveFromKey(expression) ??
    resolveFromKey(`${pose}:${expression}`) ??
    resolveFromKey(`${defaultPose}:${expression}`) ??
    resolveFromKey(defaultExpr) ??
    resolveFromKey(`${defaultPose}:${defaultExpr}`) ??
    resolveFromKey('neutral') ??
    registry?.fallbacks?.character?.[characterId] ??
    null
  );
}

export function resolveCharacterFallbackPath(
  characterId: Exclude<CharacterId, 'narrator'>,
  registry?: AssetRegistry | null
): string | null {
  return (
    registry?.fallbacks?.character?.[characterId] ??
    registry?.characters[characterId]?.neutral ??
    null
  );
}

export function resolveSceneMusicPath(
  scene: Scene,
  registry?: AssetRegistry | null
): string | null {
  if (scene.audio?.music) return scene.audio.music;
  if (scene.audio?.musicCategory && registry?.audio?.music[scene.audio.musicCategory]) {
    return registry.audio.music[scene.audio.musicCategory];
  }
  return null;
}

export function resolveSceneAmbientPath(
  scene: Scene,
  registry?: AssetRegistry | null
): string | null {
  if (scene.audio?.ambient) return scene.audio.ambient;
  if (scene.audio?.ambientCategory && registry?.audio?.ambient?.[scene.audio.ambientCategory]) {
    return registry.audio.ambient[scene.audio.ambientCategory];
  }
  return null;
}

export function resolveDialogueMusicPath(
  dialogue: Dialogue,
  variantMusicCategory?: string | null,
  registry?: AssetRegistry | null
): string | null {
  if (variantMusicCategory && registry?.audio?.music) {
    const map = registry.audio.music as Record<string, string | undefined>;
    if (map[variantMusicCategory]) return map[variantMusicCategory] ?? null;
  }
  if (dialogue.music) return dialogue.music;
  if (dialogue.musicCategory && registry?.audio?.music[dialogue.musicCategory]) {
    return registry.audio.music[dialogue.musicCategory];
  }
  return null;
}

export function resolveDialogueAmbientPath(
  dialogue: Dialogue,
  registry?: AssetRegistry | null
): string | null {
  if (dialogue.ambient) return dialogue.ambient;
  if (dialogue.ambientCategory && registry?.audio?.ambient?.[dialogue.ambientCategory]) {
    return registry.audio.ambient[dialogue.ambientCategory];
  }
  return null;
}

export function resolveDialogueVoicePath(
  dialogue: Dialogue,
  registry?: AssetRegistry | null
): string | null {
  if (!dialogue.voiceAudio) return null;
  if (dialogue.voiceAudio.startsWith('/') || dialogue.voiceAudio.startsWith('http')) {
    return dialogue.voiceAudio;
  }
  if (dialogue.speakerId !== 'narrator') {
    return registry?.audio?.voices?.[dialogue.speakerId]?.[dialogue.voiceAudio] ?? null;
  }
  return null;
}

export function resolveSfxPath(event: SfxEvent, registry?: AssetRegistry | null): string | null {
  return registry?.audio?.sfx[event] ?? null;
}

export function preloadSceneAssets(
  scene: Scene,
  config?: GameConfig | null,
  registry?: AssetRegistry | null
): void {
  const bgPath = resolveBackgroundPath(scene, registry);
  if (bgPath) preloadImageUrl(bgPath);

  for (const route of scene.endingRoutes ?? []) {
    const endBg = resolveBackgroundPathById(route.backgroundId, registry);
    if (endBg) preloadImageUrl(endBg);
  }
  for (const dlg of scene.dialogues) {
    const dlgBg = resolveBackgroundPathById(dlg.backgroundId, registry);
    if (dlgBg) preloadImageUrl(dlgBg);
    for (const variant of dlg.variants ?? []) {
      const varBg = resolveBackgroundPathById(variant.backgroundId, registry);
      if (varBg) preloadImageUrl(varBg);
    }
  }

  if (config) {
    for (const placement of scene.characters) {
      if (placement.visible === false) continue;
      const charDef = config.characters[placement.characterId];
      const baseSprite = resolveCharacterSpritePath(
        config,
        placement.characterId,
        placement.pose ?? charDef.defaultPose,
        placement.expression ?? charDef.defaultExpression,
        registry
      );
      if (baseSprite) preloadImageUrl(baseSprite);
    }

    for (const dlg of scene.dialogues) {
      if (dlg.speakerId !== 'narrator') {
        const charDef = config.characters[dlg.speakerId];
        if (!charDef) continue;
        const pose = dlg.pose ?? charDef.defaultPose;
        const expr = dlg.expression ?? charDef.defaultExpression;
        const sprite = resolveCharacterSpritePath(config, dlg.speakerId, pose, expr, registry);
        if (sprite) preloadImageUrl(sprite);
      }
      if (dlg.characterExpressions) {
        for (const [charId, expr] of Object.entries(dlg.characterExpressions)) {
          if (!expr) continue;
          const typedId = charId as Exclude<CharacterId, 'narrator'>;
          const charDef = config.characters[typedId];
          if (!charDef) continue;
          const sprite = resolveCharacterSpritePath(
            config,
            typedId,
            charDef.defaultPose,
            expr,
            registry
          );
          if (sprite) preloadImageUrl(sprite);
        }
      }
    }
  }
}
