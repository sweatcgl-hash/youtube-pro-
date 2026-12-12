import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Loader2,
  Mic,
  MicOff,
  Music,
  Play,
  Radio,
  Search,
  Tv,
  X,
} from 'lucide-react';

export type SearchTargetMode = 'video' | 'music' | 'radio';

interface BottomSearchSheetProps {
  open: boolean;
  query: string;
  targetMode: SearchTargetMode;
  liveFilter: boolean;
  recentSearches: string[];
  isSearching: boolean;
  onChangeQuery: (value: string) => void;
  onChangeTargetMode: (mode: SearchTargetMode) => void;
  onToggleLiveFilter: () => void;
  onSubmit: (query: string, mode: SearchTargetMode, liveOnly?: boolean) => void;
  onClearHistory: () => void;
  onClose: () => void;
}

const VIDEO_SUGGESTIONS = [
  '4K HDR Cinema Nature',
  'Aaj Tak Live News',
  'Arijit Singh Songs 4K',
  'Cricket Live Highlights',
];

const MUSIC_SUGGESTIONS = [
  'Arijit Singh Hits',
  'Kuku FM Hindi Audiobook',
  'Latest Punjabi Songs',
  'Lofi Hindi Chill',
];

const RADIO_SUGGESTIONS = [
  'Hindi Gold FM',
  'Bhojpuri FM',
  'Bhakti Sagar Radio',
  'Radio Ghazal',
];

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

export function BottomSearchSheet({
  open,
  query,
  targetMode,
  liveFilter,
  recentSearches,
  isSearching,
  onChangeQuery,
  onChangeTargetMode,
  onToggleLiveFilter,
  onSubmit,
  onClearHistory,
  onClose,
}: BottomSearchSheetProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const [liveSuggestions, setLiveSuggestions] = useState<string[]>([]);
  const [listening, setListening] = useState(false);

  useLayoutEffect(() => {
    if (open) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [open]);

  useEffect(() => {
    if (!open && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      setListening(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2 || targetMode === 'radio') {
      setLiveSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetch(`/api/youtube/suggest?q=${encodeURIComponent(trimmed)}`)
        .then((r) => r.json() as Promise<{ suggestions?: string[] }>)
        .then((data) => {
          if (!cancelled && Array.isArray(data.suggestions)) {
            setLiveSuggestions(data.suggestions);
          }
        })
        .catch(() => {
          if (!cancelled) setLiveSuggestions([]);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, targetMode]);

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
          onChangeQuery(spoken);
          onSubmit(spoken, targetMode, targetMode === 'video' ? liveFilter : false);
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

  if (!open) return null;

  const quickItems =
    liveSuggestions.length > 0
      ? liveSuggestions
      : targetMode === 'radio'
        ? RADIO_SUGGESTIONS
        : targetMode === 'music'
          ? MUSIC_SUGGESTIONS
          : VIDEO_SUGGESTIONS;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-4 sm:pt-16 px-3 sm:px-5 pb-4 overflow-y-auto">
      <div
        className="fixed inset-0 bg-sky-950/15"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl crystal-glass-strong rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="w-10 h-1 rounded-full bg-white/80 mx-auto" />

        {/* 100% ROUND 3D CRYSTAL MODE ORBS: YouTube · YT Music · Radio · Live · Close (ZERO capsule pills!) */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => onChangeTargetMode('video')}
              className="flex flex-col items-center gap-1 group"
              aria-label="Search YouTube"
            >
              <span
                className={`w-11 h-11 rounded-full flex items-center justify-center transition-all ${
                  targetMode === 'video'
                    ? 'crystal-orb-active text-amber-950 scale-105'
                    : 'crystal-orb text-[#0F172A]'
                }`}
              >
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </span>
              <span className="text-[10px] font-extrabold text-[#0F172A]">YouTube</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeTargetMode('music')}
              className="flex flex-col items-center gap-1 group"
              aria-label="Search YT Music and Audio Hubs"
            >
              <span
                className={`w-11 h-11 rounded-full flex items-center justify-center transition-all ${
                  targetMode === 'music'
                    ? 'crystal-orb-active text-amber-950 scale-105'
                    : 'crystal-orb text-[#0F172A]'
                }`}
              >
                <Music className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-extrabold text-[#0F172A]">Music</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeTargetMode('radio')}
              className="flex flex-col items-center gap-1 group"
              aria-label="Search Live Indian Radio FM"
            >
              <span
                className={`w-11 h-11 rounded-full flex items-center justify-center transition-all ${
                  targetMode === 'radio'
                    ? 'crystal-orb-active text-amber-950 scale-105'
                    : 'crystal-orb text-[#0F172A]'
                }`}
              >
                <Radio className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-extrabold text-[#0F172A]">Radio</span>
            </button>

            {targetMode === 'video' && (
              <button
                type="button"
                onClick={onToggleLiveFilter}
                className="flex flex-col items-center gap-1 group"
                aria-label="Filter Live Only"
                title="Search Live Channels Only"
              >
                <span
                  className={`w-11 h-11 rounded-full flex items-center justify-center transition-all ${
                    liveFilter
                      ? 'crystal-live-active text-rose-800 scale-105'
                      : 'crystal-orb text-[#0F172A]'
                  }`}
                >
                  <Tv className={`w-4 h-4 ${liveFilter ? 'text-rose-600 animate-pulse' : ''}`} />
                </span>
                <span className="text-[10px] font-extrabold text-[#0F172A]">Live</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center shrink-0"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) {
              inputRef.current?.blur();
              onSubmit(query, targetMode, targetMode === 'video' ? liveFilter : false);
            }
          }}
          className="flex items-center gap-2"
        >
          <div
            onClick={() => inputRef.current?.focus()}
            className="flex-1 flex items-center h-12 rounded-full crystal-glass px-3.5 focus-within:border-white cursor-text"
          >
            <Search className="w-4 h-4 text-slate-700 shrink-0 mr-2" />
            <input
              ref={inputRef}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              value={query}
              onChange={(e) => onChangeQuery(e.target.value)}
              placeholder={
                targetMode === 'radio'
                  ? 'Search Hindi FM, Bhojpuri, Bhakti, Ghazal, News...'
                  : targetMode === 'music'
                    ? 'Search songs, Kuku FM audiobooks, artists...'
                    : liveFilter
                      ? 'Search any live TV channel or stream...'
                      : 'Search any YouTube video, song, or URL...'
              }
              className="flex-1 min-w-0 text-[16px] sm:text-sm text-[#0F172A] placeholder:text-slate-600 bg-transparent focus:outline-none select-text touch-auto"
            />
            {query && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onChangeQuery('');
                  inputRef.current?.focus();
                }}
                className="w-8 h-8 rounded-full crystal-orb text-slate-700 flex items-center justify-center shrink-0"
                aria-label="Clear query"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleVoiceSearch();
              }}
              className={`ml-1 w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all ${
                listening
                  ? 'crystal-live-active text-rose-700 animate-pulse'
                  : 'crystal-orb text-slate-800'
              }`}
              aria-label="Voice search"
              title="Voice Search"
            >
              {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={isSearching || !query.trim()}
            className="w-12 h-12 rounded-full crystal-orb-active text-amber-950 flex items-center justify-center shrink-0 disabled:opacity-45"
            aria-label="Submit search"
            title="Search"
          >
            {isSearching ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowRight className="w-5 h-5" />
            )}
          </button>
        </form>

        {/* Clean Unboxed Suggestion Rows (ZERO capsule pill buttons!) */}
        {liveSuggestions.length > 0 ? (
          <div className="divide-y divide-white/35 rounded-2xl crystal-glass overflow-hidden">
            {liveSuggestions.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  onChangeQuery(item);
                  onSubmit(item, targetMode, targetMode === 'video' ? liveFilter : false);
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#0F172A] hover:bg-white/30 flex items-center gap-2.5 transition-colors"
              >
                <Search className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span className="truncate">{item}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {recentSearches.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
                    Recent Searches
                  </span>
                  <button
                    type="button"
                    onClick={onClearHistory}
                    className="text-[11px] font-semibold text-amber-800 hover:underline"
                  >
                    Clear
                  </button>
                </div>
                <div className="divide-y divide-white/30 rounded-2xl crystal-glass overflow-hidden">
                  {recentSearches.slice(0, 5).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        onChangeQuery(item);
                        onSubmit(item, targetMode, targetMode === 'video' ? liveFilter : false);
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#0F172A] hover:bg-white/25 flex items-center gap-2.5"
                    >
                      <Clock className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                      <span className="truncate">{item}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="divide-y divide-white/30 rounded-2xl crystal-glass overflow-hidden">
              {quickItems.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    onChangeQuery(item);
                    onSubmit(item, targetMode, targetMode === 'video' ? liveFilter : false);
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#0F172A] hover:bg-white/25 flex items-center gap-2.5"
                >
                  <Search className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span className="truncate">{item}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
