import { useCallback, useEffect, useState } from 'react';
import { Maximize2, RotateCw } from 'lucide-react';

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface LockableScreenOrientation extends ScreenOrientation {
  lock?: (orientation: 'landscape' | 'landscape-primary' | 'portrait') => Promise<void>;
}

/**
 * Detects mobile portrait mode (width < 640 and height > width) without
 * affecting desktop or tablet viewports.
 */
function checkIsMobilePortrait(): boolean {
  if (typeof window === 'undefined') return false;
  const width = window.innerWidth;
  const height = window.innerHeight;
  return width < 640 && height > width;
}

export function RotateDeviceOverlay() {
  const [isMobilePortrait, setIsMobilePortrait] = useState<boolean>(checkIsMobilePortrait);
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [isAttemptingLock, setIsAttemptingLock] = useState(false);

  useEffect(() => {
    const updateOrientation = () => {
      const portrait = checkIsMobilePortrait();
      setIsMobilePortrait(portrait);
      if (!portrait) {
        setLockMessage(null);
      }
    };

    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  const handleEnterLandscape = useCallback(async () => {
    setIsAttemptingLock(true);
    setLockMessage(null);

    try {
      const docEl = document.documentElement as FullscreenElement;
      if (!document.fullscreenElement) {
        if (typeof docEl.requestFullscreen === 'function') {
          await docEl.requestFullscreen();
        } else if (typeof docEl.webkitRequestFullscreen === 'function') {
          await Promise.resolve(docEl.webkitRequestFullscreen());
        }
      }
    } catch {
      // Fullscreen may be blocked or unsupported (e.g., iOS Safari); continue gracefully
    }

    let locked = false;
    try {
      const orientation = window.screen?.orientation as LockableScreenOrientation | undefined;
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
        locked = true;
      }
    } catch {
      // Orientation lock is unsupported or restricted by browser policy
    }

    setIsAttemptingLock(false);
    if (!locked && checkIsMobilePortrait()) {
      setLockMessage('Please rotate your phone sideways to landscape mode to continue.');
    }
  }, []);

  if (!isMobilePortrait) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#140e1a]/96 px-6 py-8 text-center text-[#f7f0ec] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rotate-device-title"
      aria-describedby="rotate-device-desc"
    >
      {/* Animated phone rotation illustration */}
      <div className="relative mb-6 flex h-28 w-28 items-center justify-center" aria-hidden="true">
        <div className="absolute inset-2 rounded-full bg-rose-300/10 blur-xl" />
        <div className="rotate-device-phone relative flex h-20 w-12 items-center justify-center rounded-2xl border-2 border-rose-200/75 bg-[#23192b]/90 shadow-[0_0_24px_rgba(244,175,180,0.22)]">
          <span className="absolute top-1.5 h-1 w-4 rounded-full bg-rose-200/45" />
          <span className="h-2.5 w-2.5 rounded-full bg-rose-200/35" />
          <span className="absolute bottom-1.5 h-1 w-3 rounded-full bg-rose-200/45" />
        </div>
        <RotateCw
          size={20}
          className="absolute -right-1 bottom-2 text-rose-200/80"
          strokeWidth={1.75}
        />
      </div>

      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-rose-300/85">
        Landscape Experience
      </p>
      <h2
        id="rotate-device-title"
        className="mt-2 text-2xl font-normal text-[#fff5ee]"
        style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
      >
        Rotate Your Device
      </h2>
      <p
        id="rotate-device-desc"
        className="mt-2.5 max-w-xs text-sm leading-relaxed text-rose-100/80"
      >
        OUR JOURNEY is designed for widescreen play. Turn your phone sideways to continue right
        where you left off.
      </p>

      <button
        type="button"
        onClick={() => void handleEnterLandscape()}
        disabled={isAttemptingLock}
        className="mt-6 inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border border-rose-200/45 bg-gradient-to-r from-[#f7d8dc] via-[#fcebe8] to-[#f3d1bd] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#3d2530] shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60"
      >
        <Maximize2 size={15} aria-hidden="true" />
        <span>{isAttemptingLock ? 'Switching…' : 'Fullscreen & Landscape'}</span>
      </button>

      {lockMessage && (
        <p className="mt-3 max-w-xs text-xs text-rose-200/80" role="status">
          {lockMessage}
        </p>
      )}
    </div>
  );
}
