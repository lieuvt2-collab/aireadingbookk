import { useEffect, useState } from 'react';
import { Music, Volume2, VolumeX } from 'lucide-react';
import { ambientMusic, type AmbientMusicState } from '../utils/ambientMusic';

interface MusicToggleButtonProps {
  variant?: 'header' | 'inline' | 'floating';
}

export function MusicToggleButton({ variant = 'floating' }: MusicToggleButtonProps) {
  const [musicState, setMusicState] = useState<AmbientMusicState>(() => ambientMusic.getState());

  useEffect(() => {
    return ambientMusic.subscribe(setMusicState);
  }, []);

  const { playing, waitingForGesture } = musicState;

  const label = playing
    ? 'Nhạc du dương: Bật'
    : waitingForGesture
      ? 'Bật nhạc du dương'
      : 'Nhạc nền: Tắt';

  const ariaLabel = playing ? 'Tắt nhạc nền du dương' : 'Bật nhạc nền du dương';

  if (variant === 'header') {
    return (
      <button
        type="button"
        data-music-toggle="true"
        onClick={() => ambientMusic.toggle()}
        aria-label={ariaLabel}
        aria-pressed={playing}
        title={playing ? 'Đang phát nhạc nền du dương — bấm để tắt' : 'Bấm để bật nhạc nền du dương'}
        className={`no-print px-2.5 sm:px-3.5 py-2 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[40px] rounded-full border text-xs sm:text-sm font-display font-bold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
          playing
            ? 'bg-[#1249B0] border-[#FFE57F]/75 text-[#FFF9DB] shadow-[0_0_16px_rgba(250,204,21,0.35)] hover:bg-[#1754C6]'
            : waitingForGesture
              ? 'bg-[#103D94] border-[#FACC15]/70 text-[#FFE57F] hover:bg-[#164BB0] animate-pulse'
              : 'bg-white/10 border-sky-200/35 text-sky-100 hover:bg-white/20'
        }`}
      >
        {playing ? (
          <span className="inline-flex items-end gap-[2px] h-3.5 w-3.5 justify-center" aria-hidden="true">
            <span className="w-[3px] h-2 bg-[#FFE57F] rounded-full animate-bounce [animation-duration:700ms]" />
            <span className="w-[3px] h-3.5 bg-[#FACC15] rounded-full animate-bounce [animation-duration:550ms] [animation-delay:150ms]" />
            <span className="w-[3px] h-2.5 bg-[#FFE57F] rounded-full animate-bounce [animation-duration:650ms] [animation-delay:280ms]" />
          </span>
        ) : waitingForGesture ? (
          <Music className="w-4 h-4 text-[#FFE57F] shrink-0" aria-hidden="true" />
        ) : (
          <VolumeX className="w-4 h-4 text-sky-200 shrink-0" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">{label}</span>
      </button>
    );
  }

  if (variant === 'inline') {
    return (
      <button
        type="button"
        data-music-toggle="true"
        onClick={() => ambientMusic.toggle()}
        aria-label={ariaLabel}
        aria-pressed={playing}
        title={playing ? 'Đang phát nhạc nền du dương — bấm để tắt' : 'Bấm để bật nhạc nền du dương'}
        className={`no-print px-4 py-2 min-h-[40px] rounded-full border-2 backdrop-blur-md font-display text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition-all hover:scale-[1.03] shadow-[0_6px_18px_rgba(7,38,99,0.2)] cursor-pointer ${
          playing
            ? 'bg-[#08307E]/95 border-[#FFE57F] text-[#FFF9DB]'
            : waitingForGesture
              ? 'bg-[#08307E]/95 border-[#FACC15] text-[#FFE57F] animate-pulse'
              : 'bg-white/95 border-[#93C5FD] text-[#0B2D73] hover:bg-[#EFF6FF]'
        }`}
      >
        {playing ? (
          <Volume2 className="w-4 h-4 text-[#FFE57F] shrink-0" aria-hidden="true" />
        ) : waitingForGesture ? (
          <Music className="w-4 h-4 text-[#FFE57F] shrink-0" aria-hidden="true" />
        ) : (
          <VolumeX className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
        )}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      data-music-toggle="true"
      onClick={() => ambientMusic.toggle()}
      aria-label={ariaLabel}
      aria-pressed={playing}
      title={playing ? 'Đang phát nhạc nền du dương — bấm để tắt' : 'Bấm để bật nhạc nền du dương'}
      className={`no-print fixed bottom-3 left-3 z-40 px-3.5 py-2 min-h-[40px] rounded-full border-2 backdrop-blur-md font-display text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition-all hover:scale-[1.03] shadow-[0_10px_26px_rgba(7,38,99,0.28)] cursor-pointer ${
        playing
          ? 'bg-[#08307E]/95 border-[#FFE57F] text-[#FFF9DB]'
          : waitingForGesture
            ? 'bg-[#08307E]/95 border-[#FACC15] text-[#FFE57F] animate-pulse'
            : 'bg-white/95 border-[#93C5FD] text-[#0B2D73] hover:bg-[#EFF6FF]'
      }`}
    >
      {playing ? (
        <Volume2 className="w-4 h-4 text-[#FFE57F] shrink-0" aria-hidden="true" />
      ) : waitingForGesture ? (
        <Music className="w-4 h-4 text-[#FFE57F] shrink-0" aria-hidden="true" />
      ) : (
        <VolumeX className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </button>
  );
}
