import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Disc3,
  Flame,
  Globe,
  Heart,
  Loader2,
  MapPin,
  Mic2,
  Minus,
  Music2,
  Newspaper,
  Palette,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  RADIO_CATEGORIES,
  type RadioCategoryId,
  type RadioStation,
} from '../data/musicHubs';
import {
  ACOUSTIC_PRESETS,
  getAcousticPreset,
  type AcousticPresetId,
} from '../lib/audioFxEngine';
import { COSMIC_THEMES, CosmicMusicStage } from './CosmicMusicStage';

interface RadioHubViewProps {
  stations: RadioStation[];
  isLoading: boolean;
  selectedCategory: RadioCategoryId;
  searchQuery: string;
  activeStation: RadioStation | null;
  isPlaying: boolean;
  isBuffering: boolean;
  statusMessage: string | null;
  eqPresetId: AcousticPresetId;
  volume: number;
  favoriteIds: Set<string>;
  onSelectCategory: (category: RadioCategoryId) => void;
  onSearchRadio: (query: string) => void;
  onClearSearch: () => void;
  onPlayStation: (station: RadioStation) => void;
  onTogglePlay: () => void;
  onNextStation: () => void;
  onPrevStation: () => void;
  onToggleFavorite: (stationId: string) => void;
  onSelectEqPreset: (id: AcousticPresetId) => void;
  onChangeVolume: (vol: number) => void;
}

function renderRadioCatIcon(cat: RadioCategoryId) {
  switch (cat) {
    case 'Hindi Music':
      return <Music2 className="w-4 h-4" />;
    case 'Music FM':
      return <Radio className="w-4 h-4" />;
    case 'Remix':
      return <Disc3 className="w-4 h-4" />;
    case 'Bhakti':
      return <Sparkles className="w-4 h-4" />;
    case 'Ghazal':
      return <Mic2 className="w-4 h-4" />;
    case 'News & Sports':
      return <Newspaper className="w-4 h-4" />;
    case 'Bhojpuri':
      return <Flame className="w-4 h-4" />;
    case 'Haryanvi':
      return <Flame className="w-4 h-4" />;
    case 'Regional':
      return <MapPin className="w-4 h-4" />;
    case 'English':
      return <Globe className="w-4 h-4" />;
    case 'All':
    default:
      return <Radio className="w-4 h-4" />;
  }
}

function LiveSignalBars({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5" aria-hidden="true">
      <span
        className={`w-[2.5px] rounded-full bg-emerald-400 transition-all ${
          active ? 'animate-pulse h-3.5' : 'h-1.5'
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full bg-cyan-300 transition-all ${
          active ? 'animate-bounce h-2.5' : 'h-2'
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full bg-amber-300 transition-all ${
          active ? 'animate-pulse h-3' : 'h-1'
        }`}
      />
    </span>
  );
}

export function RadioHubView({
  stations,
  isLoading,
  selectedCategory,
  searchQuery,
  activeStation,
  isPlaying,
  isBuffering,
  statusMessage,
  eqPresetId,
  volume,
  favoriteIds,
  onSelectCategory,
  onSearchRadio,
  onClearSearch,
  onPlayStation,
  onTogglePlay,
  onNextStation,
  onPrevStation,
  onToggleFavorite,
  onSelectEqPreset,
  onChangeVolume,
}: RadioHubViewProps) {
  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [themeIndex, setThemeIndex] = useState(2);
  const [wingStyleIndex, setWingStyleIndex] = useState(1);
  const [fxFeedback, setFxFeedback] = useState<string | null>(null);

  const fxTimerRef = useRef<number | null>(null);
  const lastWheelTuneRef = useRef<number>(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const activePreset = getAcousticPreset(eqPresetId);
  const activeTheme = COSMIC_THEMES[themeIndex % COSMIC_THEMES.length];

  useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  // Auto-cycle Cosmic Radio Universe theme every 4.5s
  useEffect(() => {
    const id = window.setInterval(() => {
      setThemeIndex((prev) => (prev + 1) % COSMIC_THEMES.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, []);

  // Auto-morph Side Headphone / Butterfly Crystal Wings every 3.8s
  useEffect(() => {
    const id = window.setInterval(() => {
      setWingStyleIndex((prev) => (prev + 1) % 5);
    }, 3800);
    return () => window.clearInterval(id);
  }, []);

  // Shift theme & wings immediately when tuning to a new Radio station!
  useEffect(() => {
    if (!activeStation) return;
    setThemeIndex((prev) => (prev + 1) % COSMIC_THEMES.length);
    setWingStyleIndex((prev) => (prev + 1) % 5);
  }, [activeStation?.id]);

  // Scroll / Wheel on the Radio Studio Stage tunes Next / Previous Channel smoothly!
  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (stations.length < 2) return;
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(delta) < 26) return;
    const now = Date.now();
    if (now - lastWheelTuneRef.current < 420) return;
    lastWheelTuneRef.current = now;
    e.preventDefault();
    if (delta > 0) {
      onNextStation();
    } else {
      onPrevStation();
    }
  };

  // Touch Swipe (up/down or left/right) on the Radio Studio Stage tunes Next / Previous Channel!
  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || stations.length < 2) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < 44) return;
    if (absY >= absX) {
      if (dy < 0) onNextStation();
      else onPrevStation();
    } else {
      if (dx < 0) onNextStation();
      else onPrevStation();
    }
  };

  const handlePickEq = (id: AcousticPresetId) => {
    onSelectEqPreset(id);
    const preset = getAcousticPreset(id);
    setWingStyleIndex((prev) => (prev + 1) % 5);
    setFxFeedback(`${preset.label} · ${preset.tagline}`);
    if (fxTimerRef.current) window.clearTimeout(fxTimerRef.current);
    fxTimerRef.current = window.setTimeout(() => setFxFeedback(null), 2200);
  };

  const displayStation = activeStation || stations[0] || null;
  const currentStationIdx = displayStation
    ? stations.findIndex((s) => s.id === displayStation.id)
    : -1;
  const isFav = displayStation ? favoriteIds.has(displayStation.id) : false;

  return (
    <div className="relative space-y-4 sm:space-y-5">
      {/* Ultra-sheer ambient cosmic tint behind Radio Studio */}
      <div
        className="fixed inset-0 -z-10 pointer-events-none overflow-hidden opacity-[0.22] transition-all duration-[1800ms]"
        style={{ background: activeTheme.deckBg }}
        aria-hidden="true"
      />

      {/* INLINE CRYSTAL RADIO SEARCH BAR WITH 100% ROUND 3D ORBS (ZERO capsule buttons!) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const clean = localQuery.trim();
          if (!clean) onClearSearch();
          else onSearchRadio(clean);
        }}
        className="flex items-center gap-2 h-12 rounded-full crystal-sheer px-3.5 focus-within:border-white/95 shadow-[0_10px_24px_-12px_rgba(14,116,144,0.28)] transition-all"
      >
        <Radio className="w-4 h-4 text-rose-600 shrink-0" />
        <input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={localQuery}
          onChange={(e) => setLocalQuery(e.target.value)}
          placeholder="Search Hindi FM, Bhojpuri, Bhakti, Ghazal, News..."
          className="flex-1 min-w-0 bg-transparent text-[16px] sm:text-sm font-medium text-[#0F172A] placeholder:text-slate-600 focus:outline-none select-text touch-auto"
        />
        {localQuery && (
          <button
            type="button"
            onClick={() => {
              setLocalQuery('');
              onClearSearch();
            }}
            className="w-9 h-9 rounded-full crystal-orb text-slate-700 flex items-center justify-center shrink-0"
            aria-label="Clear radio search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="submit"
          disabled={isLoading || !localQuery.trim()}
          className="w-9 h-9 rounded-full crystal-orb-active text-amber-950 flex items-center justify-center shrink-0 disabled:opacity-45"
          aria-label="Search radio stations"
          title="Search Radio Stations"
        >
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
        </button>
      </form>

      {/* 100% ROUND 3D CRYSTAL INDIAN RADIO CATEGORY ORBS (Hindi · FM · Remix · Bhakti · Ghazal · News · Bhojpuri · Haryanvi · Regional · English) */}
      <div className="flex items-start gap-3 overflow-x-auto no-scrollbar px-1 py-1.5">
        {RADIO_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.id && !searchQuery.trim();
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setLocalQuery('');
                onSelectCategory(cat.id);
              }}
              className="group flex flex-col items-center gap-1 shrink-0 min-w-[56px]"
              aria-label={cat.label}
              title={cat.label}
            >
              <span
                className={`w-11 h-11 rounded-full flex items-center justify-center transition-all ${
                  active
                    ? 'crystal-orb-active text-amber-950 scale-105'
                    : 'crystal-orb text-[#0F172A] group-hover:scale-105'
                }`}
              >
                {renderRadioCatIcon(cat.id)}
              </span>
              <span
                className={`text-[10.5px] font-extrabold leading-tight whitespace-nowrap ${
                  active ? 'text-amber-950' : 'text-slate-800'
                }`}
              >
                {cat.shortLabel}
              </span>
            </button>
          );
        })}
      </div>

      {/* COSMIC RADIO FM TUNER DECK (SCROLL / SWIPE TO CHANGE CHANNEL!) + LIVE STATIONS DIRECTORY */}
      <div className="grid grid-cols-1 landscape:grid-cols-12 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
        <section
          onWheel={handleStageWheel}
          onTouchStart={handleStageTouchStart}
          onTouchEnd={handleStageTouchEnd}
          className="order-1 landscape:col-span-5 landscape:sticky landscape:top-4 lg:col-span-5 lg:sticky lg:top-4 relative rounded-[2rem] overflow-hidden p-3.5 sm:p-5 border border-white/65 shadow-[0_24px_56px_-18px_rgba(15,23,42,0.52)] transition-all duration-[1800ms] touch-pan-x"
          style={{ background: activeTheme.deckBg }}
          aria-label="Live FM Radio Tuner Deck — Scroll or swipe to change channel"
        >
          <div className="relative z-10 space-y-2.5 sm:space-y-3.5 text-white">
            {/* Top Round Orbs: Live FM Frequency Readout + Favorite + Cosmic Theme */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={onPrevStation}
                  className="w-9 h-9 rounded-full vision-3d-orb text-white flex items-center justify-center shrink-0"
                  aria-label="Scroll up to previous radio channel"
                  title="Previous Channel"
                >
                  <ChevronUp className="w-4 h-4 mx-icon-shadow" />
                </button>
                <div className="leading-tight min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono font-extrabold text-cyan-200 tracking-wider whitespace-nowrap">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-amber-300'
                      }`}
                    />
                    <span>{displayStation?.frequency || '98.3 FM'}</span>
                    <span className="text-white/50">·</span>
                    <span>LIVE</span>
                  </div>
                  <div className="text-[10px] font-semibold text-white/75 truncate">
                    Scroll to tune channel
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {displayStation && (
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(displayStation.id)}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-transform ${
                      isFav ? 'vision-3d-orb-active text-rose-300' : 'vision-3d-orb text-white'
                    }`}
                    aria-label={isFav ? 'Remove favorite station' : 'Save favorite station'}
                    title={isFav ? 'Favorited' : 'Favorite Station'}
                  >
                    <Heart className={`w-4 h-4 mx-icon-shadow ${isFav ? 'fill-current' : ''}`} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setThemeIndex((prev) => (prev + 1) % COSMIC_THEMES.length);
                    setWingStyleIndex((prev) => (prev + 1) % 5);
                  }}
                  className="w-10 h-10 rounded-full vision-3d-orb text-amber-200 flex items-center justify-center"
                  aria-label="Change cosmic radio theme"
                  title={`Theme: ${activeTheme.name}`}
                >
                  <Palette className="w-4 h-4 mx-icon-shadow" />
                </button>
              </div>
            </div>

            {/* COSMIC UNIVERSE + SHOOTING STARS + UP/DOWN SPECTRUM + AUTO-MORPHING SIDE HEADPHONE WINGS */}
            <CosmicMusicStage
              artworkUrl={displayStation?.favicon}
              title={displayStation?.name || 'India Live FM Radio'}
              isPlaying={isPlaying}
              preset={activePreset}
              theme={activeTheme}
              wingStyleIndex={wingStyleIndex}
              compact={true}
            />

            {/* Station Name, Category & Frequency Scale */}
            <div className="text-center space-y-1 px-2">
              <h2 className="text-base sm:text-xl font-extrabold text-white leading-tight line-clamp-1 tracking-tight drop-shadow">
                {displayStation?.name || 'India Live FM Radio'}
              </h2>
              <p className="text-xs font-semibold text-white/80 line-clamp-1">
                {displayStation
                  ? `${displayStation.category} · ${displayStation.language} · ${displayStation.tagline}`
                  : 'Instant-Play Hindi, Bhojpuri, Haryanvi, Bhakti & Global FM'}
              </p>
              <div className="text-[11px] font-mono font-bold text-cyan-200/95 h-4">
                {statusMessage ||
                  fxFeedback ||
                  (isBuffering
                    ? 'Connecting instant HD stream...'
                    : `${activePreset.label} · ${
                        currentStationIdx >= 0
                          ? `CH ${currentStationIdx + 1}/${stations.length}`
                          : 'Ready'
                      }`)}
              </div>
            </div>

            {/* Visual Analog FM Frequency Dial Strip (Click/Scroll reactive!) */}
            <div className="px-2 py-1">
              <div className="flex items-end justify-between gap-[3px] h-5 opacity-80" aria-hidden="true">
                {Array.from({ length: 29 }).map((_, idx) => {
                  const activeTick =
                    stations.length > 0 && currentStationIdx >= 0
                      ? Math.round((currentStationIdx / Math.max(1, stations.length - 1)) * 28)
                      : 14;
                  const isCenter = idx === activeTick;
                  const isMajor = idx % 4 === 0;
                  return (
                    <span
                      key={idx}
                      className={`flex-1 rounded-full transition-all duration-300 ${
                        isCenter
                          ? 'h-5 bg-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.95)]'
                          : isMajor
                            ? 'h-3 bg-white/55'
                            : 'h-1.5 bg-white/25'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="flex justify-between text-[9.5px] font-mono text-white/60 pt-1">
                <span>88.0</span>
                <span>93.5</span>
                <span>98.3</span>
                <span>104.0</span>
                <span>108.8 MHz</span>
              </div>
            </div>

            {/* 100% ROUND 3D VISION TRANSPORT ORBS */}
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onPrevStation}
                className="w-11 h-11 rounded-full vision-3d-orb text-white flex items-center justify-center"
                aria-label="Previous radio station"
                title="Previous Station"
              >
                <SkipBack className="w-4 h-4 fill-current mx-icon-shadow" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (activeStation) {
                    onTogglePlay();
                  } else if (stations[0]) {
                    onPlayStation(stations[0]);
                  }
                }}
                className="w-14 h-14 rounded-full vision-3d-orb-active text-white flex items-center justify-center"
                aria-label={isPlaying ? 'Pause radio' : 'Play radio'}
                title={isPlaying ? 'Pause' : 'Play Live Radio'}
              >
                {isBuffering ? (
                  <Loader2 className="w-6 h-6 animate-spin mx-icon-shadow" />
                ) : isPlaying ? (
                  <Pause className="w-6 h-6 fill-current mx-icon-shadow" />
                ) : (
                  <Play className="w-6 h-6 fill-current ml-0.5 mx-icon-shadow" />
                )}
              </button>

              <button
                type="button"
                onClick={onNextStation}
                className="w-11 h-11 rounded-full vision-3d-orb text-white flex items-center justify-center"
                aria-label="Next radio station"
                title="Next Station"
              >
                <SkipForward className="w-4 h-4 fill-current mx-icon-shadow" />
              </button>

              <button
                type="button"
                onClick={onNextStation}
                className="w-9 h-9 rounded-full vision-3d-orb text-cyan-200 flex items-center justify-center"
                aria-label="Scroll down to next radio channel"
                title="Next Channel"
              >
                <ChevronDown className="w-4 h-4 mx-icon-shadow" />
              </button>
            </div>

            {/* REAL LIVE WEB-AUDIO EQ FX ON RADIO STREAMS (8D · Deep Bass · 3D · Studio · Concert · Vocal) — 100% ROUND ORBS! */}
            <div className="pt-2 border-t border-white/20 space-y-2.5">
              <div className="flex items-start justify-between gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                {ACOUSTIC_PRESETS.map((preset) => {
                  const isActive = eqPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handlePickEq(preset.id)}
                      className="flex flex-col items-center gap-1 shrink-0 min-w-[46px]"
                      aria-label={`${preset.label} radio mode`}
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

              {/* 100% ROUND VOLUME ORB CONSOLE */}
              <div className="px-0.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onChangeVolume(volume === 0 ? 85 : 0)}
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                    volume === 0 ? 'vision-3d-orb-active text-rose-300' : 'vision-3d-orb text-white'
                  }`}
                  aria-label="Toggle radio mute"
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
                  onClick={() => onChangeVolume(Math.max(0, volume - 10))}
                  className="w-8 h-8 rounded-full vision-3d-orb text-white flex items-center justify-center shrink-0"
                  aria-label="Volume down"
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
                    onChange={(e) => onChangeVolume(Number(e.target.value))}
                    aria-label="Radio volume"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onChangeVolume(Math.min(100, volume + 10))}
                  className="w-8 h-8 rounded-full vision-3d-orb text-white flex items-center justify-center shrink-0"
                  aria-label="Volume up"
                >
                  <Plus className="w-3.5 h-3.5 mx-icon-shadow" />
                </button>
                <span className="text-[11px] font-mono tabular-nums font-extrabold text-white/90 min-w-[34px] text-right shrink-0">
                  {volume}%
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* LIVE INDIAN & GLOBAL FM STATIONS DIRECTORY */}
        <div className="order-2 landscape:col-span-7 lg:col-span-7 space-y-4">
          <section className="crystal-sheer rounded-3xl p-2.5 sm:p-4 space-y-1.5">
            <div className="px-2 pb-2 flex items-center justify-between border-b border-white/35">
              <div>
                <h3 className="text-sm font-extrabold text-[#0F172A]">
                  {searchQuery.trim()
                    ? `Radio Results · ${searchQuery}`
                    : `${selectedCategory} Live FM`}
                </h3>
                <p className="text-[11px] text-slate-700">
                  Instant-Play · Free Open-Source Indian &amp; Global Radio
                </p>
              </div>
              <span className="text-xs text-slate-700 tabular-nums font-semibold">
                {isLoading ? 'Tuning...' : `${stations.length} channels`}
              </span>
            </div>

            {isLoading ? (
              <div className="space-y-2 pt-1">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-2 rounded-2xl animate-pulse">
                    <div className="w-12 h-12 rounded-full bg-white/25 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 bg-white/25 rounded w-2/3" />
                      <div className="h-3 bg-white/16 rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : stations.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-700">
                No radio stations matched. Try another Hindi, Bhojpuri, Bhakti, or FM search.
              </div>
            ) : (
              <div className="divide-y divide-white/25">
                {stations.map((station) => {
                  const isCurrent = activeStation?.id === station.id;
                  const fav = favoriteIds.has(station.id);
                  return (
                    <div
                      key={station.id}
                      className={`py-2.5 px-1.5 sm:px-2 rounded-2xl flex items-center gap-2.5 sm:gap-3 transition-colors ${
                        isCurrent ? 'bg-white/26' : 'hover:bg-white/14'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onPlayStation(station)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        {/* 100% ROUND 3D Station Medallion */}
                        <div
                          className="relative w-12 h-12 rounded-full shrink-0 flex items-center justify-center text-white font-mono text-[10px] font-extrabold border border-white/75 shadow-[0_8px_18px_-6px_rgba(14,116,144,0.42)] overflow-hidden"
                          style={{
                            background: `linear-gradient(135deg, ${station.accentFrom}, ${station.accentTo})`,
                          }}
                        >
                          {station.favicon ? (
                            <img
                              src={station.favicon}
                              alt=""
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span>{station.frequency.replace(' FM', '')}</span>
                          )}
                          {isCurrent && (
                            <div className="absolute inset-0 bg-slate-950/45 flex items-center justify-center">
                              {isBuffering ? (
                                <Loader2 className="w-4 h-4 animate-spin text-white" />
                              ) : (
                                <LiveSignalBars active={isPlaying} />
                              )}
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-[13.5px] sm:text-sm font-bold truncate ${
                              isCurrent ? 'text-amber-950' : 'text-[#0F172A]'
                            }`}
                          >
                            {station.name}
                          </div>
                          <div className="text-xs text-slate-700 truncate mt-0.5">
                            {station.frequency} · {station.language} · {station.tagline}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleFavorite(station.id)}
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          fav ? 'crystal-orb-active text-rose-600' : 'crystal-orb text-slate-700'
                        }`}
                        aria-label={fav ? 'Remove favorite' : 'Favorite station'}
                        title={fav ? 'Favorited' : 'Save favorite'}
                      >
                        <Heart className={`w-3.5 h-3.5 ${fav ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          isCurrent ? onTogglePlay() : onPlayStation(station)
                        }
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          isCurrent && isPlaying
                            ? 'crystal-orb-active text-amber-950'
                            : 'crystal-orb text-[#0F172A]'
                        }`}
                        aria-label={isCurrent && isPlaying ? `Pause ${station.name}` : `Play ${station.name}`}
                      >
                        {isCurrent && isBuffering ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isCurrent && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>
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
