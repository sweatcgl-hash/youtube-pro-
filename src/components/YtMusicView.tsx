import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Coffee,
  Dumbbell,
  Film,
  Flame,
  Headphones,
  Heart,
  ListPlus,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Moon,
  Music2,
  Palette,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  MUSIC_PLATFORM_HUBS,
  type MusicPlatformId,
} from '../data/musicHubs';
import { type VideoItem } from '../data/videos';
import {
  ACOUSTIC_PRESETS,
  getAcousticPreset,
  playAcousticModeEngagePulse,
  type AcousticPresetId,
} from '../lib/audioFxEngine';
import { formatTimecode } from '../lib/ytApi';
import { COSMIC_THEMES, CosmicMusicStage } from './CosmicMusicStage';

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
  selectedPlatform: MusicPlatformId;
  selectedMood: string;
  searchQuery: string;
  onSelectPlatform: (platform: MusicPlatformId) => void;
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
  onRefreshMusic: () => void;
  isRefreshing?: boolean;
  onLoadMoreMusic: () => void;
  loadingMore?: boolean;
  hasMore?: boolean;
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

function renderMoodIcon(mood: string) {
  const key = mood.toLowerCase();
  if (key === 'all') return <Sparkles className="w-4 h-4" />;
  if (key.includes('bolly') || key.includes('hindi')) return <Film className="w-4 h-4" />;
  if (key.includes('punjab') || key.includes('party')) return <Flame className="w-4 h-4" />;
  if (key.includes('roman') || key.includes('love')) return <Heart className="w-4 h-4" />;
  if (key.includes('devot') || key.includes('bhakti')) return <Sparkles className="w-4 h-4" />;
  if (key.includes('work') || key.includes('gym')) return <Dumbbell className="w-4 h-4" />;
  if (key.includes('lo-fi') || key.includes('lofi') || key.includes('chill')) return <Coffee className="w-4 h-4" />;
  if (key.includes('night') || key.includes('sad')) return <Moon className="w-4 h-4" />;
  if (key.includes('8d') || key.includes('live')) return <Radio className="w-4 h-4" />;
  return <Music2 className="w-4 h-4" />;
}

function LiveEqBars({ playing }: { playing: boolean }) {
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5" aria-hidden="true">
      <span
        className={`w-[2.5px] rounded-full bg-amber-400 transition-all ${
          playing ? 'animate-pulse h-3.5' : 'h-1.5'
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full bg-cyan-400 transition-all ${
          playing ? 'animate-bounce h-2.5' : 'h-2'
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full bg-amber-300 transition-all ${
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
    <div className="relative w-12 h-12 rounded-2xl overflow-hidden border border-white/75 bg-transparent shrink-0 shadow-[0_6px_14px_-6px_rgba(14,116,144,0.34)]">
      <img
        src={src}
        alt={track.title}
        referrerPolicy="no-referrer"
        onError={() => {
          if (src !== track.fallbackThumbnail) setSrc(track.fallbackThumbnail);
        }}
        className="w-full h-full object-cover opacity-94"
      />
      <div className="absolute inset-0 crystal-sheen pointer-events-none" />
      {active && (
        <div className="absolute inset-0 bg-slate-950/35 backdrop-blur-[1px] flex items-center justify-center">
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
  selectedPlatform,
  selectedMood,
  searchQuery,
  onSelectPlatform,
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
  onLoadMoreMusic,
  loadingMore = false,
  hasMore = true,
}: YtMusicViewProps) {
  const activeHub =
    MUSIC_PLATFORM_HUBS.find((h) => h.id === selectedPlatform) || MUSIC_PLATFORM_HUBS[0];
  const [heroImgSrc, setHeroImgSrc] = useState<string | null>(null);
  const [eqPresetId, setEqPresetId] = useState<AcousticPresetId>('8D Audio');
  const [fxFeedback, setFxFeedback] = useState<string | null>(null);
  const [themeIndex, setThemeIndex] = useState(0);
  const [wingStyleIndex, setWingStyleIndex] = useState(0);
  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [inputFocused, setInputFocused] = useState(false);
  const [listening, setListening] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const scrollSentinelRef = useRef<HTMLDivElement | null>(null);
  const fxTimerRef = useRef<number | null>(null);
  const baseVolumeRef = useRef<number>(volume);
  const onLoadMoreRef = useRef(onLoadMoreMusic);
  onLoadMoreRef.current = onLoadMoreMusic;

  const activePreset = getAcousticPreset(eqPresetId);
  const activeTheme = COSMIC_THEMES[themeIndex % COSMIC_THEMES.length];

  // Auto-change Cosmic Universe Theme smoothly every 4.5 seconds!
  useEffect(() => {
    const id = window.setInterval(() => {
      setThemeIndex((prev) => (prev + 1) % COSMIC_THEMES.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, []);

  // Auto-morph Side Headphone / Butterfly Crystal Wings every 3.8 seconds!
  useEffect(() => {
    const id = window.setInterval(() => {
      setWingStyleIndex((prev) => (prev + 1) % 5);
    }, 3800);
    return () => window.clearInterval(id);
  }, []);

  // Shift Cosmic Theme & Wing shape immediately on track switch for extra magic!
  useEffect(() => {
    if (!activeTrack) return;
    setThemeIndex((prev) => (prev + 1) % COSMIC_THEMES.length);
    setWingStyleIndex((prev) => (prev + 1) % 5);
  }, [activeTrack?.id]);

  // Automatic YouTube Music Infinite Scroll (ZERO "Load More" button!)
  useEffect(() => {
    const el = scrollSentinelRef.current;
    if (!el || !hasMore || loadingMore || isLoading || tracks.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMoreRef.current();
        }
      },
      { rootMargin: '950px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, isLoading, tracks.length]);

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

  const handleSelectAcousticPreset = (id: AcousticPresetId) => {
    const preset = getAcousticPreset(id);
    setEqPresetId(id);

    // 1. Trigger real Web Audio tactile acoustic pulse (Sub-bass / 8D stereo pan / Studio chime)
    playAcousticModeEngagePulse(preset);

    // 2. Apply real live playback volume headroom lift (e.g., Deep Bass +12, Concert +8, 3D +6, Studio flat)
    const nextVol = Math.max(25, Math.min(100, baseVolumeRef.current + preset.volumeBoost));
    if (volume > 0 && nextVol !== volume) {
      onChangeVolume(nextVol);
    }

    // 3. Immediately shift cosmic wing sculpture & show active FX confirmation
    setWingStyleIndex((prev) => (prev + 1) % 5);
    setFxFeedback(`${preset.label} · ${preset.tagline}`);
    if (fxTimerRef.current) window.clearTimeout(fxTimerRef.current);
    fxTimerRef.current = window.setTimeout(() => setFxFeedback(null), 2200);
  };

  const handleManualVolume = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(100, nextVol));
    baseVolumeRef.current = clamped;
    onChangeVolume(clamped);
  };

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
  const quickPicks = isSearchingView ? [] : tracks.slice(0, 8);
  const listTracks = isSearchingView
    ? tracks
    : tracks.length > 8
      ? tracks.slice(8)
      : tracks;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="relative space-y-4 sm:space-y-5">
      {/* Ultra-sheer ambient cosmic tint behind YT Music */}
      <div
        className="fixed inset-0 -z-10 pointer-events-none overflow-hidden opacity-[0.22] transition-all duration-[1800ms]"
        style={{ background: activeTheme.deckBg }}
        aria-hidden="true"
      />

      {/* INLINE CRYSTAL YT MUSIC SEARCH BAR WITH ROUND 3D ORB CONTROLS (ZERO capsule buttons!) */}
      <div className="relative z-20">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitMusicSearch(localQuery);
          }}
          className="flex items-center gap-2 h-12 rounded-full crystal-sheer px-3.5 focus-within:border-white/95 shadow-[0_10px_24px_-12px_rgba(14,116,144,0.28)] transition-all"
        >
          <Search className="w-4 h-4 text-slate-700 shrink-0" />
          <input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            value={localQuery}
            onFocus={() => setInputFocused(true)}
            onBlur={() => window.setTimeout(() => setInputFocused(false), 180)}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="Search songs, bhajans, artists, albums..."
            className="flex-1 min-w-0 bg-transparent text-[16px] sm:text-sm font-medium text-[#0F172A] placeholder:text-slate-600 focus:outline-none select-text touch-auto"
          />
          {localQuery && (
            <button
              type="button"
              onClick={() => {
                setLocalQuery('');
                setSuggestions([]);
                onClearSearch();
              }}
              className="w-9 h-9 rounded-full crystal-orb text-slate-700 flex items-center justify-center shrink-0"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={toggleVoiceSearch}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all ${
              listening
                ? 'crystal-live-active text-rose-700 animate-pulse'
                : 'crystal-orb text-slate-800'
            }`}
            aria-label="Voice search"
            title="Voice Song Search"
          >
            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
          <button
            type="submit"
            disabled={isLoading || !localQuery.trim()}
            className="w-9 h-9 rounded-full crystal-orb-active text-amber-950 flex items-center justify-center shrink-0 disabled:opacity-45"
            aria-label="Search songs"
            title="Search Songs"
          >
            {isLoading && isSearchingView ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowRight className="w-4 h-4" />
            )}
          </button>
        </form>

        {/* Live Autocomplete Dropdown */}
        {inputFocused && suggestions.length > 0 && (
          <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 rounded-2xl crystal-glass-strong overflow-hidden divide-y divide-white/30">
            {suggestions.map((item) => (
              <button
                key={item}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setLocalQuery(item);
                  submitMusicSearch(item);
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-semibold text-[#0F172A] hover:bg-white/30 flex items-center gap-2.5"
              >
                <Search className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span className="truncate">{item}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SCROLLABLE ALL-IN-ONE FREE MUSIC & AUDIO PLATFORM ORBS (YT Music · Kuku FM · Spotify · JioSaavn · Gaana · Wynk · Apple Music — 100% ROUND!) */}
      <div className="space-y-1.5">
        <div
          className="flex items-start gap-3 overflow-x-auto no-scrollbar px-1 py-1"
          aria-label="Free music and audiobook hubs"
        >
          {MUSIC_PLATFORM_HUBS.map((hub) => {
            const isSelected = selectedPlatform === hub.id && !isSearchingView;
            return (
              <button
                key={hub.id}
                type="button"
                onClick={() => {
                  setLocalQuery('');
                  onSelectPlatform(hub.id);
                }}
                className="group flex flex-col items-center gap-1 shrink-0 min-w-[58px]"
                aria-label={`${hub.name} — ${hub.tagline}`}
                title={`${hub.name} · 100% Free`}
              >
                <span
                  className={`relative w-12 h-12 rounded-full flex items-center justify-center transition-all ${
                    isSelected
                      ? 'crystal-orb-active scale-105 ring-2 ring-amber-400/75'
                      : 'crystal-orb group-hover:scale-105'
                  }`}
                >
                  <span
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white text-[10px] font-display font-extrabold tracking-tight shadow-sm"
                    style={{
                      background: `linear-gradient(135deg, ${hub.accentFrom}, ${hub.accentTo})`,
                    }}
                  >
                    {hub.shortLabel.slice(0, 4)}
                  </span>
                </span>
                <span
                  className={`text-[10.5px] font-extrabold leading-tight whitespace-nowrap ${
                    isSelected ? 'text-amber-950' : 'text-slate-800'
                  }`}
                >
                  {hub.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* 100% ROUND 3D CRYSTAL MOOD / PROGRAM CATEGORY ORBS FOR THE ACTIVE PLATFORM */}
        <div className="flex items-start gap-3 overflow-x-auto no-scrollbar px-1 py-1">
          {activeHub.moods.map((mood) => {
            const active = selectedMood === mood && !isSearchingView;
            return (
              <button
                key={`${activeHub.id}-${mood}`}
                type="button"
                onClick={() => {
                  setLocalQuery('');
                  onSelectMood(mood);
                }}
                className="group flex flex-col items-center gap-1 shrink-0 min-w-[52px]"
                aria-label={mood}
                title={`${activeHub.name} · ${mood}`}
              >
                <span
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                    active
                      ? 'crystal-orb-active text-amber-950 scale-105'
                      : 'crystal-orb text-[#0F172A] group-hover:scale-105'
                  }`}
                >
                  {renderMoodIcon(mood)}
                </span>
                <span
                  className={`text-[10px] font-extrabold leading-tight whitespace-nowrap ${
                    active ? 'text-amber-950' : 'text-slate-800'
                  }`}
                >
                  {mood}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TOP-FIRST COSMIC UNIVERSE DECK + QUICK PICKS & SONGS */}
      <div className="grid grid-cols-1 landscape:grid-cols-12 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
        {/* COSMIC UNIVERSE 8D & 3D HI-FI PLAYER — AUTO-CHANGING UNIVERSE THEME & MORPHING WINGS */}
        <section
          className="order-1 landscape:col-span-5 landscape:sticky landscape:top-4 lg:col-span-5 lg:sticky lg:top-4 relative rounded-[2rem] overflow-hidden p-4 sm:p-5 border border-white/65 shadow-[0_24px_56px_-18px_rgba(15,23,42,0.52)] transition-all duration-[1800ms]"
          style={{ background: activeTheme.deckBg }}
        >
          <div className="relative z-10 space-y-4 sm:space-y-5 text-white">
            {activeTrack ? (
              <>
                {/* Top 100% ROUND 3D Vision Orbs: Song · Video · Cosmic Theme Switch (ZERO capsule pills!) */}
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2.5">
                    <div className="flex flex-col items-center gap-0.5">
                      <span
                        className="w-10 h-10 rounded-full vision-3d-orb-active text-white flex items-center justify-center"
                        title="Song Audio Mode"
                      >
                        <Music2 className="w-4 h-4 mx-icon-shadow" />
                      </span>
                      <span className="text-[9.5px] font-extrabold text-cyan-200 tracking-wide">
                        Song
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onWatchMusicVideo(activeTrack)}
                      className="flex flex-col items-center gap-0.5 group"
                      aria-label="Switch to music video"
                      title="Watch Music Video"
                    >
                      <span className="w-10 h-10 rounded-full vision-3d-orb text-white flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Film className="w-4 h-4 mx-icon-shadow" />
                      </span>
                      <span className="text-[9.5px] font-bold text-white/80 tracking-wide">
                        Video
                      </span>
                    </button>
                  </div>

                  {/* Round Cosmic Theme & Wing Switcher Orb (auto-cycles + 1-tap instant morph!) */}
                  <button
                    type="button"
                    onClick={() => {
                      setThemeIndex((prev) => (prev + 1) % COSMIC_THEMES.length);
                      setWingStyleIndex((prev) => (prev + 1) % 5);
                    }}
                    className="flex flex-col items-center gap-0.5 group"
                    aria-label="Change cosmic music theme"
                    title={`Theme: ${activeTheme.name} · Tap to switch`}
                  >
                    <span className="w-10 h-10 rounded-full vision-3d-orb text-amber-200 flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Palette className="w-4 h-4 mx-icon-shadow" />
                    </span>
                    <span className="text-[9.5px] font-mono font-bold text-white/80 tracking-wide">
                      {activePreset.shortLabel}
                    </span>
                  </button>
                </div>

                {/* COSMIC UNIVERSE + SHOOTING STARS + UP/DOWN SPECTRUM + AUTO-MORPHING SIDE HEADPHONE WINGS */}
                <CosmicMusicStage
                  artworkUrl={displayArtwork}
                  fallbackArtworkUrl={activeTrack.fallbackThumbnail}
                  title={activeTrack.title}
                  isPlaying={isPlaying}
                  preset={activePreset}
                  theme={activeTheme}
                  wingStyleIndex={wingStyleIndex}
                  onImageError={() => setHeroImgSrc(activeTrack.fallbackThumbnail)}
                />

                {/* Active Acoustic Mode Confirmation Line (unboxed clean typography, ZERO pill!) */}
                <div className="text-center space-y-1 px-2">
                  <h2 className="text-base sm:text-xl font-extrabold text-white leading-tight line-clamp-2 tracking-tight drop-shadow">
                    {activeTrack.title}
                  </h2>
                  <p className="text-xs font-semibold text-white/80 truncate inline-flex items-center gap-1.5 justify-center">
                    <Headphones className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                    <span>{activeTrack.channel}</span>
                  </p>
                  <div className="text-[11px] font-mono font-bold text-cyan-200/90 h-4">
                    {fxFeedback || `${activePreset.label} · ${activePreset.tagline}`}
                  </div>
                </div>

                {/* 3D Neon Timeline Scrubber */}
                <div className="space-y-1.5">
                  <div className="relative flex items-center h-6">
                    <div className="w-full h-1.5 rounded-full bg-white/25 relative">
                      <div
                        className="h-full rounded-full neon-progress-fill transition-[width] duration-150"
                        style={{ width: `${progressPct}%` }}
                      />
                      <span
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full neon-progress-thumb pointer-events-none"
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

                  <div className="flex justify-between text-[11px] font-mono tabular-nums font-bold text-white/85">
                    <span>{formatTimecode(currentTime)}</span>
                    <span>{duration > 0 ? formatTimecode(duration) : activeTrack.duration}</span>
                  </div>
                </div>

                {/* 100% ROUND 3D VISION CRYSTAL TRANSPORT ORBS */}
                <div className="flex items-center justify-center gap-3.5 pt-0.5">
                  <button
                    type="button"
                    onClick={onToggleShuffle}
                    className={`w-11 h-11 rounded-full flex items-center justify-center ${
                      shuffleMode
                        ? 'vision-3d-orb-active text-white'
                        : 'vision-3d-orb text-white/90'
                    }`}
                    aria-label="Shuffle"
                    title="Shuffle"
                  >
                    <Shuffle className="w-4 h-4 mx-icon-shadow" />
                  </button>

                  <button
                    type="button"
                    onClick={onPrevTrack}
                    className="w-12 h-12 rounded-full vision-3d-orb text-white flex items-center justify-center"
                    aria-label="Previous track"
                    title="Previous"
                  >
                    <SkipBack className="w-5 h-5 fill-current mx-icon-shadow" />
                  </button>

                  <button
                    type="button"
                    onClick={onTogglePlay}
                    className="w-16 h-16 rounded-full vision-3d-orb-active text-white flex items-center justify-center"
                    aria-label={isPlaying ? 'Pause music' : 'Play music'}
                    title={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? (
                      <Pause className="w-7 h-7 fill-current mx-icon-shadow" />
                    ) : (
                      <Play className="w-7 h-7 fill-current ml-0.5 mx-icon-shadow" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onNextTrack}
                    className="w-12 h-12 rounded-full vision-3d-orb text-white flex items-center justify-center"
                    aria-label="Next track"
                    title="Next"
                  >
                    <SkipForward className="w-5 h-5 fill-current mx-icon-shadow" />
                  </button>

                  <button
                    type="button"
                    onClick={onToggleRepeat}
                    className={`w-11 h-11 rounded-full flex items-center justify-center ${
                      repeatTrack
                        ? 'vision-3d-orb-active text-white'
                        : 'vision-3d-orb text-white/90'
                    }`}
                    aria-label="Repeat track"
                    title="Repeat"
                  >
                    <Repeat className="w-4 h-4 mx-icon-shadow" />
                  </button>
                </div>

                {/* REAL WORKING 8D / DEEP BASS / 3D / STUDIO / CONCERT / VOCAL — ALL 100% ROUND 3D ORBS! */}
                <div className="pt-3 border-t border-white/20 space-y-3.5">
                  <div className="flex items-start justify-between gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                    {ACOUSTIC_PRESETS.map((preset) => {
                      const isActive = eqPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectAcousticPreset(preset.id)}
                          className="flex flex-col items-center gap-1 shrink-0 min-w-[46px]"
                          aria-label={`${preset.label} mode`}
                          title={`${preset.label} · ${preset.tagline}`}
                        >
                          <span
                            className={`w-10 h-10 rounded-full flex items-center justify-center text-[10px] font-mono font-extrabold tracking-tight transition-all ${
                              isActive
                                ? 'vision-3d-orb-active text-white scale-105'
                                : 'vision-3d-orb text-white/85 hover:scale-105'
                            }`}
                          >
                            <span className="mx-icon-shadow">{preset.shortLabel}</span>
                          </span>
                          <span
                            className={`text-[9.5px] font-bold whitespace-nowrap ${
                              isActive ? 'text-cyan-200' : 'text-white/70'
                            }`}
                          >
                            {preset.label.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* 100% ROUND 3D VOLUME ORB CONSOLE (ZERO capsule pill!) */}
                  <div className="px-0.5 py-0.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleManualVolume(volume === 0 ? 85 : 0)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                        volume === 0
                          ? 'vision-3d-orb-active text-rose-300'
                          : 'vision-3d-orb text-white'
                      }`}
                      aria-label="Toggle mute"
                      title={volume === 0 ? 'Unmute' : 'Mute'}
                    >
                      {volume === 0 ? (
                        <VolumeX className="w-4 h-4 mx-icon-shadow" />
                      ) : volume < 45 ? (
                        <Volume1 className="w-4 h-4 mx-icon-shadow" />
                      ) : (
                        <Volume2 className="w-4 h-4 mx-icon-shadow" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleManualVolume(volume - 10)}
                      className="w-8 h-8 rounded-full vision-3d-orb text-white flex items-center justify-center shrink-0"
                      aria-label="Volume down"
                      title="Volume -10%"
                    >
                      <Minus className="w-3.5 h-3.5 mx-icon-shadow" />
                    </button>

                    <div className="relative flex-1 flex items-center h-8">
                      <div className="w-full h-2 rounded-full bg-white/22 relative">
                        <div
                          className="h-full rounded-full neon-progress-fill transition-[width] duration-150"
                          style={{ width: `${volume}%` }}
                        />
                        <span
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full neon-progress-thumb pointer-events-none"
                          style={{ left: `${volume}%` }}
                          aria-hidden="true"
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={volume}
                        onChange={(e) => handleManualVolume(Number(e.target.value))}
                        aria-label="Music volume"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleManualVolume(volume + 10)}
                      className="w-8 h-8 rounded-full vision-3d-orb text-white flex items-center justify-center shrink-0"
                      aria-label="Volume up"
                      title="Volume +10%"
                    >
                      <Plus className="w-3.5 h-3.5 mx-icon-shadow" />
                    </button>

                    <span className="text-[11px] font-mono tabular-nums font-extrabold text-white/90 min-w-[34px] text-right shrink-0">
                      {volume}%
                    </span>
                  </div>
                </div>
              </>
            ) : (
              /* COSMIC UNIVERSE READY DECK — SHOOTING STARS + MORPHING WINGS + ROUND PLAY ORB! */
              <div className="py-1 text-center space-y-2.5">
                <CosmicMusicStage
                  isPlaying={true}
                  preset={activePreset}
                  theme={activeTheme}
                  wingStyleIndex={wingStyleIndex}
                  compact={true}
                />

                <div className="flex items-center justify-between gap-3 px-1 text-left">
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-white tracking-tight truncate">
                      {activeHub.name} · Cosmic 8D
                    </h2>
                    <p className="text-[11px] text-white/75 truncate">
                      {activeHub.tagline}
                    </p>
                  </div>
                  {tracks[0] && (
                    <button
                      type="button"
                      onClick={() => onSelectTrack(tracks[0])}
                      className="w-12 h-12 rounded-full vision-3d-orb-active text-white flex items-center justify-center shrink-0 hover:scale-105 transition-transform"
                      aria-label="Play top hit"
                      title="Play Top Hit"
                    >
                      <Play className="w-5 h-5 fill-current ml-0.5 mx-icon-shadow" />
                    </button>
                  )}
                </div>

                {/* Working 8D / Deep Bass / 3D / Studio Round Orbs right on Ready Deck — sits cleanly above bottom dock! */}
                <div className="pt-2 border-t border-white/15 flex items-start justify-between gap-1.5 overflow-x-auto no-scrollbar">
                  {ACOUSTIC_PRESETS.map((preset) => {
                    const isActive = eqPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectAcousticPreset(preset.id)}
                        className="flex flex-col items-center gap-1 shrink-0 min-w-[44px]"
                        aria-label={`${preset.label} mode`}
                        title={`${preset.label} · ${preset.tagline}`}
                      >
                        <span
                          className={`w-9 h-9 rounded-full flex items-center justify-center text-[9.5px] font-mono font-extrabold ${
                            isActive
                              ? 'vision-3d-orb-active text-white scale-105'
                              : 'vision-3d-orb text-white/85'
                          }`}
                        >
                          <span className="mx-icon-shadow">{preset.shortLabel}</span>
                        </span>
                        <span
                          className={`text-[9px] font-bold ${
                            isActive ? 'text-cyan-200' : 'text-white/70'
                          }`}
                        >
                          {preset.label.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ALWAYS BELOW THE PLAYER IN PORTRAIT, RIGHT COLUMN IN HORIZONTAL/LANDSCAPE: Quick Picks + Songs List */}
        <div className="order-2 landscape:col-span-7 lg:col-span-7 space-y-5">
          {!isLoading && quickPicks.length > 0 && !isSearchingView && (
            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-extrabold text-[#0F172A] tracking-tight">Quick Picks</h2>
                <span className="text-[11px] font-bold text-slate-700">
                  {activeTheme.name} · 8D Live
                </span>
              </div>
              <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1.5 pt-0.5">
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
                      <div className="relative aspect-square w-full rounded-xl overflow-hidden border border-white/70 bg-transparent video-3d-frame">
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
                          className="w-full h-full object-cover opacity-94 group-hover:opacity-100 group-hover:scale-[1.04] transition-all duration-200"
                        />
                        <div className="absolute inset-0 crystal-sheen pointer-events-none" />
                        <div
                          className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                            isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          <span className="w-10 h-10 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center">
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
                        <div className="text-[11px] text-slate-700 truncate mt-0.5">
                          {track.channel}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Ultra-Transparent Songs List */}
          <section className="crystal-sheer rounded-3xl p-2.5 sm:p-4 space-y-1.5">
            {!isSearchingView && (
              <div className="px-2 pb-2 flex items-center justify-between border-b border-white/35">
                <div>
                  <h3 className="text-sm font-extrabold text-[#0F172A]">
                    {selectedMood === 'All'
                      ? `${activeHub.name} · Free Top Picks`
                      : `${activeHub.name} · ${selectedMood}`}
                  </h3>
                  <p className="text-[11px] text-slate-700">{activeHub.tagline}</p>
                </div>
                <span className="text-xs text-slate-700 tabular-nums font-semibold">
                  {isLoading ? 'Loading...' : `${listTracks.length} tracks`}
                </span>
              </div>
            )}

            {isLoading ? (
              <div className="space-y-2 pt-1">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-2 rounded-2xl animate-pulse">
                    <div className="w-12 h-12 rounded-2xl bg-white/22 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 bg-white/25 rounded w-3/4" />
                      <div className="h-3 bg-white/16 rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : listTracks.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-700">
                No matching song found. Try another song name or artist above.
              </div>
            ) : (
              <div className="divide-y divide-white/25">
                {listTracks.map((track, idx) => {
                  const isCurrent = activeTrack?.id === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`py-2 px-1.5 sm:px-2 rounded-2xl flex items-center gap-2.5 sm:gap-3 transition-colors ${
                        isCurrent ? 'bg-white/22' : 'hover:bg-white/14'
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
                              isCurrent ? 'text-amber-900' : 'text-[#0F172A]'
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
                          className="w-8 h-8 rounded-full crystal-orb text-slate-800 hover:text-amber-900 flex items-center justify-center shrink-0"
                          title="Add to Queue"
                          aria-label="Add to Queue"
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onWatchMusicVideo(track)}
                        className="w-8 h-8 rounded-full crystal-orb text-slate-800 hover:text-amber-900 flex items-center justify-center shrink-0"
                        title="Watch Music Video in 4K MX Player"
                        aria-label="Watch video"
                      >
                        <Film className="w-3.5 h-3.5" />
                      </button>

                      <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-700 shrink-0 min-w-[34px] text-right">
                        {track.duration}
                      </span>
                    </div>
                  );
                })}
                {listTracks.length > 0 && hasMore && (
                  <div ref={scrollSentinelRef} className="pt-2 space-y-2" aria-hidden="true">
                    {loadingMore &&
                      Array.from({ length: 3 }).map((_, idx) => (
                        <div
                          key={idx}
                          className="h-16 rounded-2xl bg-white/18 animate-pulse border border-white/40"
                        />
                      ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
