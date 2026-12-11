import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  Film,
  Home,
  Maximize2,
  Music,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  SkipForward,
  WifiOff,
  X,
} from 'lucide-react';
import { BottomSearchSheet } from './components/BottomSearchSheet';
import { MxVideoPlayer } from './components/MxVideoPlayer';
import { VideoCard } from './components/VideoCard';
import {
  YouSettingsDrawer,
  type MediaPrefs,
  type UserAccount,
  type WatchProgressEntry,
} from './components/YouSettingsDrawer';
import { YtMusicView } from './components/YtMusicView';
import {
  LIVE_SUBTOPICS,
  VIDEO_CATEGORIES,
  extractYouTubeVideoId,
  makeChannelAccent,
  makeChannelInitials,
  type VideoItem,
} from './data/videos';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { syncOsMediaSession } from './lib/mediaSession';
import { loadYouTubeIframeApi, type YTPlayerInstance } from './lib/ytApi';

type ActiveView = 'home' | 'music' | 'watch';

interface ApiMediaPayload {
  id: string;
  title: string;
  channel: string;
  views: string;
  publishedAt: string;
  duration: string;
  thumbnail: string;
  category: string;
  kind?: 'video' | 'music';
  isLive?: boolean;
}

interface MediaFeedResponse {
  items?: ApiMediaPayload[];
}

const STORAGE_KEYS = {
  prefs: 'premium_crystal_prefs_v4',
  account: 'ytpro_account_v1',
  history: 'premium_watch_history_v1',
  progress: 'premium_watch_progress_v1',
  searches: 'premium_recent_searches_v1',
};

const DEFAULT_PREFS: MediaPrefs = {
  playbackSpeed: 1,
  brightness: 100,
  volume: 85,
  aspectMode: 'fit',
  preferredQuality: 'hd2160',
  autoplayNext: true,
  backgroundAudio: true,
  sponsorBlock: true,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function mapApiItems(items: ApiMediaPayload[], defaultKind: 'video' | 'music'): VideoItem[] {
  return items.map((item) => ({
    id: item.id,
    title: item.title,
    channel: item.channel,
    channelInitials: makeChannelInitials(item.channel),
    channelAccent: makeChannelAccent(item.channel),
    views: item.views,
    publishedAt: item.publishedAt,
    duration: item.duration,
    category: item.category,
    thumbnail: item.thumbnail,
    fallbackThumbnail: `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
    description: item.title,
    kind: item.kind ?? defaultKind,
    isLive: Boolean(item.isLive || item.duration === 'LIVE'),
  }));
}

export default function App() {
  const isOnline = useOnlineStatus();

  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [selectedCategory, setSelectedCategory] = useState('4K Cinema');
  const [selectedLiveTopic, setSelectedLiveTopic] = useState('All Live');
  const [selectedMood, setSelectedMood] = useState('All');

  // Real Live YouTube Feed State
  const [homeVideos, setHomeVideos] = useState<VideoItem[]>([]);
  const [loadingHome, setLoadingHome] = useState(true);

  // Real Live YouTube Music Feed State
  const [musicFeed, setMusicFeed] = useState<VideoItem[]>([]);
  const [loadingMusic, setLoadingMusic] = useState(true);

  // Live Up Next related videos for Watch View
  const [liveRelated, setLiveRelated] = useState<VideoItem[]>([]);

  // Bottom Search Sheet state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [searchTargetMode, setSearchTargetMode] = useState<'video' | 'music'>('video');
  const [searchLiveOnly, setSearchLiveOnly] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [videoSearchQuery, setVideoSearchQuery] = useState('');
  const [videoSearchResults, setVideoSearchResults] = useState<VideoItem[] | null>(null);
  const [musicSearchQuery, setMusicSearchQuery] = useState('');
  const [musicSearchResults, setMusicSearchResults] = useState<VideoItem[] | null>(null);

  // Unified Single-Stream Playback State
  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  const [videoMiniplayer, setVideoMiniplayer] = useState<VideoItem | null>(null);
  const [isVideoFullscreen, setIsVideoFullscreen] = useState(false);

  const [activeMusicTrack, setActiveMusicTrack] = useState<VideoItem | null>(null);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicTime, setMusicTime] = useState(0);
  const [musicDuration, setMusicDuration] = useState(0);
  const [musicRepeat, setMusicRepeat] = useState(false);
  const [musicShuffle, setMusicShuffle] = useState(false);

  const musicMountRef = useRef<HTMLDivElement | null>(null);
  const musicPlayerRef = useRef<YTPlayerInstance | null>(null);

  // Scroll-aware floating 4-orb navigation visibility (appears on scroll up/down, hides idle mid-page & completely hidden in Fullscreen)
  const [navVisible, setNavVisible] = useState(true);
  const scrollHideTimerRef = useRef<number | null>(null);

  // U Hub Modal (Install App · Account · Player Engine · Watch History · Private DNS)
  const [youDrawerOpen, setYouDrawerOpen] = useState(false);

  const [account, setAccount] = useState<UserAccount | null>(() =>
    readJson<UserAccount | null>(STORAGE_KEYS.account, null)
  );

  const [prefs, setPrefs] = useState<MediaPrefs>(() => ({
    ...DEFAULT_PREFS,
    ...readJson<Partial<MediaPrefs>>(STORAGE_KEYS.prefs, {}),
  }));

  const [watchHistory, setWatchHistory] = useState<VideoItem[]>(() =>
    readJson<VideoItem[]>(STORAGE_KEYS.history, [])
  );

  const [watchProgress, setWatchProgress] = useState<Record<string, WatchProgressEntry>>(() =>
    readJson<Record<string, WatchProgressEntry>>(STORAGE_KEYS.progress, {})
  );

  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    readJson<string[]>(STORAGE_KEYS.searches, [])
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(prefs));
      localStorage.setItem(STORAGE_KEYS.account, JSON.stringify(account));
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(watchHistory.slice(0, 40)));
      localStorage.setItem(STORAGE_KEYS.progress, JSON.stringify(watchProgress));
      localStorage.setItem(STORAGE_KEYS.searches, JSON.stringify(recentSearches.slice(0, 10)));
    } catch {
      // Ignore storage quota issues
    }
  }, [prefs, account, watchHistory, watchProgress, recentSearches]);

  // Scroll-aware floating navigation: shows immediately when scrolling up or down, auto-hides when idle mid-page
  useEffect(() => {
    if (isVideoFullscreen) {
      setNavVisible(false);
      return;
    }

    const revealOnScroll = () => {
      setNavVisible(true);
      if (scrollHideTimerRef.current) window.clearTimeout(scrollHideTimerRef.current);
      if (window.scrollY > 40) {
        scrollHideTimerRef.current = window.setTimeout(() => {
          setNavVisible(false);
        }, 2500);
      }
    };

    const onScroll = () => revealOnScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (scrollHideTimerRef.current) window.clearTimeout(scrollHideTimerRef.current);
    };
  }, [isVideoFullscreen]);

  // Keep nav visible when drawers/search are open or switching view
  useEffect(() => {
    if (!isVideoFullscreen) {
      setNavVisible(true);
    }
  }, [activeView, searchOpen, youDrawerOpen, isVideoFullscreen]);

  // Fetch Real Live YouTube Feed whenever category or live subtopic changes
  const fetchHomeFeed = useCallback(async (category: string, liveTopic: string) => {
    setLoadingHome(true);
    try {
      const qs = new URLSearchParams({ category });
      if (category === 'Live') qs.set('liveTopic', liveTopic);
      const res = await fetch(`/api/youtube/feed?${qs.toString()}`);
      const data = (await res.json()) as MediaFeedResponse;
      if (Array.isArray(data.items)) {
        setHomeVideos(mapApiItems(data.items, 'video'));
      }
    } catch {
      setHomeVideos([]);
    } finally {
      setLoadingHome(false);
    }
  }, []);

  useEffect(() => {
    fetchHomeFeed(selectedCategory, selectedLiveTopic);
  }, [selectedCategory, selectedLiveTopic, fetchHomeFeed]);

  // Fetch Real Live YouTube Music Feed whenever mood changes
  const fetchMusicFeed = useCallback(async (mood: string) => {
    setLoadingMusic(true);
    try {
      const res = await fetch(`/api/ytmusic/home?mood=${encodeURIComponent(mood)}`);
      const data = (await res.json()) as MediaFeedResponse;
      if (Array.isArray(data.items)) {
        setMusicFeed(mapApiItems(data.items, 'music'));
      }
    } catch {
      setMusicFeed([]);
    } finally {
      setLoadingMusic(false);
    }
  }, []);

  useEffect(() => {
    fetchMusicFeed(selectedMood);
  }, [selectedMood, fetchMusicFeed]);

  // Fetch Real Live Related Videos for the currently playing video
  useEffect(() => {
    if (!activeVideo) {
      setLiveRelated([]);
      return;
    }
    let cancelled = false;
    const query = activeVideo.channel || activeVideo.title.split(' ').slice(0, 4).join(' ');
    fetch(`/api/youtube/search?q=${encodeURIComponent(query)}`)
      .then((res) => res.json() as Promise<MediaFeedResponse>)
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data.items) && data.items.length > 0) {
          setLiveRelated(
            mapApiItems(data.items, 'video')
              .filter((v) => v.id !== activeVideo.id)
              .slice(0, 10)
          );
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeVideo?.id]);

  const visibleVideos = useMemo(() => {
    if (videoSearchResults !== null) return videoSearchResults;
    return homeVideos;
  }, [videoSearchResults, homeVideos]);

  const visibleMusicTracks = useMemo(() => {
    if (musicSearchResults !== null) return musicSearchResults;
    return musicFeed;
  }, [musicSearchResults, musicFeed]);

  const relatedVideos = useMemo(() => {
    if (liveRelated.length > 0) return liveRelated;
    const pool =
      videoSearchResults && videoSearchResults.length > 1 ? videoSearchResults : homeVideos;
    if (!activeVideo) return pool.slice(0, 10);
    return pool.filter((v) => v.id !== activeVideo.id).slice(0, 10);
  }, [liveRelated, videoSearchResults, homeVideos, activeVideo]);

  const musicRepeatRef = useRef(musicRepeat);
  const musicShuffleRef = useRef(musicShuffle);
  const visibleMusicRef = useRef(visibleMusicTracks);
  const volumeRef = useRef(prefs.volume);

  musicRepeatRef.current = musicRepeat;
  musicShuffleRef.current = musicShuffle;
  visibleMusicRef.current = visibleMusicTracks;
  volumeRef.current = prefs.volume;

  const stopMusicStream = useCallback(() => {
    if (musicPlayerRef.current) {
      try {
        musicPlayerRef.current.destroy();
      } catch {
        // Ignore
      }
      musicPlayerRef.current = null;
    }
    setActiveMusicTrack(null);
    setMusicPlaying(false);
    setMusicTime(0);
    setMusicDuration(0);
  }, []);

  const playVideo = useCallback(
    (video: VideoItem) => {
      stopMusicStream();
      setVideoMiniplayer(null);
      setActiveVideo(video);
      setActiveView('watch');
      setWatchHistory((prev) => [video, ...prev.filter((item) => item.id !== video.id)].slice(0, 40));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [stopMusicStream]
  );

  const handleSaveProgress = useCallback((videoId: string, currentTime: number, duration: number) => {
    setWatchProgress((prev) => ({
      ...prev,
      [videoId]: { currentTime, duration, updatedAt: Date.now() },
    }));
  }, []);

  const playMusicTrack = useCallback((track: VideoItem) => {
    setActiveVideo(null);
    setVideoMiniplayer(null);
    setIsVideoFullscreen(false);
    setActiveMusicTrack(track);
    setActiveView('music');
  }, []);

  const handleNextMusicTrack = useCallback(() => {
    const list = visibleMusicRef.current;
    if (list.length === 0) return;
    if (musicShuffleRef.current && list.length > 1) {
      const candidates = list.filter((t) => t.id !== activeMusicTrack?.id);
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (pick) setActiveMusicTrack(pick);
      return;
    }
    const idx = list.findIndex((t) => t.id === activeMusicTrack?.id);
    const next = list[(idx + 1) % list.length];
    if (next) setActiveMusicTrack(next);
  }, [activeMusicTrack?.id]);

  const handlePrevMusicTrack = useCallback(() => {
    const list = visibleMusicRef.current;
    if (list.length === 0) return;
    const idx = list.findIndex((t) => t.id === activeMusicTrack?.id);
    const prev = list[(idx - 1 + list.length) % list.length];
    if (prev) setActiveMusicTrack(prev);
  }, [activeMusicTrack?.id]);

  // Pause background music if user turned off Background Audio and left Music tab
  useEffect(() => {
    if (!prefs.backgroundAudio && activeView !== 'music' && musicPlaying) {
      try {
        musicPlayerRef.current?.pauseVideo();
        setMusicPlaying(false);
      } catch {
        // Ignore
      }
    }
  }, [activeView, prefs.backgroundAudio, musicPlaying]);

  useEffect(() => {
    if (!activeMusicTrack) return;
    let mounted = true;
    setMusicTime(0);
    setMusicDuration(0);

    loadYouTubeIframeApi().then(() => {
      if (!mounted || !musicMountRef.current || !window.YT?.Player) return;

      if (musicPlayerRef.current) {
        try {
          musicPlayerRef.current.destroy();
        } catch {
          // Ignore
        }
        musicPlayerRef.current = null;
      }

      const target = document.createElement('div');
      musicMountRef.current.innerHTML = '';
      musicMountRef.current.appendChild(target);

      let musicFallbackTried = false;
      musicPlayerRef.current = new window.YT.Player(target, {
        host: 'https://www.youtube.com',
        videoId: activeMusicTrack.id,
        width: 1,
        height: 1,
        playerVars: {
          autoplay: 1,
          controls: 0,
          rel: 0,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (evt) => {
            if (!mounted) return;
            try {
              evt.target.setVolume(volumeRef.current);
              setMusicDuration(evt.target.getDuration() || 0);
              setMusicPlaying(true);
            } catch {
              // Ignore
            }
          },
          onStateChange: (evt) => {
            if (!mounted) return;
            if (evt.data === 1) {
              setMusicPlaying(true);
              try {
                setMusicDuration(evt.target.getDuration() || 0);
              } catch {
                // Ignore
              }
            } else if (evt.data === 2) {
              setMusicPlaying(false);
            } else if (evt.data === 0) {
              if (musicRepeatRef.current) {
                evt.target.seekTo(0, true);
                evt.target.playVideo();
              } else {
                handleNextMusicTrack();
              }
            }
          },
          onError: (evt) => {
            if (!mounted || musicFallbackTried) return;
            if (evt.data === 100 || evt.data === 101 || evt.data === 150) {
              musicFallbackTried = true;
              fetch(
                `/api/youtube/playable-fallback?title=${encodeURIComponent(activeMusicTrack.title)}&excludeId=${encodeURIComponent(activeMusicTrack.id)}`
              )
                .then((r) => r.json() as Promise<{ id?: string | null }>)
                .then((data) => {
                  if (mounted && data.id && musicPlayerRef.current?.loadVideoById) {
                    musicPlayerRef.current.loadVideoById(data.id, 0);
                  } else if (mounted) {
                    handleNextMusicTrack();
                  }
                })
                .catch(() => {
                  if (mounted) handleNextMusicTrack();
                });
            }
          },
        },
      });
    });

    const poll = window.setInterval(() => {
      const p = musicPlayerRef.current;
      if (!p) return;
      try {
        const t = p.getCurrentTime();
        const d = p.getDuration();
        if (Number.isFinite(t)) setMusicTime(t);
        if (Number.isFinite(d) && d > 0) setMusicDuration(d);
      } catch {
        // Ignore
      }
    }, 500);

    return () => {
      mounted = false;
      window.clearInterval(poll);
    };
  }, [activeMusicTrack?.id, handleNextMusicTrack]);

  useEffect(() => {
    try {
      musicPlayerRef.current?.setVolume(prefs.volume);
      if (prefs.volume === 0) {
        musicPlayerRef.current?.mute();
      } else {
        musicPlayerRef.current?.unMute();
      }
    } catch {
      // Ignore
    }
  }, [prefs.volume]);

  const toggleMusicPlay = useCallback(() => {
    const p = musicPlayerRef.current;
    if (!p) return;
    try {
      if (musicPlaying) {
        p.pauseVideo();
        setMusicPlaying(false);
      } else {
        p.playVideo();
        setMusicPlaying(true);
      }
    } catch {
      // Ignore
    }
  }, [musicPlaying]);

  // Real Lock-Screen & Bluetooth Earbuds MediaSession Controls for YT Music
  useEffect(() => {
    if (activeMusicTrack) {
      syncOsMediaSession(
        {
          title: activeMusicTrack.title,
          artist: activeMusicTrack.channel,
          artwork: activeMusicTrack.thumbnail,
        },
        musicPlaying,
        {
          onPlay: () => {
            try {
              musicPlayerRef.current?.playVideo();
              setMusicPlaying(true);
            } catch {
              // Ignore
            }
          },
          onPause: () => {
            try {
              musicPlayerRef.current?.pauseVideo();
              setMusicPlaying(false);
            } catch {
              // Ignore
            }
          },
          onNext: handleNextMusicTrack,
          onPrev: handlePrevMusicTrack,
        }
      );
    } else if (!activeVideo) {
      syncOsMediaSession(null, false, {});
    }
  }, [activeMusicTrack, activeVideo, musicPlaying, handleNextMusicTrack, handlePrevMusicTrack]);

  const seekMusic = (sec: number) => {
    setMusicTime(sec);
    try {
      musicPlayerRef.current?.seekTo(sec, true);
    } catch {
      // Ignore
    }
  };

  const runLiveSearch = useCallback(
    async (rawQuery: string, mode: 'video' | 'music', liveOnly = false) => {
      const q = rawQuery.trim();
      if (!q) return;

      setSearchOpen(false);
      setRecentSearches((prev) => [q, ...prev.filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, 10));

      const directId = extractYouTubeVideoId(q);
      if (directId) {
        setIsSearching(true);
        try {
          const res = await fetch(`/api/youtube/oembed?id=${encodeURIComponent(directId)}`);
          const meta = (await res.json()) as {
            title?: string;
            channel?: string;
            thumbnail?: string;
          };
          const item: VideoItem = {
            id: directId,
            title: meta.title || `Stream (${directId})`,
            channel: meta.channel || 'Creator',
            channelInitials: makeChannelInitials(meta.channel || 'YT'),
            channelAccent: makeChannelAccent(meta.channel || 'YT'),
            views: 'YouTube',
            publishedAt: 'Direct Link',
            duration: 'HD',
            category: mode === 'music' ? 'YT Music' : 'YouTube',
            thumbnail: meta.thumbnail || `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
            fallbackThumbnail: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
            description: meta.title || '',
            kind: mode,
          };
          if (mode === 'music') {
            playMusicTrack(item);
          } else {
            playVideo(item);
          }
        } finally {
          setIsSearching(false);
        }
        return;
      }

      setIsSearching(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (mode === 'music') {
        setActiveView('music');
        setMusicSearchQuery(q);
      } else {
        setActiveVideo(null);
        setIsVideoFullscreen(false);
        setActiveView('home');
        setVideoSearchQuery(liveOnly ? `${q} (LIVE)` : q);
      }

      try {
        const endpoint =
          mode === 'music'
            ? `/api/ytmusic/search?q=${encodeURIComponent(q)}`
            : `/api/youtube/search?q=${encodeURIComponent(q)}${liveOnly ? '&live=1' : ''}`;
        const res = await fetch(endpoint);
        const data = (await res.json()) as MediaFeedResponse;
        const mapped = Array.isArray(data.items) ? mapApiItems(data.items, mode) : [];
        if (mode === 'music') {
          setMusicSearchResults(mapped);
        } else {
          setVideoSearchResults(mapped);
        }
      } catch {
        if (mode === 'music') {
          setMusicSearchResults([]);
        } else {
          setVideoSearchResults([]);
        }
      } finally {
        setIsSearching(false);
      }
    },
    [playMusicTrack, playVideo]
  );

  const handleOpenSearch = () => {
    setSearchTargetMode(activeView === 'music' ? 'music' : 'video');
    setSearchOpen(true);
  };

  const handleMinimizeVideo = () => {
    if (!activeVideo) return;
    setVideoMiniplayer(activeVideo);
    setActiveVideo(null);
    setIsVideoFullscreen(false);
    setActiveView('home');
  };

  return (
    <div className="min-h-screen flex flex-col text-[#0F172A]">
      {/* Hidden 1x1 Real YouTube Music Audio Engine */}
      <div
        ref={musicMountRef}
        className="fixed -left-[9999px] -top-[9999px] w-px h-px opacity-0 pointer-events-none"
        aria-hidden="true"
      />

      {/* Ultra-Transparent Crystal Header: Luxury App Icon + "Premium" ONLY (hidden in fullscreen video) */}
      {!isVideoFullscreen && (
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 flex items-center justify-between crystal-glass border-x-0 border-t-0">
          <button
            type="button"
            onClick={() => {
              setActiveView('home');
              setSelectedCategory('4K Cinema');
              setVideoSearchResults(null);
              setVideoSearchQuery('');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group"
          >
            <img
              src="/premium-icon-128.png"
              alt="Premium"
              className="w-8 h-8 rounded-xl border border-white/90 shadow-[0_6px_16px_-4px_rgba(217,119,6,0.45)] transition-transform group-hover:scale-105 object-cover"
            />
            <span className="text-[19px] font-extrabold tracking-tight bg-gradient-to-r from-amber-700 via-amber-500 to-yellow-600 bg-clip-text text-transparent">
              Premium
            </span>
          </button>

          {!isOnline && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full crystal-glass text-[11px] font-semibold text-amber-900">
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline</span>
            </span>
          )}
        </header>
      )}

      {/* Main Content Canvas */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 pt-4 sm:pt-5 pb-32">
        {/* HOME — 100% REAL LIVE YOUTUBE, 4K CINEMA & LIVE TV CHANNELS FEED */}
        {activeView === 'home' && (
          <div className="space-y-4">
            {/* Ultra-Transparent Category Bar: 4K Cinema · Live · All · Live News ... */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {VIDEO_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat && !videoSearchQuery;
                const isLiveCat = cat === 'Live' || cat === 'Live News';
                const isCinemaCat = cat === '4K Cinema';
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      setVideoSearchResults(null);
                      setVideoSearchQuery('');
                    }}
                    className={`min-h-[38px] px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all ${
                      active
                        ? isLiveCat
                          ? 'crystal-live-active text-rose-700'
                          : 'crystal-orb-active text-amber-800'
                        : 'crystal-glass text-[#0F172A] hover:bg-white/35'
                    }`}
                  >
                    {isLiveCat && (
                      <span
                        className={`w-2 h-2 rounded-full ${
                          active ? 'bg-rose-600 animate-pulse' : 'bg-rose-500'
                        }`}
                      />
                    )}
                    {isCinemaCat && <Film className="w-3.5 h-3.5 text-amber-600" />}
                    <span>{cat}</span>
                  </button>
                );
              })}
            </div>

            {/* Live Channel Sub-Filter Bar whenever Live is selected */}
            {selectedCategory === 'Live' && !videoSearchQuery && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 uppercase tracking-wide pl-1 shrink-0">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  <span>Live Channels:</span>
                </span>
                {LIVE_SUBTOPICS.map((topic) => {
                  const active = selectedLiveTopic === topic;
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setSelectedLiveTopic(topic)}
                      className={`min-h-[32px] px-3 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-all ${
                        active
                          ? 'crystal-live-active text-rose-800'
                          : 'crystal-glass text-[#0F172A] hover:bg-white/30'
                      }`}
                    >
                      {topic}
                    </button>
                  );
                })}
              </div>
            )}

            {videoSearchQuery && (
              <div className="flex items-center justify-between gap-3 crystal-glass rounded-2xl px-4 py-3">
                <div className="text-sm text-[#0F172A]">
                  YouTube results for <strong className="font-semibold">&ldquo;{videoSearchQuery}&rdquo;</strong>
                  <span className="ml-2 text-xs text-slate-600 tabular-nums">
                    ({visibleVideos.length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setVideoSearchQuery('');
                    setVideoSearchResults(null);
                  }}
                  className="text-xs font-semibold text-amber-800 hover:underline whitespace-nowrap"
                >
                  Clear Search
                </button>
              </div>
            )}

            {loadingHome || isSearching ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="crystal-glass rounded-3xl p-3 space-y-3 animate-pulse">
                    <div className="aspect-video rounded-2xl bg-white/30" />
                    <div className="flex gap-3">
                      <div className="w-9 h-9 rounded-full bg-white/30 shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 bg-white/30 rounded w-5/6" />
                        <div className="h-3 bg-white/20 rounded w-1/2" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : visibleVideos.length === 0 ? (
              <div className="crystal-glass rounded-3xl py-16 px-6 text-center space-y-3">
                <div className="text-base font-semibold text-[#0F172A]">No videos loaded</div>
                <p className="text-sm text-slate-700">
                  Try refreshing the live YouTube feed or search any channel using the Search orb below.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setVideoSearchQuery('');
                    setVideoSearchResults(null);
                    fetchHomeFeed(selectedCategory, selectedLiveTopic);
                  }}
                  className="min-h-[44px] px-5 rounded-full crystal-orb-active text-amber-800 text-xs font-bold inline-flex items-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reload Feed</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                {visibleVideos.map((video) => {
                  const prog = watchProgress[video.id];
                  const resumePct =
                    prog && prog.duration > 0 ? (prog.currentTime / prog.duration) * 100 : 0;
                  return (
                    <VideoCard
                      key={video.id}
                      video={video}
                      onSelect={playVideo}
                      resumePercent={resumePct}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* WATCH — AUTHENTIC ANDROID MX PLAYER PRO VIEW */}
        {activeView === 'watch' && activeVideo && (
          <MxVideoPlayer
            video={activeVideo}
            relatedVideos={relatedVideos}
            resumeTimeSec={watchProgress[activeVideo.id]?.currentTime ?? 0}
            sponsorBlockEnabled={prefs.sponsorBlock}
            onChangeSponsorBlock={(sponsorBlock) => setPrefs((p) => ({ ...p, sponsorBlock }))}
            onProgressSave={handleSaveProgress}
            onFullscreenChange={setIsVideoFullscreen}
            onSelectVideo={playVideo}
            onBack={() => {
              setIsVideoFullscreen(false);
              setActiveView('home');
            }}
            onMinimize={handleMinimizeVideo}
            playbackSpeed={prefs.playbackSpeed}
            onChangePlaybackSpeed={(speed) => setPrefs((p) => ({ ...p, playbackSpeed: speed }))}
            brightness={prefs.brightness}
            onChangeBrightness={(brightness) => setPrefs((p) => ({ ...p, brightness }))}
            volume={prefs.volume}
            onChangeVolume={(volume) => setPrefs((p) => ({ ...p, volume }))}
            aspectMode={prefs.aspectMode}
            onChangeAspectMode={(aspectMode) => setPrefs((p) => ({ ...p, aspectMode }))}
            preferredQuality={prefs.preferredQuality}
            autoplayNext={prefs.autoplayNext}
            onChangeAutoplayNext={(autoplayNext) => setPrefs((p) => ({ ...p, autoplayNext }))}
          />
        )}

        {/* YT MUSIC — 100% REAL LIVE YOUTUBE MUSIC VIEW */}
        {activeView === 'music' && (
          <YtMusicView
            tracks={visibleMusicTracks}
            isLoading={loadingMusic || isSearching}
            activeTrack={activeMusicTrack}
            isPlaying={musicPlaying}
            currentTime={musicTime}
            duration={musicDuration}
            volume={prefs.volume}
            repeatTrack={musicRepeat}
            shuffleMode={musicShuffle}
            selectedMood={selectedMood}
            searchQuery={musicSearchQuery}
            onSelectMood={(mood) => {
              setSelectedMood(mood);
              setMusicSearchQuery('');
              setMusicSearchResults(null);
            }}
            onSelectTrack={playMusicTrack}
            onWatchMusicVideo={playVideo}
            onTogglePlay={toggleMusicPlay}
            onNextTrack={handleNextMusicTrack}
            onPrevTrack={handlePrevMusicTrack}
            onSeek={seekMusic}
            onChangeVolume={(volume) => setPrefs((p) => ({ ...p, volume }))}
            onToggleRepeat={() => setMusicRepeat((v) => !v)}
            onToggleShuffle={() => setMusicShuffle((v) => !v)}
            onClearSearch={() => {
              setMusicSearchQuery('');
              setMusicSearchResults(null);
            }}
          />
        )}
      </main>

      {/* Floating Crystal Video Miniplayer */}
      {videoMiniplayer && activeView !== 'watch' && !isVideoFullscreen && (
        <div className="fixed bottom-24 right-4 z-40 w-[290px] sm:w-[330px] crystal-glass-strong rounded-3xl overflow-hidden">
          <div className="relative aspect-video overflow-hidden">
            <iframe
              src={`https://www.youtube.com/embed/${videoMiniplayer.id}?autoplay=1&controls=0&disablekb=1&fs=0&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&vq=${prefs.preferredQuality}`}
              title={videoMiniplayer.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              className="relative w-full h-[calc(100%+120px)] -top-[60px] border-0 pointer-events-none"
            />
          </div>
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#0F172A] truncate">
                {videoMiniplayer.title}
              </div>
              <div className="text-[11px] text-slate-600 truncate">
                {videoMiniplayer.channel}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => playVideo(videoMiniplayer)}
                className="w-8 h-8 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center"
                aria-label="Expand video"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setVideoMiniplayer(null)}
                className="w-8 h-8 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center"
                aria-label="Close miniplayer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Crystal YT Music Mini-Bar */}
      {activeMusicTrack && activeView !== 'music' && !isVideoFullscreen && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md crystal-glass-strong rounded-full px-3 py-2 flex items-center justify-between gap-3 transition-all duration-300 ${
            navVisible ? 'bottom-24' : 'bottom-5'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveView('music')}
            className="flex items-center gap-2.5 min-w-0 text-left flex-1"
          >
            <span className="w-9 h-9 rounded-full crystal-orb-active text-amber-700 flex items-center justify-center shrink-0">
              <Disc3 className={`w-5 h-5 ${musicPlaying ? 'animate-spin' : ''}`} />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#0F172A] truncate">
                {activeMusicTrack.title}
              </div>
              <div className="text-[11px] text-slate-600 truncate">
                {activeMusicTrack.channel} · YT Music
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleMusicPlay}
              className="w-9 h-9 rounded-full crystal-orb-active text-amber-800 flex items-center justify-center"
              aria-label={musicPlaying ? 'Pause music' : 'Play music'}
            >
              {musicPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleNextMusicTrack}
              className="w-9 h-9 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center"
              aria-label="Next song"
            >
              <SkipForward className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={stopMusicStream}
              className="w-9 h-9 rounded-full crystal-orb text-slate-600 flex items-center justify-center"
              aria-label="Stop music"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 4 PURE FLOATING ROUND CRYSTAL ORBS — SCROLL-AWARE & COMPLETELY HIDDEN IN FULLSCREEN VIDEO */}
      {!isVideoFullscreen && (
        <nav
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center justify-center gap-4 pointer-events-none transition-all duration-300 ${
            navVisible
              ? 'translate-y-0 opacity-100'
              : 'translate-y-24 opacity-0'
          }`}
          aria-label="Primary floating round navigation"
        >
          {/* 1. Round Home Orb */}
          <button
            type="button"
            onClick={() => {
              if (activeView === 'home' && videoSearchQuery) {
                setVideoSearchQuery('');
                setVideoSearchResults(null);
              }
              setActiveView('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="Home"
            title="Home"
            className={`${navVisible ? 'pointer-events-auto' : 'pointer-events-none'} w-14 h-14 rounded-full flex items-center justify-center transition-all duration-150 active:scale-95 ${
              activeView === 'home' || activeView === 'watch'
                ? 'crystal-orb-active text-amber-700 scale-105'
                : 'crystal-orb text-[#0F172A] hover:scale-105'
            }`}
          >
            <Home className="w-5 h-5" />
          </button>

          {/* 2. Round YT Music Orb */}
          <button
            type="button"
            onClick={() => setActiveView('music')}
            aria-label="YT Music"
            title="YouTube Music"
            className={`${navVisible ? 'pointer-events-auto' : 'pointer-events-none'} w-14 h-14 rounded-full flex items-center justify-center transition-all duration-150 active:scale-95 ${
              activeView === 'music'
                ? 'crystal-orb-active text-amber-700 scale-105'
                : 'crystal-orb text-[#0F172A] hover:scale-105'
            }`}
          >
            <Music className="w-5 h-5" />
          </button>

          {/* 3. Round Search Orb */}
          <button
            type="button"
            onClick={handleOpenSearch}
            aria-label="Search"
            title="Search"
            className={`${navVisible ? 'pointer-events-auto' : 'pointer-events-none'} w-14 h-14 rounded-full flex items-center justify-center transition-all duration-150 active:scale-95 ${
              searchOpen
                ? 'crystal-orb-active text-amber-700 scale-105'
                : 'crystal-orb text-[#0F172A] hover:scale-105'
            }`}
          >
            <Search className="w-5 h-5" />
          </button>

          {/* 4. Round U (Control Hub & Install App) Orb */}
          <button
            type="button"
            onClick={() => setYouDrawerOpen(true)}
            aria-label="You and Settings"
            title="Control Hub & Install App"
            className={`${navVisible ? 'pointer-events-auto' : 'pointer-events-none'} w-14 h-14 rounded-full flex items-center justify-center font-display font-extrabold text-lg transition-all duration-150 active:scale-95 ${
              youDrawerOpen
                ? 'crystal-orb-active text-amber-700 scale-105'
                : 'crystal-orb text-[#0F172A] hover:scale-105'
            }`}
          >
            {account ? account.name.slice(0, 1).toUpperCase() : 'U'}
          </button>
        </nav>
      )}

      {/* Bottom Translucent Search Sheet with Voice Search & Live Only Toggle */}
      <BottomSearchSheet
        open={searchOpen}
        query={searchInput}
        targetMode={searchTargetMode}
        liveFilter={searchLiveOnly}
        recentSearches={recentSearches}
        isSearching={isSearching}
        onChangeQuery={setSearchInput}
        onChangeTargetMode={setSearchTargetMode}
        onToggleLiveFilter={() => setSearchLiveOnly((v) => !v)}
        onSubmit={runLiveSearch}
        onClearHistory={() => setRecentSearches([])}
        onClose={() => setSearchOpen(false)}
      />

      {/* Clean Crystal Glass U Control Hub */}
      <YouSettingsDrawer
        open={youDrawerOpen}
        onClose={() => setYouDrawerOpen(false)}
        account={account}
        onSaveAccount={setAccount}
        prefs={prefs}
        onChangePrefs={setPrefs}
        onResetPrefs={() => setPrefs(DEFAULT_PREFS)}
        watchHistory={watchHistory}
        watchProgress={watchProgress}
        onSelectHistoryVideo={playVideo}
        onClearHistory={() => {
          setWatchHistory([]);
          setWatchProgress({});
        }}
      />
    </div>
  );
}
