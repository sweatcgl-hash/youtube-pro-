import { useState } from 'react';
import {
  Disc3,
  Film,
  Music2,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MUSIC_MOODS, type VideoItem } from '../data/videos';
import { formatTimecode } from '../lib/ytApi';

interface YtMusicViewProps {
  tracks: VideoItem[];
  isLoading: boolean;
  activeTrack: VideoItem | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  repeatTrack: boolean;
  shuffleMode: boolean;
  selectedMood: string;
  searchQuery: string;
  onSelectMood: (mood: string) => void;
  onSelectTrack: (track: VideoItem) => void;
  onWatchMusicVideo: (track: VideoItem) => void;
  onTogglePlay: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onSeek: (sec: number) => void;
  onChangeVolume: (vol: number) => void;
  onToggleRepeat: () => void;
  onToggleShuffle: () => void;
  onClearSearch: () => void;
}

const EQ_PRESETS = ['Original', 'Bass Boost', 'Spatial 3D', 'Vocal', 'Night'];

function TrackThumbnail({ track, active }: { track: VideoItem; active: boolean }) {
  const [src, setSrc] = useState(track.thumbnail);
  return (
    <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-white/75 shrink-0">
      <img
        src={src}
        alt={track.title}
        referrerPolicy="no-referrer"
        onError={() => {
          if (src !== track.fallbackThumbnail) setSrc(track.fallbackThumbnail);
        }}
        className="w-full h-full object-cover"
      />
      <div className="absolute inset-0 crystal-sheen pointer-events-none" />
      {active && (
        <div className="absolute inset-0 bg-white/45 backdrop-blur-[2px] flex items-center justify-center">
          <Disc3 className="w-5 h-5 text-amber-700 animate-spin" />
        </div>
      )}
    </div>
  );
}

export function YtMusicView({
  tracks,
  isLoading,
  activeTrack,
  isPlaying,
  currentTime,
  duration,
  volume,
  repeatTrack,
  shuffleMode,
  selectedMood,
  searchQuery,
  onSelectMood,
  onSelectTrack,
  onWatchMusicVideo,
  onTogglePlay,
  onNextTrack,
  onPrevTrack,
  onSeek,
  onChangeVolume,
  onToggleRepeat,
  onToggleShuffle,
  onClearSearch,
}: YtMusicViewProps) {
  const [heroImgSrc, setHeroImgSrc] = useState<string | null>(null);
  const [eqPreset, setEqPreset] = useState('Original');

  const displayArtwork =
    heroImgSrc && activeTrack && heroImgSrc.includes(activeTrack.id)
      ? heroImgSrc
      : activeTrack?.thumbnail || '';

  const quickPicks = tracks.slice(0, 8);
  const listTracks = tracks.length > 8 ? tracks.slice(8) : tracks;

  return (
    <div className="space-y-6">
      {/* Live YouTube Music Mood Chips */}
      <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
        {MUSIC_MOODS.map((mood) => {
          const active = selectedMood === mood && !searchQuery;
          return (
            <button
              key={mood}
              type="button"
              onClick={() => onSelectMood(mood)}
              className={`min-h-[40px] px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                active
                  ? 'crystal-orb-active text-amber-800'
                  : 'crystal-glass text-[#0F172A] hover:bg-white/35'
              }`}
            >
              {mood}
            </button>
          );
        })}
      </div>

      {searchQuery && (
        <div className="flex items-center justify-between gap-3 crystal-glass rounded-2xl px-4 py-3">
          <div className="text-sm text-[#0F172A]">
            YouTube Music results for <strong className="font-semibold">&ldquo;{searchQuery}&rdquo;</strong>
          </div>
          <button
            type="button"
            onClick={onClearSearch}
            className="text-xs font-semibold text-amber-800 hover:underline whitespace-nowrap"
          >
            Back to YT Music Home
          </button>
        </div>
      )}

      {/* Real YouTube Music Quick Picks Carousel */}
      {!isLoading && quickPicks.length > 0 && !searchQuery && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold text-[#0F172A] tracking-tight">Quick Picks</h2>
            <span className="text-[11px] font-medium text-slate-600">YouTube Music Live</span>
          </div>
          <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1">
            {quickPicks.map((track) => {
              const isCurrent = activeTrack?.id === track.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  className={`group w-36 sm:w-40 shrink-0 text-left rounded-3xl p-2.5 transition-all ${
                    isCurrent
                      ? 'crystal-orb-active'
                      : 'crystal-glass hover:-translate-y-0.5'
                  }`}
                >
                  <div className="relative aspect-square w-full rounded-2xl overflow-hidden border border-white/80">
                    <img
                      src={track.thumbnail}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (target.src !== track.fallbackThumbnail) {
                          target.src = track.fallbackThumbnail;
                        }
                      }}
                      className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-200"
                    />
                    <div className="absolute inset-0 crystal-sheen pointer-events-none" />
                    <div
                      className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                        isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <span className="w-10 h-10 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center">
                        {isCurrent && isPlaying ? (
                          <Disc3 className="w-5 h-5 text-amber-700 animate-spin" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2.5 px-0.5">
                    <div className="text-xs font-bold text-[#0F172A] line-clamp-1">
                      {track.title}
                    </div>
                    <div className="text-[11px] text-slate-600 truncate mt-0.5">
                      {track.channel}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Split: Real YT Music Audio Deck + Live Track Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Crystal-Glass Now Playing Deck */}
        <section className="lg:col-span-5 crystal-glass-strong rounded-3xl p-5 sm:p-6 space-y-5">
          {activeTrack ? (
            <>
              {/* Song / Video Toggle (Authentic YouTube Music Feature) */}
              <div className="flex items-center justify-center">
                <div className="inline-flex items-center gap-1 p-1 rounded-full crystal-glass">
                  <span className="px-3.5 py-1 rounded-full crystal-orb-active text-amber-800 text-xs font-bold inline-flex items-center gap-1.5">
                    <Music2 className="w-3.5 h-3.5" />
                    <span>Song</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onWatchMusicVideo(activeTrack)}
                    className="px-3.5 py-1 rounded-full text-xs font-semibold text-[#0F172A] hover:bg-white/35 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>Video</span>
                  </button>
                </div>
              </div>

              <div className="relative aspect-square max-w-[280px] mx-auto rounded-2xl overflow-hidden border border-white/85 shadow-md">
                <img
                  src={displayArtwork}
                  alt={activeTrack.title}
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgSrc(activeTrack.fallbackThumbnail)}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 crystal-sheen pointer-events-none" />
              </div>

              <div className="text-center space-y-1">
                <h2 className="text-lg font-bold text-[#0F172A] leading-snug line-clamp-2">
                  {activeTrack.title}
                </h2>
                <p className="text-xs text-slate-700 truncate">
                  {activeTrack.channel}
                </p>
              </div>

              {/* Neon Light Scrubber */}
              <div className="space-y-1.5">
                <div className="relative flex items-center h-6">
                  <div className="w-full h-1.5 rounded-full bg-slate-900/15 relative">
                    <div
                      className="h-full rounded-full neon-progress-fill transition-[width] duration-150"
                      style={{
                        width: `${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%`,
                      }}
                    />
                    <span
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full neon-progress-thumb pointer-events-none"
                      style={{
                        left: `${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%`,
                      }}
                      aria-hidden="true"
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={duration || 100}
                    step={1}
                    value={Math.min(currentTime, duration || 100)}
                    onChange={(e) => onSeek(Number(e.target.value))}
                    aria-label="Music track timeline"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-600">
                  <span>{formatTimecode(currentTime)}</span>
                  <span>{duration > 0 ? formatTimecode(duration) : activeTrack.duration}</span>
                </div>
              </div>

              {/* Transport Controls */}
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                    shuffleMode
                      ? 'bg-amber-500 text-white'
                      : 'crystal-orb text-[#0F172A]'
                  }`}
                  aria-label="Shuffle"
                >
                  <Shuffle className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onPrevTrack}
                  className="w-11 h-11 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center transition-transform active:scale-95"
                  aria-label="Previous track"
                >
                  <SkipBack className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="w-14 h-14 rounded-full crystal-orb-active text-amber-800 flex items-center justify-center transition-transform active:scale-95"
                  aria-label={isPlaying ? 'Pause music' : 'Play music'}
                >
                  {isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNextTrack}
                  className="w-11 h-11 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center transition-transform active:scale-95"
                  aria-label="Next track"
                >
                  <SkipForward className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={onToggleRepeat}
                  className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                    repeatTrack
                      ? 'bg-amber-500 text-white'
                      : 'crystal-orb text-[#0F172A]'
                  }`}
                  aria-label="Repeat track"
                >
                  <Repeat className="w-4 h-4" />
                </button>
              </div>

              {/* Sound Profile / Equalizer Strip */}
              <div className="pt-2 border-t border-white/50 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-amber-700" />
                    <span>Equalizer</span>
                  </span>
                  <span className="text-amber-800">{eqPreset}</span>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {EQ_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setEqPreset(preset)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-all ${
                        eqPreset === preset
                          ? 'crystal-orb-active text-amber-800'
                          : 'crystal-glass text-[#0F172A]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Volume Control */}
              <div className="pt-2 border-t border-white/50 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onChangeVolume(volume === 0 ? 85 : 0)}
                  className="p-2 rounded-full hover:bg-white/40 text-slate-700"
                  aria-label="Toggle mute"
                >
                  {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volume}
                  onChange={(e) => onChangeVolume(Number(e.target.value))}
                  aria-label="Music volume"
                  className="flex-1 h-1.5 accent-amber-500 cursor-pointer"
                />
                <span className="text-xs font-mono tabular-nums text-slate-700 w-9 text-right">
                  {volume}%
                </span>
              </div>
            </>
          ) : (
            <div className="py-12 text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-full crystal-orb-active flex items-center justify-center text-amber-700">
                <Disc3 className="w-8 h-8" />
              </div>
              <h2 className="text-lg font-bold text-[#0F172A]">YouTube Music</h2>
              <p className="text-sm text-slate-700 max-w-xs mx-auto">
                Tap any real YouTube Music track to start instant ad-free audio playback with
                lock-screen &amp; Bluetooth controls.
              </p>
            </div>
          )}
        </section>

        {/* Right: Real YouTube Music Songs & Top Charts List */}
        <section className="lg:col-span-7 crystal-glass rounded-3xl p-4 sm:p-5 space-y-2">
          <div className="px-2 pb-2 flex items-center justify-between border-b border-white/50">
            <h3 className="text-sm font-bold text-[#0F172A]">
              {searchQuery ? 'Songs' : selectedMood === 'All' ? 'Top Charts & Trending' : `${selectedMood} Hits`}
            </h3>
            <span className="text-xs text-slate-600 tabular-nums">
              {isLoading ? 'Loading...' : `${listTracks.length} songs`}
            </span>
          </div>

          {isLoading ? (
            <div className="space-y-2.5 pt-2">
              {Array.from({ length: 7 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-3.5 p-2.5 rounded-2xl animate-pulse">
                  <div className="w-12 h-12 rounded-xl bg-white/35 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 bg-white/35 rounded w-3/4" />
                    <div className="h-3 bg-white/25 rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : listTracks.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-600">
              No tracks found. Tap the round Search button below to find any song on YouTube Music.
            </div>
          ) : (
            <div className="divide-y divide-white/40">
              {listTracks.map((track) => {
                const isCurrent = activeTrack?.id === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => onSelectTrack(track)}
                    className={`w-full text-left py-3 px-2.5 rounded-2xl flex items-center gap-3.5 transition-colors ${
                      isCurrent ? 'bg-white/45' : 'hover:bg-white/25'
                    }`}
                  >
                    <TrackThumbnail track={track} active={isCurrent && isPlaying} />
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-sm font-semibold truncate ${
                          isCurrent ? 'text-amber-800' : 'text-[#0F172A]'
                        }`}
                      >
                        {track.title}
                      </div>
                      <div className="text-xs text-slate-700 truncate mt-0.5">
                        {track.channel}
                        {track.views && track.views !== 'YT Music' ? ` · ${track.views}` : ''}
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
                      {track.duration}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
