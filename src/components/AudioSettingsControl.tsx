import { useState } from 'react';
import { RotateCcw, SlidersHorizontal, Volume2, VolumeX, X } from 'lucide-react';
import { useGameStore } from '../state/gameStore';

interface AudioSettingsControlProps {
  hasVoiceForLine?: boolean;
  onReplayVoice?: () => void;
}

export function AudioSettingsControl({
  hasVoiceForLine = false,
  onReplayVoice,
}: AudioSettingsControlProps) {
  const audioPreferences = useGameStore((s) => s.audioPreferences);
  const setAudioPreferences = useGameStore((s) => s.setAudioPreferences);
  const unlockAudio = useGameStore((s) => s.unlockAudio);
  const [open, setOpen] = useState(false);

  const toggleMute = () => {
    unlockAudio();
    setAudioPreferences({ muted: !audioPreferences.muted });
  };

  return (
    <div className="relative flex items-center gap-2">
      {hasVoiceForLine && onReplayVoice && (
        <button
          type="button"
          onClick={() => {
            unlockAudio();
            onReplayVoice();
          }}
          aria-label="Replay voice"
          title="Replay voice"
          className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-rose-200/25 bg-black/45 px-3 py-1 text-[11px] font-medium tracking-wider text-rose-100 uppercase backdrop-blur-md transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
        >
          <RotateCcw size={12} aria-hidden="true" />
          <span className="hidden sm:inline">Voice</span>
        </button>
      )}

      <button
        type="button"
        onClick={toggleMute}
        aria-label={audioPreferences.muted ? 'Unmute audio' : 'Mute audio'}
        title={audioPreferences.muted ? 'Unmute audio' : 'Mute audio'}
        className="inline-flex h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/45 text-rose-100 backdrop-blur-md transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
      >
        {audioPreferences.muted ? (
          <VolumeX size={15} className="text-rose-300" aria-hidden="true" />
        ) : (
          <Volume2 size={15} aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          unlockAudio();
          setOpen((prev) => !prev);
        }}
        aria-label="Audio settings"
        aria-expanded={open}
        title="Audio settings"
        className="inline-flex h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/45 text-rose-100 backdrop-blur-md transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
      >
        <SlidersHorizontal size={14} aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Audio settings"
          className="absolute right-0 top-11 z-50 w-64 rounded-2xl border border-rose-200/20 bg-[#171322]/95 p-4 text-left text-[#f4f1ee] shadow-2xl backdrop-blur-md"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-rose-200">
              Audio Settings
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close audio settings"
              className="cursor-pointer rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <label className="block">
              <div className="mb-1 flex justify-between text-zinc-300">
                <span>Music</span>
                <span>{Math.round(audioPreferences.musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioPreferences.musicVolume}
                onChange={(e) => setAudioPreferences({ musicVolume: Number(e.target.value) })}
                className="w-full accent-rose-300"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between text-zinc-300">
                <span>Ambient</span>
                <span>{Math.round(audioPreferences.ambientVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioPreferences.ambientVolume}
                onChange={(e) => setAudioPreferences({ ambientVolume: Number(e.target.value) })}
                className="w-full accent-rose-300"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between text-zinc-300">
                <span>Voice</span>
                <span>{Math.round(audioPreferences.voiceVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioPreferences.voiceVolume}
                onChange={(e) => setAudioPreferences({ voiceVolume: Number(e.target.value) })}
                className="w-full accent-rose-300"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between text-zinc-300">
                <span>SFX</span>
                <span>{Math.round(audioPreferences.sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioPreferences.sfxVolume}
                onChange={(e) => setAudioPreferences({ sfxVolume: Number(e.target.value) })}
                className="w-full accent-rose-300"
              />
            </label>

            <button
              type="button"
              onClick={toggleMute}
              className="mt-1 w-full cursor-pointer rounded-full border border-rose-200/30 bg-white/[0.06] py-1.5 text-center text-xs font-medium text-rose-100 hover:bg-white/[0.12]"
            >
              {audioPreferences.muted ? 'Unmute All' : 'Mute All'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
