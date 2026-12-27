import gsap from 'gsap';
import { prefersReducedMotion } from '../config/constants';
import type { CameraEffect, CameraPreset, StageCharacterId } from '../types/game';

export interface CameraTarget {
  scale: { x: number; y: number };
  x: number;
  y: number;
  alpha: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface CharacterFocusPoint {
  x: number;
  y: number;
  height: number;
}

export type CharacterFocusMap = Partial<Record<StageCharacterId, CharacterFocusPoint>>;

export interface CameraApplyOptions {
  immediate?: boolean;
  speakerId?: StageCharacterId | 'narrator' | null;
  characterFocusMap?: CharacterFocusMap;
}

interface ResolvedCameraParams {
  zoom: number;
  panX: number;
  panY: number;
  duration: number;
  ease: string;
  fadeFromAlpha?: number;
}

// Must match fitBackgroundSprite overscan in pixiStage.ts so camera pan never reveals empty edges
const BACKGROUND_OVERSCAN = 1.1;

const PRESET_DEFAULTS: Record<
  CameraPreset,
  { zoom: number; panXFactor: number; panYFactor: number; duration: number; ease: string }
> = {
  'wide-shot': { zoom: 1.0, panXFactor: 0, panYFactor: 0, duration: 0.95, ease: 'power2.out' },
  'medium-shot': {
    zoom: 1.06,
    panXFactor: 0,
    panYFactor: 0.015,
    duration: 0.9,
    ease: 'power2.out',
  },
  'two-shot': { zoom: 1.05, panXFactor: 0, panYFactor: 0.012, duration: 0.95, ease: 'power2.out' },
  'boy-close-up': {
    zoom: 1.16,
    panXFactor: 0.055,
    panYFactor: 0.03,
    duration: 0.85,
    ease: 'power2.out',
  },
  'girl-close-up': {
    zoom: 1.16,
    panXFactor: -0.055,
    panYFactor: 0.03,
    duration: 0.85,
    ease: 'power2.out',
  },
  'character-close-up': {
    zoom: 1.16,
    panXFactor: 0,
    panYFactor: 0.03,
    duration: 0.85,
    ease: 'power2.out',
  },
  'slow-zoom': {
    zoom: 1.09,
    panXFactor: 0,
    panYFactor: 0.018,
    duration: 2.4,
    ease: 'sine.inOut',
  },
  'slow-zoom-in': {
    zoom: 1.1,
    panXFactor: 0,
    panYFactor: 0.02,
    duration: 2.6,
    ease: 'sine.inOut',
  },
  'slow-zoom-out': {
    zoom: 1.0,
    panXFactor: 0,
    panYFactor: 0,
    duration: 2.2,
    ease: 'sine.inOut',
  },
  pan: { zoom: 1.06, panXFactor: -0.035, panYFactor: 0, duration: 2.0, ease: 'sine.inOut' },
  'pan-left': { zoom: 1.06, panXFactor: 0.038, panYFactor: 0, duration: 2.2, ease: 'sine.inOut' },
  'pan-right': { zoom: 1.06, panXFactor: -0.038, panYFactor: 0, duration: 2.2, ease: 'sine.inOut' },
  'memory-shot': {
    zoom: 1.08,
    panXFactor: 0,
    panYFactor: 0.016,
    duration: 2.2,
    ease: 'sine.inOut',
  },
  'static-shot': { zoom: 1.0, panXFactor: 0, panYFactor: 0, duration: 0.7, ease: 'power2.out' },
  fade: { zoom: 1.02, panXFactor: 0, panYFactor: 0, duration: 0.9, ease: 'power2.inOut' },
  custom: { zoom: 1.0, panXFactor: 0, panYFactor: 0, duration: 0.9, ease: 'power2.out' },
};

/**
 * GSAP-backed cinematic camera controller.
 * Operates exclusively on the PixiJS world root container (never UI),
 * computes character-aware framing, clamps pan to background overscan bounds,
 * respects prefers-reduced-motion, and cleans up timelines cleanly.
 */
export class CameraController {
  private activeTimeline: gsap.core.Timeline | null = null;
  private lastEffect: CameraEffect | null = null;
  private lastOptions: CameraApplyOptions | undefined = undefined;

  private clampPan(
    panX: number,
    panY: number,
    zoom: number,
    viewport: ViewportSize
  ): { panX: number; panY: number } {
    const effectiveScale = Math.max(1, zoom * BACKGROUND_OVERSCAN);
    const maxPanX = Math.max(0, (viewport.width * (effectiveScale - 1)) / 2 - 2);
    const maxPanY = Math.max(0, (viewport.height * (effectiveScale - 1)) / 2 - 2);
    return {
      panX: Math.max(-maxPanX, Math.min(maxPanX, panX)),
      panY: Math.max(-maxPanY, Math.min(maxPanY, panY)),
    };
  }

  private resolveFocusTarget(
    effect: CameraEffect,
    options?: CameraApplyOptions
  ): CharacterFocusPoint | null {
    const map = options?.characterFocusMap;
    if (!map) return null;

    if (effect.targetCharacterId && map[effect.targetCharacterId]) {
      return map[effect.targetCharacterId] ?? null;
    }

    if (effect.preset === 'boy-close-up' && map.boy) {
      return map.boy;
    }
    if (effect.preset === 'girl-close-up' && map.girl) {
      return map.girl;
    }
    if (
      (effect.preset === 'character-close-up' ||
        effect.preset === 'boy-close-up' ||
        effect.preset === 'girl-close-up') &&
      options?.speakerId &&
      options.speakerId !== 'narrator' &&
      map[options.speakerId]
    ) {
      return map[options.speakerId] ?? null;
    }

    return null;
  }

  private resolveParams(
    effect: CameraEffect,
    viewport: ViewportSize,
    options?: CameraApplyOptions
  ): ResolvedCameraParams {
    const base = PRESET_DEFAULTS[effect.preset] ?? PRESET_DEFAULTS['wide-shot'];
    const isNarrow = viewport.width < 640;
    const isMobileLandscape = viewport.height < 520 && viewport.width > viewport.height;
    const isCompactViewport = isNarrow || isMobileLandscape;

    // Gentle zoom moderation on compact mobile screens so faces/edges never crowd
    let zoom = effect.zoom ?? base.zoom;
    if (isCompactViewport && zoom > 1.06 && effect.zoom === undefined) {
      zoom = 1.06 + (zoom - 1.06) * 0.4;
    }

    let rawPanX = effect.panX ?? viewport.width * base.panXFactor;
    let rawPanY = effect.panY ?? viewport.height * base.panYFactor;

    const isCloseUp =
      effect.preset === 'boy-close-up' ||
      effect.preset === 'girl-close-up' ||
      effect.preset === 'character-close-up';

    if (isCloseUp && effect.panX === undefined) {
      const focus = this.resolveFocusTarget(effect, options);
      if (focus) {
        // Move world opposite to character offset from center so character moves toward center
        const offsetFromCenterX = focus.x - viewport.width / 2;
        rawPanX = -offsetFromCenterX * (zoom - 1) * (isCompactViewport ? 1.8 : 2.2);
        if (effect.panY === undefined) {
          const offsetFromCenterY = focus.y - viewport.height / 2;
          rawPanY = isMobileLandscape
            ? 0
            : Math.max(0, -offsetFromCenterY * (zoom - 1) * (isNarrow ? 0.55 : 0.85));
        }
      }
    } else if (
      effect.preset === 'two-shot' &&
      effect.panX === undefined &&
      options?.characterFocusMap
    ) {
      const points = Object.values(options.characterFocusMap).filter(
        Boolean
      ) as CharacterFocusPoint[];
      if (points.length >= 2) {
        const avgX = points.reduce((sum, p) => sum + p.x, 0) / points.length;
        rawPanX = -(avgX - viewport.width / 2) * (isCompactViewport ? 0.2 : 0.35);
      }
    }

    const clamped = this.clampPan(rawPanX, rawPanY, zoom, viewport);
    const duration =
      options?.immediate || prefersReducedMotion() ? 0 : (effect.durationSeconds ?? base.duration);
    const ease = effect.ease ?? base.ease;

    return {
      zoom,
      panX: clamped.panX,
      panY: clamped.panY,
      duration,
      ease,
      fadeFromAlpha: effect.preset === 'fade' && !options?.immediate ? 0.65 : undefined,
    };
  }

  applyEffect(
    target: CameraTarget,
    effect: CameraEffect,
    viewport: ViewportSize,
    options?: CameraApplyOptions
  ): void {
    this.killActiveTimeline();
    this.lastEffect = effect;
    this.lastOptions = options;

    const params = this.resolveParams(effect, viewport, options);
    const centerX = viewport.width / 2;
    const centerY = viewport.height / 2;

    if (params.duration === 0) {
      target.scale.x = params.zoom;
      target.scale.y = params.zoom;
      target.x = centerX + params.panX;
      target.y = centerY + params.panY;
      target.alpha = 1;
      return;
    }

    const tl = gsap.timeline();

    if (params.fadeFromAlpha !== undefined) {
      target.alpha = params.fadeFromAlpha;
      tl.to(
        target,
        {
          alpha: 1,
          duration: params.duration,
          ease: params.ease,
        },
        0
      );
    } else {
      target.alpha = 1;
    }

    tl.to(
      target.scale,
      {
        x: params.zoom,
        y: params.zoom,
        duration: params.duration,
        ease: params.ease,
      },
      0
    ).to(
      target,
      {
        x: centerX + params.panX,
        y: centerY + params.panY,
        duration: params.duration,
        ease: params.ease,
      },
      0
    );

    this.activeTimeline = tl;
  }

  reset(target: CameraTarget, viewport: ViewportSize): void {
    this.applyEffect(target, { preset: 'wide-shot' }, viewport, { immediate: true });
  }

  recenter(
    target: CameraTarget,
    viewport: ViewportSize,
    characterFocusMap?: CharacterFocusMap
  ): void {
    this.killActiveTimeline();
    if (this.lastEffect) {
      const nextOpts: CameraApplyOptions | undefined = characterFocusMap
        ? { ...this.lastOptions, characterFocusMap }
        : this.lastOptions;
      const params = this.resolveParams(this.lastEffect, viewport, nextOpts);
      target.scale.x = params.zoom;
      target.scale.y = params.zoom;
      target.x = viewport.width / 2 + params.panX;
      target.y = viewport.height / 2 + params.panY;
      target.alpha = 1;
    } else {
      target.scale.x = 1;
      target.scale.y = 1;
      target.x = viewport.width / 2;
      target.y = viewport.height / 2;
      target.alpha = 1;
    }
  }

  killActiveTimeline(): void {
    if (this.activeTimeline) {
      this.activeTimeline.kill();
      this.activeTimeline = null;
    }
  }

  dispose(): void {
    this.killActiveTimeline();
    this.lastEffect = null;
    this.lastOptions = undefined;
  }
}
