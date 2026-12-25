import { useEffect, useState } from 'react';
import { BookOpen, Home, Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export function HudControls() {
  const screen = useGameStore((s) => s.screen);
  const volume = useGameStore((s) => s.volume);
  const isMuted = useGameStore((s) => s.isMuted);
  const setVolume = useGameStore((s) => s.setVolume);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const openChapterSelect = useGameStore((s) => s.openChapterSelect);
  const goToTitle = useGameStore((s) => s.goToTitle);

  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked on some mobile browsers
    }
  };

  return (
    <div
      className="hud-bar"
      onClick={(e) => e.stopPropagation()}
      role="toolbar"
      aria-label="Game controls"
    >
      {screen !== 'title' && (
        <button
          type="button"
          className="hud-btn"
          onClick={goToTitle}
          title="Title Screen"
          aria-label="Title Screen"
        >
          <Home size={16} />
          <span className="hud-btn-label">Title</span>
        </button>
      )}

      {screen !== 'chapterSelect' && (
        <button
          type="button"
          className="hud-btn"
          onClick={openChapterSelect}
          title="Chapters"
          aria-label="Chapters"
        >
          <BookOpen size={16} />
          <span className="hud-btn-label">Chapters</span>
        </button>
      )}

      <div className="hud-volume-group">
        <button
          type="button"
          className="hud-btn hud-icon-only"
          onClick={toggleMute}
          title={isMuted ? 'Unmute' : 'Mute'}
          aria-label={isMuted ? 'Unmute' : 'Mute'}
        >
          {isMuted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={isMuted ? 0 : volume}
          onChange={(e) => {
            const val = parseFloat(e.target.value);
            if (isMuted && val > 0) toggleMute();
            setVolume(val);
          }}
          className="hud-volume-slider"
          aria-label="Volume"
        />
      </div>

      <button
        type="button"
        className="hud-btn hud-icon-only"
        onClick={toggleFullscreen}
        title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
        aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
      >
        {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      </button>
    </div>
  );
}
