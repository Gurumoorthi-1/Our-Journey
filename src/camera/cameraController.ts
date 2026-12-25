import gsap from 'gsap';
import { prefersReducedMotion } from '../config/constants';
import type { CameraEffect, CameraPreset } from '../types/game';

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

interface ResolvedCameraParams {
  zoom: number;
  panX: number;
  panY: number;
  duration: number;
  ease: string;
  fadeFromAlpha?: number;
}

const PRESET_DEFAULTS: Record<
  CameraPreset,
  { zoom: number; panXFactor: number; panYFactor: number; duration: number; ease: string }
> = {
  'wide-shot': { zoom: 1.0, panXFactor: 0, panYFactor: 0, duration: 1.1, ease: 'power2.out' },
  'boy-close-up': {
    zoom: 1.09,
    panXFactor: 0.055,
    panYFactor: 0.018,
    duration: 0.9,
    ease: 'power2.out',
  },
  'girl-close-up': {
    zoom: 1.09,
    panXFactor: -0.055,
    panYFactor: 0.018,
    duration: 0.9,
    ease: 'power2.out',
  },
  'slow-zoom': {
    zoom: 1.07,
    panXFactor: 0,
    panYFactor: 0.01,
    duration: 1.8,
    ease: 'sine.inOut',
  },
  pan: { zoom: 1.05, panXFactor: -0.035, panYFactor: 0, duration: 1.6, ease: 'sine.inOut' },
  fade: { zoom: 1.02, panXFactor: 0, panYFactor: 0, duration: 0.85, ease: 'power2.inOut' },
  custom: { zoom: 1.0, panXFactor: 0, panYFactor: 0, duration: 0.9, ease: 'power2.out' },
};

/**
 * GSAP-backed cinematic camera controller.
 * Supports reusable presets (wide-shot, boy-close-up, girl-close-up, slow-zoom, pan, fade),
 * respects prefers-reduced-motion, and cleans up timelines on dispose.
 */
export class CameraController {
  private activeTimeline: gsap.core.Timeline | null = null;
  private lastEffect: CameraEffect | null = null;

  private resolveParams(effect: CameraEffect, viewport: ViewportSize): ResolvedCameraParams {
    const base = PRESET_DEFAULTS[effect.preset] ?? PRESET_DEFAULTS['wide-shot'];
    const zoom = effect.zoom ?? base.zoom;
    const panX = effect.panX ?? viewport.width * base.panXFactor;
    const panY = effect.panY ?? viewport.height * base.panYFactor;
    const duration = prefersReducedMotion() ? 0 : (effect.durationSeconds ?? base.duration);
    const ease = effect.ease ?? base.ease;

    return {
      zoom,
      panX,
      panY,
      duration,
      ease,
      fadeFromAlpha: effect.preset === 'fade' ? 0.55 : undefined,
    };
  }

  applyEffect(target: CameraTarget, effect: CameraEffect, viewport: ViewportSize): void {
    this.killActiveTimeline();
    this.lastEffect = effect;

    const params = this.resolveParams(effect, viewport);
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

  recenter(target: CameraTarget, viewport: ViewportSize): void {
    if (this.lastEffect) {
      const params = this.resolveParams(this.lastEffect, viewport);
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
  }
}
