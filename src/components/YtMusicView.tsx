import { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Film,
  Headphones,
  ListPlus,
  Loader2,
  Mic,
  MicOff,
  Music2,
  Pause,
  Play,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  X,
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
  onSearchSongs: (query: string) => void;
  onSelectTrack: (track: VideoItem) => void;
  onWatchMusicVideo: (track: VideoItem) => void;
  onAddToQueue?: (track: VideoItem) => void;
  onTogglePlay: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onSeek: (sec: number) => void;
  onChangeVolume: (vol: number) => void;
  onToggleRepeat: () => void;
  onToggleShuffle: () => void;
  onClearSearch: () => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const EQ_PRESETS = [
  { id: 'Studio', label: 'Studio HD' },
  { id: 'Bass Boost', label: 'Deep Bass' },
  { id: '3D Spatial', label: '3D Spatial' },
  { id: 'Concert', label: 'Concert' },
  { id: 'Vocal', label: 'Pure Vocal' },
];

const WAVE_BAR_HEIGHTS = [34, 62, 48, 86, 56, 94, 42, 78, 90, 52, 68, 84, 44, 74, 58, 88, 46, 66];

function LiveEqBars({ playing }: { playing: boolean }) {
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5" aria-hidden="true">
      <span
        className={`w-[2.5px] rounded-full bg-amber-600 transition-all ${
          playing ? 'animate-pulse h-3.5' : 'h-1.5'
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full bg-cyan-500 transition-all ${
          playing ? 'animate-bounce h-2.5' : 'h-2'
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full bg-amber-500 transition-all ${
          playing ? 'animate-pulse h-3' : 'h-1'
        }`}
      />
    </span>
  );
}

function TrackThumb({
  track,
  active,
  playing,
}: {
  track: VideoItem;
  active: boolean;
  playing: boolean;
}) {
  const [src, setSrc] = useState(track.thumbnail);
  useEffect(() => {
    setSrc(track.thumbnail);
  }, [track.thumbnail]);

  return (
    <div className="relative w-12 h-12 rounded-2xl overflow-hidden border border-white/55 bg-transparent shrink-0">
      <img
        src={src}
        alt={track.title}
        referrerPolicy="no-referrer"
        onError={() => {
          if (src !== track.fallbackThumbnail) setSrc(track.fallbackThumbnail);
        }}
        className="w-full h-full object-cover opacity-92"
      />
      <div className="absolute inset-0 crystal-sheen pointer-events-none" />
      {active && (
        <div className="absolute inset-0 bg-white/15 backdrop-blur-[1px] flex items-center justify-center">
          <LiveEqBars playing={playing} />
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
  onSearchSongs,
  onSelectTrack,
  onWatchMusicVideo,
  onAddToQueue,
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
  const [eqPreset, setEqPreset] = useState('Studio');
  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [inputFocused, setInputFocused] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  // Live song autocomplete suggestions while typing directly in YT Music
  useEffect(() => {
    const trimmed = localQuery.trim();
    if (!inputFocused || trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetch(`/api/youtube/suggest?q=${encodeURIComponent(trimmed)}`)
        .then((r) => r.json() as Promise<{ suggestions?: string[] }>)
        .then((data) => {
          if (!cancelled && Array.isArray(data.suggestions)) {
            setSuggestions(data.suggestions.slice(0, 6));
          }
        })
        .catch(() => {
          if (!cancelled) setSuggestions([]);
        });
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [localQuery, inputFocused]);

  const submitMusicSearch = (raw: string) => {
    const clean = raw.trim();
    if (!clean) {
      onClearSearch();
      setSuggestions([]);
      setInputFocused(false);
      return;
    }
    setSuggestions([]);
    setInputFocused(false);
    onSearchSongs(clean);
  };

  const toggleVoiceSearch = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) return;

    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      setListening(false);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'hi-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) {
          setLocalQuery(spoken);
          submitMusicSearch(spoken);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const displayArtwork =
    heroImgSrc && activeTrack && heroImgSrc.includes(activeTrack.id)
      ? heroImgSrc
      : activeTrack?.thumbnail || '';

  const isSearchingView = Boolean(searchQuery.trim());
  // CRITICAL FIX: When searching, ALWAYS show ALL results starting from index 0 (never slice off the top 8 matches!)
  const quickPicks = isSearchingView ? [] : tracks.slice(0, 8);
  const listTracks = isSearchingView
    ? tracks
    : tracks.length > 8
      ? tracks.slice(8)
      : tracks;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="relative space-y-4 sm:space-y-5">
      {/* Ultra-sheer ambient album-art prism tint behind YT Music (near-transparent breath) */}
      {activeTrack && (
        <div
          className="fixed inset-0 -z-10 pointer-events-none overflow-hidden opacity-[0.14] transition-opacity duration-700"
          aria-hidden="true"
        >
          <img
            src={displayArtwork}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover scale-125 blur-3xl saturate-150"
          />
        </div>
      )}

      {/* INLINE ULTRA-TRANSPARENT YT MUSIC SONG SEARCH BAR (1-tap search, voice mic, ZERO "results for" banner!) */}
      <div className="relative z-20">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitMusicSearch(localQuery);
          }}
          className="flex items-center gap-2 h-11 sm:h-12 rounded-full crystal-sheer px-3.5 sm:px-4 focus-within:border-white/90 transition-colors"
        >
          <Search className="w-4 h-4 text-slate-700 shrink-0" />
          <input
            type="text"
            value={localQuery}
            onFocus={() => setInputFocused(true)}
            onBlur={() => window.setTimeout(() => setInputFocused(false), 180)}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="Search songs, bhajans, artists, albums..."
            className="flex-1 min-w-0 bg-transparent text-sm font-medium text-[#0F172A] placeholder:text-slate-600 focus:outline-none"
          />
          {localQuery && (
            <button
              type="button"
              onClick={() => {
                setLocalQuery('');
                setSuggestions([]);
                onClearSearch();
              }}
              className="p-1.5 rounded-full text-slate-600 hover:bg-white/25 transition-colors"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={toggleVoiceSearch}
            className={`p-1.5 rounded-full transition-colors ${
              listening
                ? 'bg-rose-500 text-white animate-pulse'
                : 'text-slate-700 hover:bg-white/25'
            }`}
            aria-label="Voice search"
            title="Voice Song Search"
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <button
            type="submit"
            disabled={isLoading || !localQuery.trim()}
            className="h-8 px-3.5 rounded-full crystal-orb-active text-amber-900 text-xs font-bold inline-flex items-center justify-center shrink-0 disabled:opacity-45 active:scale-95 transition-transform"
          >
            {isLoading && isSearchingView ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <span>Play</span>
            )}
          </button>
        </form>

        {/* Live Autocomplete Dropdown */}
        {inputFocused && suggestions.length > 0 && (
          <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 rounded-2xl crystal-glass-strong overflow-hidden divide-y divide-white/25">
            {suggestions.map((item) => (
              <button
                key={item}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setLocalQuery(item);
                  submitMusicSearch(item);
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-semibold text-[#0F172A] hover:bg-white/25 flex items-center gap-2.5"
              >
                <Search className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span className="truncate">{item}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Single Clean Ultra-Transparent Mood Row */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {MUSIC_MOODS.map((mood) => {
          const active = selectedMood === mood && !isSearchingView;
          return (
            <button
              key={mood}
              type="button"
              onClick={() => {
                setLocalQuery('');
                onSelectMood(mood);
              }}
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                active
                  ? 'crystal-orb-active text-amber-900'
                  : 'crystal-sheer text-[#0F172A] hover:bg-white/20'
              }`}
            >
              {mood}
            </button>
          );
        })}
      </div>

      {/* ADAPTIVE PHONE & TABLET GRID — During search on mobile, Songs List appears FIRST immediately below the search bar! */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Crystal Hi-Fi Turntable Deck (Ultra-Sheer Optical Shisha Glass) */}
        <section
          className={`lg:col-span-5 relative rounded-[2rem] crystal-sheer overflow-hidden p-4 sm:p-6 ${
            isSearchingView ? 'order-2 lg:order-1' : 'order-1'
          }`}
        >
          {/* Whisper-thin translucent artwork glow inside deck */}
          {activeTrack && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-15">
              <img
                src={displayArtwork}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-150 blur-3xl saturate-150"
              />
            </div>
          )}

          <div className="relative z-10 space-y-4 sm:space-y-5">
            {activeTrack ? (
              <>
                {/* Top Deck Switch: Song / Video + EQ Tag */}
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 p-1 rounded-full crystal-sheer">
                    <span className="px-3 py-1 rounded-full crystal-orb-active text-amber-900 text-[11px] font-extrabold inline-flex items-center gap-1">
                      <Music2 className="w-3 h-3" />
                      <span>Song</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onWatchMusicVideo(activeTrack)}
                      className="px-3 py-1 rounded-full text-[11px] font-bold text-[#0F172A] hover:bg-white/20 inline-flex items-center gap-1 transition-colors"
                    >
                      <Film className="w-3 h-3" />
                      <span>Video</span>
                    </button>
                  </div>

                  <span className="px-2.5 py-1 rounded-full crystal-sheer text-[10px] font-mono font-bold text-amber-900 inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-600" />
                    <span>HI-FI · {eqPreset.toUpperCase()}</span>
                  </span>
                </div>

                {/* ROTATING OPTICAL CRYSTAL VINYL DISC ARTWORK */}
                <div className="relative py-1.5 flex items-center justify-center">
                  <div
                    className={`absolute w-56 h-56 sm:w-64 sm:h-64 rounded-full bg-gradient-to-tr from-cyan-300/30 via-amber-200/20 to-fuchsia-300/25 blur-xl transition-opacity duration-500 ${
                      isPlaying ? 'opacity-85 scale-105' : 'opacity-35 scale-95'
                    }`}
                    aria-hidden="true"
                  />

                  <div className="relative w-52 h-52 sm:w-60 sm:h-60 rounded-full p-2 crystal-sheer flex items-center justify-center">
                    <div
                      className={`relative w-full h-full rounded-full overflow-hidden border border-white/75 shadow-[0_12px_28px_-10px_rgba(15,23,42,0.22)] ${
                        isPlaying ? 'animate-[spin_18s_linear_infinite]' : ''
                      }`}
                    >
                      <img
                        src={displayArtwork}
                        alt={activeTrack.title}
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImgSrc(activeTrack.fallbackThumbnail)}
                        className="w-full h-full object-cover opacity-95"
                      />
                      <div
                        className="absolute inset-3 rounded-full border border-white/25 pointer-events-none"
                        aria-hidden="true"
                      />
                      <div
                        className="absolute inset-8 rounded-full border border-white/20 pointer-events-none"
                        aria-hidden="true"
                      />
                      <div className="absolute inset-0 crystal-sheen pointer-events-none" />
                    </div>

                    {/* Champagne-Gold Crystal Center Spindle */}
                    <span
                      className="absolute w-11 h-11 rounded-full crystal-orb flex items-center justify-center border border-white/90"
                      aria-hidden="true"
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-cyan-400 border border-white" />
                    </span>
                  </div>
                </div>

                {/* Title & Artist */}
                <div className="text-center space-y-1 px-2">
                  <h2 className="text-base sm:text-xl font-extrabold text-[#0F172A] leading-tight line-clamp-2 tracking-tight">
                    {activeTrack.title}
                  </h2>
                  <p className="text-xs font-semibold text-slate-700 truncate inline-flex items-center gap-1.5 justify-center">
                    <Headphones className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>{activeTrack.channel}</span>
                  </p>
                </div>

                {/* Soundwave Visualizer + Vivid Neon Scrubber */}
                <div className="space-y-2">
                  <div className="h-6 flex items-end justify-between gap-1 px-1" aria-hidden="true">
                    {WAVE_BAR_HEIGHTS.map((h, i) => {
                      const barPct = (i / (WAVE_BAR_HEIGHTS.length - 1)) * 100;
                      const passed = barPct <= progressPct;
                      return (
                        <span
                          key={i}
                          className={`flex-1 rounded-full transition-all duration-300 ${
                            passed
                              ? 'bg-gradient-to-t from-cyan-500 via-sky-400 to-amber-300 shadow-[0_0_8px_rgba(34,211,238,0.65)]'
                              : 'bg-white/30'
                          } ${isPlaying ? 'animate-pulse' : ''}`}
                          style={{
                            height: `${isPlaying ? h : Math.max(22, Math.round(h * 0.45))}%`,
                            animationDelay: `${(i % 5) * 110}ms`,
                          }}
                        />
                      );
                    })}
                  </div>

                  <div className="relative flex items-center h-5">
                    <div className="w-full h-1.5 rounded-full bg-slate-900/12 relative">
                      <div
                        className="h-full rounded-full neon-progress-fill transition-[width] duration-150"
                        style={{ width: `${progressPct}%` }}
                      />
                      <span
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full neon-progress-thumb pointer-events-none"
                        style={{ left: `${progressPct}%` }}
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

                  <div className="flex justify-between text-[11px] font-mono tabular-nums font-bold text-slate-700">
                    <span>{formatTimecode(currentTime)}</span>
                    <span>{duration > 0 ? formatTimecode(duration) : activeTrack.duration}</span>
                  </div>
                </div>

                {/* Floating Crystal Orb Transport Deck */}
                <div className="flex items-center justify-center gap-3.5 pt-0.5">
                  <button
                    type="button"
                    onClick={onToggleShuffle}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                      shuffleMode
                        ? 'crystal-orb-active text-amber-800'
                        : 'crystal-orb text-[#0F172A]'
                    }`}
                    aria-label="Shuffle"
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={onPrevTrack}
                    className="w-11 h-11 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center transition-transform active:scale-95 hover:scale-105"
                    aria-label="Previous track"
                  >
                    <SkipBack className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={onTogglePlay}
                    className="w-15 h-15 rounded-full crystal-orb-active text-amber-800 flex items-center justify-center transition-transform active:scale-95 hover:scale-105 shadow-[0_12px_28px_-8px_rgba(217,119,6,0.38)]"
                    aria-label={isPlaying ? 'Pause music' : 'Play music'}
                  >
                    {isPlaying ? (
                      <Pause className="w-7 h-7 fill-current" />
                    ) : (
                      <Play className="w-7 h-7 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onNextTrack}
                    className="w-11 h-11 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center transition-transform active:scale-95 hover:scale-105"
                    aria-label="Next track"
                  >
                    <SkipForward className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={onToggleRepeat}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                      repeatTrack
                        ? 'crystal-orb-active text-amber-800'
                        : 'crystal-orb text-[#0F172A]'
                    }`}
                    aria-label="Repeat track"
                  >
                    <Repeat className="w-4 h-4" />
                  </button>
                </div>

                {/* Equalizer Presets + Volume */}
                <div className="pt-2.5 border-t border-white/30 space-y-2.5">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    <Sliders className="w-3.5 h-3.5 text-amber-700 shrink-0 mr-0.5" />
                    {EQ_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setEqPreset(preset.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 transition-all ${
                          eqPreset === preset.id
                            ? 'crystal-orb-active text-amber-900'
                            : 'crystal-sheer text-[#0F172A]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onChangeVolume(volume === 0 ? 85 : 0)}
                      className="p-1.5 rounded-full hover:bg-white/25 text-slate-800"
                      aria-label="Toggle mute"
                    >
                      {volume === 0 ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={volume}
                      onChange={(e) => onChangeVolume(Number(e.target.value))}
                      aria-label="Music volume"
                      className="flex-1 h-1.5 accent-cyan-500 cursor-pointer"
                    />
                    <span className="text-[11px] font-mono tabular-nums font-bold text-slate-700 w-9 text-right">
                      {volume}%
                    </span>
                  </div>
                </div>
              </>
            ) : (
              /* Ultra-Transparent Ready Deck */
              <div className="py-8 text-center space-y-3.5">
                <div className="relative w-24 h-24 mx-auto rounded-full crystal-orb-active flex items-center justify-center">
                  <Disc3 className="w-12 h-12 text-amber-700 animate-[spin_10s_linear_infinite]" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-extrabold text-[#0F172A]">Premium+ Hi-Fi Music</h2>
                  <p className="text-xs text-slate-700 max-w-xs mx-auto leading-relaxed">
                    Search any song above or tap a track to play ad-free with rotating crystal vinyl
                    &amp; lock-screen controls.
                  </p>
                </div>
                {tracks[0] && (
                  <button
                    type="button"
                    onClick={() => onSelectTrack(tracks[0])}
                    className="min-h-[40px] px-5 rounded-full crystal-orb-active text-amber-900 text-xs font-extrabold inline-flex items-center gap-2 hover:scale-105 transition-transform"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Play Top Hit</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right (or First during Mobile Search): Frameless Ultra-Transparent Quick Picks & Songs List */}
        <div
          className={`lg:col-span-7 space-y-5 ${
            isSearchingView ? 'order-1 lg:order-2' : 'order-2'
          }`}
        >
          {/* Compact Inline Now-Playing Bar when actively searching on mobile */}
          {isSearchingView && activeTrack && (
            <div className="lg:hidden flex items-center gap-3 px-3 py-2 rounded-2xl crystal-sheer">
              <TrackThumb track={activeTrack} active={true} playing={isPlaying} />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-amber-900 truncate">{activeTrack.title}</div>
                <div className="text-[11px] text-slate-700 truncate">{activeTrack.channel}</div>
              </div>
              <button
                type="button"
                onClick={onTogglePlay}
                className="w-9 h-9 rounded-full crystal-orb-active text-amber-900 flex items-center justify-center shrink-0"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onNextTrack}
                className="w-9 h-9 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center shrink-0"
                aria-label="Next song"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Quick Picks — Ultra-Transparent Floating Artwork Tiles (Zero heavy milky box!) */}
          {!isLoading && quickPicks.length > 0 && !isSearchingView && (
            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-extrabold text-[#0F172A] tracking-tight">Quick Picks</h2>
                <span className="text-[11px] font-semibold text-slate-600">Ad-Free Live</span>
              </div>
              <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                {quickPicks.map((track) => {
                  const isCurrent = activeTrack?.id === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onSelectTrack(track)}
                      className={`group w-30 sm:w-34 shrink-0 text-left rounded-2xl p-1.5 transition-all ${
                        isCurrent
                          ? 'crystal-orb-active'
                          : 'crystal-sheer hover:-translate-y-0.5'
                      }`}
                    >
                      <div className="relative aspect-square w-full rounded-xl overflow-hidden border border-white/50 bg-transparent">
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
                          className="w-full h-full object-cover opacity-92 group-hover:opacity-100 group-hover:scale-[1.04] transition-all duration-200"
                        />
                        <div className="absolute inset-0 crystal-sheen pointer-events-none" />
                        <div
                          className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                            isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          <span className="w-9 h-9 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center">
                            {isCurrent && isPlaying ? (
                              <LiveEqBars playing={true} />
                            ) : (
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            )}
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 px-0.5">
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

          {/* Frameless Ultra-Transparent Songs List (ZERO milky container box, ZERO "results for" banner!) */}
          <section className="crystal-sheer rounded-3xl p-2.5 sm:p-4 space-y-1.5">
            {!isSearchingView && (
              <div className="px-2 pb-2 flex items-center justify-between border-b border-white/30">
                <h3 className="text-sm font-extrabold text-[#0F172A]">
                  {selectedMood === 'All' ? 'Top Charts & Trending' : `${selectedMood} Hits`}
                </h3>
                <span className="text-xs text-slate-600 tabular-nums font-medium">
                  {isLoading ? 'Loading...' : `${listTracks.length} songs`}
                </span>
              </div>
            )}

            {isLoading ? (
              <div className="space-y-2 pt-1">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-2 rounded-2xl animate-pulse">
                    <div className="w-12 h-12 rounded-2xl bg-white/18 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 bg-white/22 rounded w-3/4" />
                      <div className="h-3 bg-white/14 rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : listTracks.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-700">
                No matching song found. Try another song name or artist above.
              </div>
            ) : (
              <div className="divide-y divide-white/22">
                {listTracks.map((track, idx) => {
                  const isCurrent = activeTrack?.id === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`py-2 px-1.5 sm:px-2 rounded-2xl flex items-center gap-2.5 sm:gap-3 transition-colors ${
                        isCurrent ? 'bg-white/16' : 'hover:bg-white/12'
                      }`}
                    >
                      <span className="w-5 text-[11px] font-mono font-bold text-slate-600 text-center shrink-0 tabular-nums">
                        {isCurrent ? <LiveEqBars playing={isPlaying} /> : idx + 1}
                      </span>

                      <button
                        type="button"
                        onClick={() => onSelectTrack(track)}
                        className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 text-left"
                      >
                        <TrackThumb track={track} active={isCurrent} playing={isPlaying} />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-[13.5px] sm:text-sm font-bold truncate ${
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
                      </button>

                      {onAddToQueue && (
                        <button
                          type="button"
                          onClick={() => onAddToQueue(track)}
                          className="p-2 rounded-full hover:bg-white/25 text-slate-700 hover:text-amber-800 shrink-0"
                          title="Add to Queue"
                          aria-label="Add to Queue"
                        >
                          <ListPlus className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onWatchMusicVideo(track)}
                        className="p-2 rounded-full hover:bg-white/25 text-slate-700 hover:text-amber-800 shrink-0"
                        title="Watch Music Video in 4K MX Player"
                        aria-label="Watch video"
                      >
                        <Film className="w-4 h-4" />
                      </button>

                      <span className="text-[11px] font-mono tabular-nums text-slate-600 shrink-0 min-w-[34px] text-right">
                        {track.duration}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
