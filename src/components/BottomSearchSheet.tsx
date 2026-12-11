import { useEffect, useRef, useState } from 'react';
import { Clock, Loader2, Mic, MicOff, Music, Play, Radio, Search, X } from 'lucide-react';

interface BottomSearchSheetProps {
  open: boolean;
  query: string;
  targetMode: 'video' | 'music';
  liveFilter: boolean;
  recentSearches: string[];
  isSearching: boolean;
  onChangeQuery: (value: string) => void;
  onChangeTargetMode: (mode: 'video' | 'music') => void;
  onToggleLiveFilter: () => void;
  onSubmit: (query: string, mode: 'video' | 'music', liveOnly?: boolean) => void;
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
  'Kesariya Song',
  'Latest Punjabi Songs',
  'Lofi Hindi Chill',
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

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 60);
    } else if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      setListening(false);
    }
  }, [open]);

  // Real live YouTube autocomplete suggestions while typing
  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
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
  }, [open, query]);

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
      rec.lang = 'en-IN';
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
      : targetMode === 'music'
        ? MUSIC_SUGGESTIONS
        : VIDEO_SUGGESTIONS;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:p-5">
      <div
        className="fixed inset-0 bg-sky-950/10 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl crystal-glass-strong rounded-3xl p-5 space-y-4">
        <div className="w-10 h-1 rounded-full bg-white/80 mx-auto" />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-1 rounded-full crystal-glass">
            <button
              type="button"
              onClick={() => onChangeTargetMode('video')}
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                targetMode === 'video'
                  ? 'crystal-orb-active text-amber-800'
                  : 'text-[#0F172A] hover:bg-white/30'
              }`}
            >
              <Play className="w-3.5 h-3.5 text-amber-600" />
              <span>YouTube</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTargetMode('music')}
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                targetMode === 'music'
                  ? 'crystal-orb-active text-amber-800'
                  : 'text-[#0F172A] hover:bg-white/30'
              }`}
            >
              <Music className="w-3.5 h-3.5 text-amber-600" />
              <span>YT Music</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {targetMode === 'video' && (
              <button
                type="button"
                onClick={onToggleLiveFilter}
                className={`min-h-[36px] px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                  liveFilter
                    ? 'crystal-live-active text-rose-700'
                    : 'crystal-glass text-[#0F172A] hover:bg-white/30'
                }`}
                title="Search Live Channels Only"
              >
                <Radio className={`w-3.5 h-3.5 ${liveFilter ? 'text-rose-600 animate-pulse' : ''}`} />
                <span>Live Only</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center"
              aria-label="Close search"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) {
              onSubmit(query, targetMode, targetMode === 'video' ? liveFilter : false);
            }
          }}
          className="flex items-center gap-2"
        >
          <div className="flex-1 flex items-center h-12 rounded-2xl crystal-glass px-3.5 focus-within:border-white">
            <Search className="w-4 h-4 text-slate-700 shrink-0 mr-2" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => onChangeQuery(e.target.value)}
              placeholder={
                targetMode === 'music'
                  ? 'Search any song, artist, or album...'
                  : liveFilter
                    ? 'Search any live TV channel or stream...'
                    : 'Search any YouTube video, song, or URL...'
              }
              className="flex-1 min-w-0 text-sm text-[#0F172A] placeholder:text-slate-600 bg-transparent focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => onChangeQuery('')}
                className="p-1 text-slate-600 hover:text-[#0F172A]"
                aria-label="Clear query"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleVoiceSearch}
              className={`ml-1 p-1.5 rounded-full transition-colors ${
                listening
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'text-slate-700 hover:bg-white/35'
              }`}
              aria-label="Voice search"
              title="Voice Search"
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={isSearching || !query.trim()}
            className="h-12 px-5 rounded-2xl crystal-orb-active text-amber-800 text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-transform active:scale-95 disabled:opacity-50"
          >
            {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Search</span>}
          </button>
        </form>

        {/* Live YouTube Autocomplete Suggestions */}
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
                <div className="flex flex-wrap gap-1.5">
                  {recentSearches.slice(0, 6).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        onChangeQuery(item);
                        onSubmit(item, targetMode, targetMode === 'video' ? liveFilter : false);
                      }}
                      className="min-h-[32px] px-3 rounded-full crystal-glass hover:bg-white/35 text-xs font-medium text-[#0F172A] inline-flex items-center gap-1.5"
                    >
                      <Clock className="w-3 h-3 text-slate-600" />
                      <span>{item}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {quickItems.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    onChangeQuery(item);
                    onSubmit(item, targetMode, targetMode === 'video' ? liveFilter : false);
                  }}
                  className="min-h-[34px] px-3.5 rounded-full crystal-glass hover:bg-white/35 text-xs font-medium text-[#0F172A] transition-colors"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
