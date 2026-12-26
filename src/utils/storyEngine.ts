import type {
  AssetRegistry,
  Chapter,
  Character,
  CharacterExpression,
  Dialogue,
  DialogueChoice,
  EndingRoute,
  MemoryEntry,
  RelationshipStats,
  RelationshipTone,
  Scene,
} from '../types/game';

export const EMPTY_RELATIONSHIP_STATS: RelationshipStats = {
  playful: 0,
  caring: 0,
  romantic: 0,
};

export function cloneEmptyRelationshipStats(): RelationshipStats {
  return { playful: 0, caring: 0, romantic: 0 };
}

export function getTotalRelationshipScore(stats: RelationshipStats): number {
  return stats.playful + stats.caring + stats.romantic;
}

/**
 * Resolves the dominant relationship tone from accumulated choice scores.
 * Tie-breaker order: romantic > caring > playful (consistent & deterministic).
 */
export function getDominantTone(stats: RelationshipStats): RelationshipTone {
  const max = Math.max(stats.playful, stats.caring, stats.romantic);
  if (stats.romantic === max) return 'romantic';
  if (stats.caring === max) return 'caring';
  return 'playful';
}

export function computeRelationshipStats(
  chapters: Chapter[],
  selectedChoices: Record<string, string>
): RelationshipStats {
  const totals: RelationshipStats = { playful: 0, caring: 0, romantic: 0 };

  for (const chapter of chapters) {
    for (const scene of chapter.scenes) {
      for (const dialogue of scene.dialogues) {
        if (!dialogue.choices?.length) continue;
        const pickedId = selectedChoices[dialogue.id];
        if (!pickedId) continue;
        const choice = dialogue.choices.find((c) => c.id === pickedId);
        if (!choice) continue;

        const effects = choice.effects;
        if (effects) {
          totals.playful += effects.playful ?? 0;
          totals.caring += effects.caring ?? 0;
          totals.romantic += effects.romantic ?? 0;
        }
      }
    }
  }

  return totals;
}

export function sanitizeSelectedChoices(
  rawChoices: unknown,
  chapters: Chapter[]
): Record<string, string> {
  if (!rawChoices || typeof rawChoices !== 'object') return {};
  const validChoicesByDialogue = new Map<string, Set<string>>();

  for (const chapter of chapters) {
    for (const scene of chapter.scenes) {
      for (const dialogue of scene.dialogues) {
        if (dialogue.choices?.length) {
          validChoicesByDialogue.set(dialogue.id, new Set(dialogue.choices.map((c) => c.id)));
        }
      }
    }
  }

  const sanitized: Record<string, string> = {};
  for (const [dlgId, choiceId] of Object.entries(rawChoices as Record<string, unknown>)) {
    if (typeof choiceId !== 'string') continue;
    const validSet = validChoicesByDialogue.get(dlgId);
    if (validSet?.has(choiceId)) {
      sanitized[dlgId] = choiceId;
    }
  }
  return sanitized;
}

export function getChapterChoiceDialogueIds(chapter: Chapter): Set<string> {
  const ids = new Set<string>();
  for (const scene of chapter.scenes) {
    for (const dialogue of scene.dialogues) {
      if (dialogue.choices?.length) {
        ids.add(dialogue.id);
      }
    }
  }
  return ids;
}

export function stripChapterChoices(
  selectedChoices: Record<string, string>,
  chapter: Chapter
): Record<string, string> {
  const chapterChoiceIds = getChapterChoiceDialogueIds(chapter);
  if (chapterChoiceIds.size === 0) return selectedChoices;
  const next: Record<string, string> = {};
  for (const [dlgId, choiceId] of Object.entries(selectedChoices)) {
    if (!chapterChoiceIds.has(dlgId)) {
      next[dlgId] = choiceId;
    }
  }
  return next;
}

export function findDialogueIndexById(scene: Scene | null, dialogueId?: string | null): number {
  if (!scene || !dialogueId) return -1;
  return scene.dialogues.findIndex((d) => d.id === dialogueId);
}

export function resolveDialogueVariant(
  dialogue: Dialogue,
  stats: RelationshipStats
): {
  text: string;
  expression?: CharacterExpression;
  romanticHighlight: boolean;
  musicCategory?: Dialogue['musicCategory'];
  musicVolume?: number;
  musicFadeMs?: number;
} {
  const baseHighlight = Boolean(dialogue.romanticHighlight || dialogue.soundEffect === 'romantic');
  if (!dialogue.variants?.length) {
    return {
      text: dialogue.text,
      expression: dialogue.expression,
      romanticHighlight: baseHighlight,
    };
  }

  const dominant = getDominantTone(stats);
  const total = getTotalRelationshipScore(stats);

  for (const variant of dialogue.variants) {
    if (variant.tone && variant.tone !== dominant) continue;
    if (variant.minScore) {
      if (variant.minScore.playful !== undefined && stats.playful < variant.minScore.playful) {
        continue;
      }
      if (variant.minScore.caring !== undefined && stats.caring < variant.minScore.caring) {
        continue;
      }
      if (variant.minScore.romantic !== undefined && stats.romantic < variant.minScore.romantic) {
        continue;
      }
      if (variant.minScore.total !== undefined && total < variant.minScore.total) {
        continue;
      }
    }
    return {
      text: variant.text,
      expression: variant.expression ?? dialogue.expression,
      romanticHighlight: variant.romanticHighlight ?? baseHighlight,
      musicCategory: variant.musicCategory,
      musicVolume: variant.musicVolume,
      musicFadeMs: variant.musicFadeMs,
    };
  }

  return {
    text: dialogue.text,
    expression: dialogue.expression,
    romanticHighlight: baseHighlight,
  };
}

export function selectEndingRoute(scene: Scene, stats: RelationshipStats): EndingRoute | null {
  const routes = scene.endingRoutes;
  if (!routes || routes.length === 0) return null;
  const dominant = getDominantTone(stats);
  return routes.find((r) => r.tone === dominant) ?? routes[0];
}

export function resolveChoiceTarget(
  scene: Scene,
  choice: DialogueChoice
): { index: number; dialogue: Dialogue } | null {
  const idx = findDialogueIndexById(scene, choice.nextDialogueId);
  if (idx < 0) return null;
  return { index: idx, dialogue: scene.dialogues[idx] };
}

export type NextDialogueStep =
  | { type: 'dialogue'; index: number; dialogue: Dialogue }
  | { type: 'ending'; route: EndingRoute; index: number; dialogue: Dialogue }
  | { type: 'end-of-scene' };

export function resolveNextDialogueStep(
  scene: Scene,
  currentIndex: number,
  stats: RelationshipStats
): NextDialogueStep {
  const current = scene.dialogues[currentIndex];
  if (!current) return { type: 'end-of-scene' };

  if (current.isSceneEnd) {
    return { type: 'end-of-scene' };
  }

  if (current.selectEnding && scene.endingRoutes?.length) {
    const route = selectEndingRoute(scene, stats);
    if (route) {
      const targetIdx = findDialogueIndexById(scene, route.startDialogueId);
      if (targetIdx >= 0) {
        return {
          type: 'ending',
          route,
          index: targetIdx,
          dialogue: scene.dialogues[targetIdx],
        };
      }
    }
  }

  if (current.nextDialogueId) {
    const targetIdx = findDialogueIndexById(scene, current.nextDialogueId);
    if (targetIdx >= 0) {
      return {
        type: 'dialogue',
        index: targetIdx,
        dialogue: scene.dialogues[targetIdx],
      };
    }
  }

  const nextIdx = currentIndex + 1;
  if (nextIdx < scene.dialogues.length) {
    return {
      type: 'dialogue',
      index: nextIdx,
      dialogue: scene.dialogues[nextIdx],
    };
  }

  return { type: 'end-of-scene' };
}

export function collectAllEndingRoutes(chapters: Chapter[]): EndingRoute[] {
  const routes: EndingRoute[] = [];
  for (const chapter of chapters) {
    for (const scene of chapter.scenes) {
      if (scene.endingRoutes?.length) {
        routes.push(...scene.endingRoutes);
      }
    }
  }
  return routes;
}

export function collectValidMemoryIds(memories: MemoryEntry[]): Set<string> {
  return new Set(memories.map((m) => m.id));
}

export function collectValidEndingIds(chapters: Chapter[]): Set<string> {
  return new Set(collectAllEndingRoutes(chapters).map((r) => r.endingId));
}

export function validateStoryGraph(
  chapters: Chapter[],
  memories: MemoryEntry[],
  assets: AssetRegistry
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  const chapterIds = new Set<string>();
  const sceneIds = new Set<string>();
  const dialogueIds = new Set<string>();
  const choiceIds = new Set<string>();
  const endingIds = new Set<string>();
  const memoryIds = new Set<string>();
  const chapterSceneMap = new Map<string, Set<string>>();

  for (const memory of memories) {
    if (memoryIds.has(memory.id)) {
      errors.push(`Duplicate memory ID: ${memory.id}`);
    }
    memoryIds.add(memory.id);
    if (!memory.imagePath && (!memory.imageId || !assets.backgrounds[memory.imageId])) {
      errors.push(`Memory "${memory.id}" references invalid imageId "${memory.imageId ?? ''}"`);
    }
  }

  for (const chapter of chapters) {
    if (chapterIds.has(chapter.id)) {
      errors.push(`Duplicate chapter ID: ${chapter.id}`);
    }
    chapterIds.add(chapter.id);
    const chScenes = new Set<string>();
    chapterSceneMap.set(chapter.id, chScenes);

    for (const scene of chapter.scenes) {
      if (sceneIds.has(scene.id)) {
        errors.push(`Duplicate scene ID: ${scene.id}`);
      }
      sceneIds.add(scene.id);
      chScenes.add(scene.id);

      if (scene.backgroundId && !assets.backgrounds[scene.backgroundId]) {
        errors.push(`Scene "${scene.id}" references unknown backgroundId "${scene.backgroundId}"`);
      }
      if (scene.unlockMemoryId && !memoryIds.has(scene.unlockMemoryId)) {
        errors.push(
          `Scene "${scene.id}" references unknown unlockMemoryId "${scene.unlockMemoryId}"`
        );
      }
      if (scene.audio?.musicCategory && !assets.audio?.music[scene.audio.musicCategory]) {
        errors.push(
          `Scene "${scene.id}" references unknown musicCategory "${scene.audio.musicCategory}"`
        );
      }
      if (scene.audio?.ambientCategory && !assets.audio?.ambient?.[scene.audio.ambientCategory]) {
        errors.push(
          `Scene "${scene.id}" references unknown ambientCategory "${scene.audio.ambientCategory}"`
        );
      }

      const localIndexById = new Map<string, number>();
      for (let i = 0; i < scene.dialogues.length; i++) {
        const dlg = scene.dialogues[i];
        if (dialogueIds.has(dlg.id)) {
          errors.push(`Duplicate dialogue ID: ${dlg.id}`);
        }
        dialogueIds.add(dlg.id);
        localIndexById.set(dlg.id, i);
      }

      const localEndingIds = new Set<string>();
      for (const route of scene.endingRoutes ?? []) {
        if (endingIds.has(route.endingId)) {
          errors.push(`Duplicate ending ID: ${route.endingId}`);
        }
        endingIds.add(route.endingId);
        localEndingIds.add(route.endingId);
        if (!localIndexById.has(route.startDialogueId)) {
          errors.push(
            `Ending "${route.endingId}" startDialogueId "${route.startDialogueId}" not found in "${scene.id}"`
          );
        }
        if (route.unlockMemoryId && !memoryIds.has(route.unlockMemoryId)) {
          errors.push(
            `Ending "${route.endingId}" references unknown unlockMemoryId "${route.unlockMemoryId}"`
          );
        }
        if (route.musicCategory && !assets.audio?.music[route.musicCategory]) {
          errors.push(
            `Ending "${route.endingId}" references unknown musicCategory "${route.musicCategory}"`
          );
        }
      }

      const placedChars = new Set(scene.characters.map((c) => c.characterId));
      const edges = new Map<number, number[]>();

      for (let i = 0; i < scene.dialogues.length; i++) {
        const dlg = scene.dialogues[i];
        const nextTargets: number[] = [];

        if (!dlg.text || !dlg.text.trim()) {
          errors.push(`Empty dialogue text in "${dlg.id}"`);
        }

        if (dlg.speakerId !== 'narrator') {
          if (!placedChars.has(dlg.speakerId)) {
            errors.push(`Dialogue "${dlg.id}" speaks as "${dlg.speakerId}" not placed in scene`);
          }
          if (dlg.expression && !assets.characters[dlg.speakerId]?.[dlg.expression]) {
            errors.push(
              `Dialogue "${dlg.id}" uses invalid expression "${dlg.expression}" for "${dlg.speakerId}"`
            );
          }
          for (const variant of dlg.variants ?? []) {
            if (variant.expression && !assets.characters[dlg.speakerId]?.[variant.expression]) {
              errors.push(
                `Variant in "${dlg.id}" uses invalid expression "${variant.expression}" for "${dlg.speakerId}"`
              );
            }
          }
        }

        if (dlg.characterExpressions) {
          for (const [charId, expr] of Object.entries(dlg.characterExpressions)) {
            if (!expr) continue;
            if (!placedChars.has(charId as Exclude<Character['id'], 'narrator'>)) {
              errors.push(
                `Dialogue "${dlg.id}" sets characterExpressions for "${charId}" not placed in scene`
              );
            } else if (!assets.characters[charId as Exclude<Character['id'], 'narrator'>]?.[expr]) {
              errors.push(`Dialogue "${dlg.id}" sets invalid expression "${expr}" for "${charId}"`);
            }
          }
        }

        if (dlg.unlockMemoryId && !memoryIds.has(dlg.unlockMemoryId)) {
          errors.push(
            `Dialogue "${dlg.id}" references unknown unlockMemoryId "${dlg.unlockMemoryId}"`
          );
        }

        if (dlg.soundEffect && !assets.audio?.sfx[dlg.soundEffect]) {
          errors.push(`Dialogue "${dlg.id}" references unknown soundEffect "${dlg.soundEffect}"`);
        }
        if (dlg.musicCategory && !assets.audio?.music[dlg.musicCategory]) {
          errors.push(
            `Dialogue "${dlg.id}" references unknown musicCategory "${dlg.musicCategory}"`
          );
        }
        if (dlg.ambientCategory && !assets.audio?.ambient?.[dlg.ambientCategory]) {
          errors.push(
            `Dialogue "${dlg.id}" references unknown ambientCategory "${dlg.ambientCategory}"`
          );
        }
        for (const variant of dlg.variants ?? []) {
          if (variant.musicCategory && !assets.audio?.music[variant.musicCategory]) {
            errors.push(
              `Variant in "${dlg.id}" references unknown musicCategory "${variant.musicCategory}"`
            );
          }
        }

        if (dlg.choices?.length) {
          for (const choice of dlg.choices) {
            if (choiceIds.has(choice.id)) {
              errors.push(`Duplicate choice ID: ${choice.id}`);
            }
            choiceIds.add(choice.id);
            const targetIdx = localIndexById.get(choice.nextDialogueId);
            if (targetIdx === undefined) {
              errors.push(
                `Choice "${choice.id}" target "${choice.nextDialogueId}" not found in "${scene.id}"`
              );
            } else {
              nextTargets.push(targetIdx);
            }
            if (choice.effects?.unlockMemoryId && !memoryIds.has(choice.effects.unlockMemoryId)) {
              errors.push(
                `Choice "${choice.id}" references unknown unlockMemoryId "${choice.effects.unlockMemoryId}"`
              );
            }
          }
        } else if (dlg.isSceneEnd) {
          // Terminates scene cleanly
        } else if (dlg.selectEnding) {
          if (!scene.endingRoutes?.length) {
            errors.push(`Dialogue "${dlg.id}" sets selectEnding without scene.endingRoutes`);
          } else {
            for (const route of scene.endingRoutes) {
              const targetIdx = localIndexById.get(route.startDialogueId);
              if (targetIdx !== undefined) nextTargets.push(targetIdx);
            }
          }
        } else if (dlg.nextDialogueId) {
          const targetIdx = localIndexById.get(dlg.nextDialogueId);
          if (targetIdx === undefined) {
            errors.push(
              `Dialogue "${dlg.id}" nextDialogueId "${dlg.nextDialogueId}" not found in "${scene.id}"`
            );
          } else {
            nextTargets.push(targetIdx);
          }
        } else if (i + 1 < scene.dialogues.length) {
          nextTargets.push(i + 1);
        }

        edges.set(i, nextTargets);
      }

      // Reachability check from dialogue index 0
      const reachable = new Set<number>();
      const queue: number[] = scene.dialogues.length > 0 ? [0] : [];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        if (reachable.has(curr)) continue;
        reachable.add(curr);
        for (const nxt of edges.get(curr) ?? []) {
          if (!reachable.has(nxt)) queue.push(nxt);
        }
      }
      for (let i = 0; i < scene.dialogues.length; i++) {
        if (!reachable.has(i)) {
          errors.push(`Unreachable dialogue "${scene.dialogues[i].id}" in scene "${scene.id}"`);
        }
      }

      // Cycle detection (DFS 3-color) to prevent infinite loops
      const color = new Map<number, 0 | 1 | 2>();
      const dfs = (node: number): boolean => {
        color.set(node, 1);
        for (const nxt of edges.get(node) ?? []) {
          const c = color.get(nxt) ?? 0;
          if (c === 1) {
            errors.push(
              `Cycle detected in scene "${scene.id}" involving "${scene.dialogues[nxt].id}"`
            );
            return true;
          }
          if (c === 0 && dfs(nxt)) return true;
        }
        color.set(node, 2);
        return false;
      };
      if (scene.dialogues.length > 0) {
        dfs(0);
      }

      // Ensure at least one ending route exists when scene references selectEnding
      if (scene.endingRoutes?.length && localEndingIds.size < 1) {
        warnings.push(`Scene "${scene.id}" has empty endingRoutes`);
      }
    }
  }

  for (const memory of memories) {
    const chScenes = chapterSceneMap.get(memory.chapterId);
    if (!chScenes) {
      errors.push(`Memory "${memory.id}" references unknown chapterId "${memory.chapterId}"`);
    } else if (!chScenes.has(memory.sceneId)) {
      errors.push(
        `Memory "${memory.id}" references sceneId "${memory.sceneId}" not in "${memory.chapterId}"`
      );
    }
    if (memory.endingId && !endingIds.has(memory.endingId)) {
      errors.push(`Memory "${memory.id}" references unknown endingId "${memory.endingId}"`);
    }
  }

  return { errors, warnings };
}
