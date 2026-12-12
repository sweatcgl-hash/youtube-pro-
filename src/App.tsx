import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Film,
  Home,
  ListVideo,
  Maximize2,
  Music,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  SkipForward,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { BottomSearchSheet } from './components/BottomSearchSheet';
import { BrandLogo } from './components/BrandLogo';
import { MxVideoPlayer } from './components/MxVideoPlayer';
import { VideoCard } from './components/VideoCard';
import {
  YouSettingsDrawer,
  type HubTab,
  type MediaPrefs,
  type UserAccount,
  type WatchProgressEntry,
} from './components/YouSettingsDrawer';
import { YtMusicView } from './components/YtMusicView';
import {
  VIDEO_CATEGORIES,
  extractYouTubeVideoId,
  makeChannelAccent,
  makeChannelInitials,
  type VideoItem,
} from './data/videos';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { syncOsMediaSession } from './lib/mediaSession';
import {
  DEFAULT_INTEREST_PROFILE,
  getTopAffinityQueries,
  rankAndFilterVideos,
  recordInterestSignal,
  type UserInterestProfile,
} from './lib/recommendEngine';
import { loadYouTubeIframeApi, type YTPlayerInstance } from './lib/ytApi';

type ActiveView = 'home' | 'music' | 'watch';

interface ApiMediaPayload {
  id: string;
  title: string;
  channel: string;
  channelAvatar?: string;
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
  interests: 'premium_interest_algo_v1',
  queue: 'premium_saved_queue_v1',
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
    channelAvatar: item.channelAvatar,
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
  const [selectedCategory, setSelectedCategory] = useState('For You');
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

  // Mobile scroll-only floating crystal orbs (ZERO permanent bottom bar — appears on scroll up/down, vanishes idle & in Fullscreen!)
  const [navVisible, setNavVisible] = useState(false);
  const scrollHideTimerRef = useRef<number | null>(null);

  // Subtle crystal feedback toast
  const [appToast, setAppToast] = useState<string | null>(null);
  const appToastTimerRef = useRef<number | null>(null);

  const showAppToast = useCallback((msg: string) => {
    setAppToast(msg);
    if (appToastTimerRef.current) window.clearTimeout(appToastTimerRef.current);
    appToastTimerRef.current = window.setTimeout(() => setAppToast(null), 2000);
  }, []);

  // U Hub Modal (Install App · Queue · Account · Player Engine · My Algorithm · History · Private DNS)
  const [youDrawerOpen, setYouDrawerOpen] = useState(false);
  const [youDrawerTab, setYouDrawerTab] = useState<HubTab>('account');

  const openHub = useCallback((tab: HubTab = 'account') => {
    setYouDrawerTab(tab);
    setYouDrawerOpen(true);
  }, []);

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

  const [savedQueue, setSavedQueue] = useState<VideoItem[]>(() =>
    readJson<VideoItem[]>(STORAGE_KEYS.queue, [])
  );

  const [watchProgress, setWatchProgress] = useState<Record<string, WatchProgressEntry>>(() =>
    readJson<Record<string, WatchProgressEntry>>(STORAGE_KEYS.progress, {})
  );

  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    readJson<string[]>(STORAGE_KEYS.searches, [])
  );

  const [interestProfile, setInterestProfile] = useState<UserInterestProfile>(() => ({
    ...DEFAULT_INTEREST_PROFILE,
    ...readJson<Partial<UserInterestProfile>>(STORAGE_KEYS.interests, {}),
  }));

  const interestProfileRef = useRef(interestProfile);
  interestProfileRef.current = interestProfile;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(prefs));
      localStorage.setItem(STORAGE_KEYS.account, JSON.stringify(account));
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(watchHistory.slice(0, 40)));
      localStorage.setItem(STORAGE_KEYS.queue, JSON.stringify(savedQueue.slice(0, 50)));
      localStorage.setItem(STORAGE_KEYS.progress, JSON.stringify(watchProgress));
      localStorage.setItem(STORAGE_KEYS.searches, JSON.stringify(recentSearches.slice(0, 10)));
      localStorage.setItem(STORAGE_KEYS.interests, JSON.stringify(interestProfile));
    } catch {
      // Ignore storage quota issues
    }
  }, [prefs, account, watchHistory, savedQueue, watchProgress, recentSearches, interestProfile]);

  // Brief 2.2s launch peek for mobile floating orbs, then strictly scroll-triggered
  useEffect(() => {
    setNavVisible(true);
    const introTimer = window.setTimeout(() => {
      setNavVisible(false);
    }, 2200);
    return () => window.clearTimeout(introTimer);
  }, []);

  useEffect(() => {
    if (isVideoFullscreen) {
      setNavVisible(false);
      return;
    }

    const revealTemporarily = () => {
      setNavVisible(true);
      if (scrollHideTimerRef.current) window.clearTimeout(scrollHideTimerRef.current);
      scrollHideTimerRef.current = window.setTimeout(() => {
        setNavVisible(false);
      }, 2400);
    };

    window.addEventListener('scroll', revealTemporarily, { passive: true });
    window.addEventListener('wheel', revealTemporarily, { passive: true });
    window.addEventListener('touchmove', revealTemporarily, { passive: true });
    return () => {
      window.removeEventListener('scroll', revealTemporarily);
      window.removeEventListener('wheel', revealTemporarily);
      window.removeEventListener('touchmove', revealTemporarily);
      if (scrollHideTimerRef.current) window.clearTimeout(scrollHideTimerRef.current);
    };
  }, [isVideoFullscreen]);

  const affinityQueryKey = useMemo(
    () => getTopAffinityQueries(interestProfile, 4).join('|'),
    [interestProfile]
  );

  const savedQueueIds = useMemo(() => new Set(savedQueue.map((item) => item.id)), [savedQueue]);

  // Fetch Real Live YouTube Feed (For You Personalized Algorithm OR Category OR Live Channels)
  const fetchHomeFeed = useCallback(async (category: string, queriesKey: string) => {
    setLoadingHome(true);
    try {
      let url: string;
      if (category === 'For You') {
        url = queriesKey
          ? `/api/youtube/recommended?queries=${encodeURIComponent(queriesKey)}`
          : `/api/youtube/recommended`;
      } else {
        const qs = new URLSearchParams({ category });
        url = `/api/youtube/feed?${qs.toString()}`;
      }

      const res = await fetch(url);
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
    fetchHomeFeed(selectedCategory, affinityQueryKey);
  }, [selectedCategory, affinityQueryKey, fetchHomeFeed]);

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

  // Fetch Strictly On-Topic Related Videos for the currently playing video
  useEffect(() => {
    if (!activeVideo) {
      setLiveRelated([]);
      return;
    }
    let cancelled = false;
    const topicHint = activeVideo.title
      .replace(/\|.*|\(.*?\)|\[.*?\]/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 5)
      .join(' ');
    const query = `${activeVideo.channel} ${topicHint}`.trim();

    fetch(`/api/youtube/search?q=${encodeURIComponent(query)}`)
      .then((res) => res.json() as Promise<MediaFeedResponse>)
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data.items) && data.items.length > 0) {
          const cleaned = rankAndFilterVideos(
            mapApiItems(data.items, 'video').filter((v) => v.id !== activeVideo.id),
            interestProfileRef.current
          );
          setLiveRelated(cleaned.slice(0, 12));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeVideo?.id, activeVideo?.channel, activeVideo?.title]);

  const visibleVideos = useMemo(() => {
    const raw = videoSearchResults !== null ? videoSearchResults : homeVideos;
    return rankAndFilterVideos(raw, interestProfile);
  }, [videoSearchResults, homeVideos, interestProfile]);

  const visibleMusicTracks = useMemo(() => {
    if (musicSearchResults !== null) return musicSearchResults;
    return musicFeed;
  }, [musicSearchResults, musicFeed]);

  const relatedVideos = useMemo(() => {
    const pool =
      liveRelated.length > 0
        ? liveRelated
        : videoSearchResults && videoSearchResults.length > 1
          ? videoSearchResults
          : homeVideos;
    const filtered = rankAndFilterVideos(pool, interestProfile);
    if (!activeVideo) return filtered.slice(0, 12);
    return filtered.filter((v) => v.id !== activeVideo.id).slice(0, 12);
  }, [liveRelated, videoSearchResults, homeVideos, activeVideo, interestProfile]);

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
      setInterestProfile((prev) =>
        recordInterestSignal(prev, {
          title: video.title,
          channel: video.channel,
          category: video.category,
          weight: 4,
        })
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [stopMusicStream]
  );

  const playMusicTrack = useCallback((track: VideoItem) => {
    setActiveVideo(null);
    setVideoMiniplayer(null);
    setIsVideoFullscreen(false);
    setActiveMusicTrack({ ...track, kind: 'music' });
    setActiveView('music');
  }, []);

  const handleToggleQueue = useCallback(
    (item: VideoItem) => {
      setSavedQueue((prev) => {
        const exists = prev.some((q) => q.id === item.id);
        if (exists) {
          showAppToast('Removed from Queue');
          return prev.filter((q) => q.id !== item.id);
        }
        showAppToast('Saved to Queue');
        return [item, ...prev].slice(0, 50);
      });
    },
    [showAppToast]
  );

  const handlePlayQueueItem = useCallback(
    (item: VideoItem) => {
      if (item.kind === 'music') {
        playMusicTrack(item);
      } else {
        playVideo(item);
      }
    },
    [playMusicTrack, playVideo]
  );

  const handleSaveProgress = useCallback((videoId: string, currentTime: number, duration: number) => {
    setWatchProgress((prev) => ({
      ...prev,
      [videoId]: { currentTime, duration, updatedAt: Date.now() },
    }));
  }, []);

  const handleNotInterested = useCallback(
    (video: VideoItem) => {
      setInterestProfile((prev) => ({
        ...prev,
        hiddenVideoIds: Array.from(new Set([...prev.hiddenVideoIds, video.id])).slice(-150),
      }));
      showAppToast('Video hidden from feed');
    },
    [showAppToast]
  );

  const handleBlockChannel = useCallback(
    (channel: string) => {
      const clean = channel.trim();
      if (!clean) return;
      setInterestProfile((prev) => ({
        ...prev,
        blockedChannels: Array.from(new Set([...prev.blockedChannels, clean])),
      }));
      showAppToast(`Hidden ${clean}`);
    },
    [showAppToast]
  );

  const handleTogglePinnedTopic = useCallback((topic: string) => {
    setInterestProfile((prev) => {
      const exists = prev.pinnedTopics.includes(topic);
      return {
        ...prev,
        pinnedTopics: exists
          ? prev.pinnedTopics.filter((t) => t !== topic)
          : [topic, ...prev.pinnedTopics].slice(0, 8),
      };
    });
  }, []);

  const handleAddCustomTopic = useCallback((topic: string) => {
    const clean = topic.trim();
    if (!clean) return;
    setInterestProfile((prev) => ({
      ...prev,
      pinnedTopics: Array.from(new Set([clean, ...prev.pinnedTopics])).slice(0, 8),
    }));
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
      setRecentSearches((prev) =>
        [q, ...prev.filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, 10)
      );

      if (mode === 'video' && !extractYouTubeVideoId(q)) {
        setInterestProfile((prev) => recordInterestSignal(prev, { query: q, weight: 5 }));
      }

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
    <div className="min-h-screen min-h-[100dvh] flex flex-col text-[#0F172A]">
      {/* Hidden 1x1 Real YouTube Music Audio Engine */}
      <div
        ref={musicMountRef}
        className="fixed -left-[9999px] -top-[9999px] w-px h-px opacity-0 pointer-events-none"
        aria-hidden="true"
      />

      {/* ADAPTIVE TABLET & DESKTOP FLOATING ULTRA-TRANSPARENT NATIVE SIDE RAIL (Automatically fits any tablet / iPad / laptop!) */}
      {!isVideoFullscreen && (
        <aside
          className="hidden md:flex fixed left-3 top-1/2 -translate-y-1/2 z-30 flex-col items-center gap-3 py-3 px-2 rounded-[2rem] crystal-sheer"
          aria-label="Tablet navigation rail"
        >
          <button
            type="button"
            onClick={() => {
              setActiveView('home');
              if (selectedCategory === 'Live') setSelectedCategory('For You');
              setVideoSearchResults(null);
              setVideoSearchQuery('');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`w-12 h-12 rounded-full flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 ${
              (activeView === 'home' || activeView === 'watch') && selectedCategory !== 'Live'
                ? 'crystal-orb-active text-amber-800'
                : 'hover:bg-white/25 text-[#0F172A]'
            }`}
            title="Home"
            aria-label="Home"
          >
            <Home className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('home');
              setSelectedCategory('Live');
              setVideoSearchResults(null);
              setVideoSearchQuery('');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${
              activeView === 'home' && selectedCategory === 'Live'
                ? 'crystal-live-active text-rose-700'
                : 'hover:bg-white/25 text-[#0F172A]'
            }`}
            title="Live TV"
            aria-label="Live TV"
          >
            <Radio className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveView('music')}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${
              activeView === 'music'
                ? 'crystal-orb-active text-amber-800'
                : 'hover:bg-white/25 text-[#0F172A]'
            }`}
            title="YT Music"
            aria-label="YT Music"
          >
            <Music className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleOpenSearch}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-95 ${
              searchOpen ? 'crystal-orb-active text-amber-800' : 'hover:bg-white/25 text-[#0F172A]'
            }`}
            title="Search"
            aria-label="Search"
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => openHub('queue')}
            className="relative w-12 h-12 rounded-full flex items-center justify-center hover:bg-white/25 text-[#0F172A] transition-all active:scale-95"
            title="Saved Queue"
            aria-label="Saved Queue"
          >
            <ListVideo className="w-5 h-5" />
            {savedQueue.length > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                {savedQueue.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openHub('account')}
            className={`w-12 h-12 rounded-full flex items-center justify-center font-display font-extrabold text-sm transition-all active:scale-95 ${
              youDrawerOpen
                ? 'crystal-orb-active text-amber-800'
                : 'crystal-orb text-[#0F172A] hover:scale-105'
            }`}
            title="You & Settings"
            aria-label="You and Settings"
          >
            {account ? account.name.slice(0, 1).toUpperCase() : 'U'}
          </button>
        </aside>
      )}

      {/* PURE FLOATING NATIVE APP HEADER — ZERO BROWSER BAR! */}
      {!isVideoFullscreen && (
        <header className="pt-safe pb-1 px-3 sm:px-6 md:pl-[92px] flex items-center justify-between gap-3 w-full max-w-[1680px] mx-auto">
          <button
            type="button"
            onClick={() => {
              setActiveView('home');
              setSelectedCategory('For You');
              setVideoSearchResults(null);
              setVideoSearchQuery('');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="py-1.5 active:scale-[0.98] transition-transform"
            aria-label="Premium Plus Home"
          >
            <BrandLogo />
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full crystal-sheer text-[11px] font-semibold text-amber-900">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline</span>
              </span>
            )}

            {/* Quick 1-Tap Search (Always reachable on Mobile & Tablet for BOTH Video & YT Music) */}
            <button
              type="button"
              onClick={handleOpenSearch}
              className="w-10 h-10 rounded-full crystal-sheer hover:bg-white/25 text-[#0F172A] flex items-center justify-center active:scale-95 transition-all"
              aria-label="Search"
              title="Search"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>

            {/* Quick Saved Queue Button */}
            <button
              type="button"
              onClick={() => openHub('queue')}
              className="relative w-10 h-10 rounded-full crystal-sheer hover:bg-white/25 text-[#0F172A] flex items-center justify-center active:scale-95 transition-all md:hidden"
              aria-label="Saved Queue"
              title="Saved Queue"
            >
              <ListVideo className="w-[18px] h-[18px]" />
              {savedQueue.length > 0 && (
                <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {savedQueue.length}
                </span>
              )}
            </button>

            {/* Quick Switch YT Music / Home button on Mobile top-right for 1-tap native feel */}
            <button
              type="button"
              onClick={() => setActiveView(activeView === 'music' ? 'home' : 'music')}
              className={`w-10 h-10 rounded-full flex items-center justify-center active:scale-95 transition-all md:hidden ${
                activeView === 'music'
                  ? 'crystal-orb-active text-amber-800'
                  : 'crystal-sheer hover:bg-white/25 text-[#0F172A]'
              }`}
              aria-label={activeView === 'music' ? 'Switch to Video' : 'Switch to YT Music'}
              title={activeView === 'music' ? 'Video Feed' : 'YT Music'}
            >
              {activeView === 'music' ? (
                <Home className="w-[18px] h-[18px]" />
              ) : (
                <Music className="w-[18px] h-[18px]" />
              )}
            </button>
          </div>
        </header>
      )}

      {/* Main Content Canvas — Auto-Fits Any Phone, Tablet Portrait/Landscape, or Desktop */}
      <main
        className={`flex-1 w-full max-w-[1680px] mx-auto px-3 sm:px-6 ${
          isVideoFullscreen ? '' : 'md:pl-[92px]'
        } pt-1.5 sm:pt-2.5 pb-20 md:pb-10`}
      >
        {/* HOME — SINGLE CLEAN CATEGORY ROW (ZERO DOUBLE TITLE BARS, ZERO "RESULTS FOR" BANNER!) */}
        {activeView === 'home' && (
          <div className="space-y-4">
            {/* Strictly ONE single horizontal transparent category strip */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {videoSearchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setVideoSearchQuery('');
                    setVideoSearchResults(null);
                  }}
                  className="min-h-[36px] px-3 rounded-full crystal-orb-active text-amber-900 text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>All</span>
                </button>
              )}
              {VIDEO_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat && !videoSearchQuery;
                const isLiveCat = cat === 'Live';
                const isForYou = cat === 'For You';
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
                    className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all ${
                      active
                        ? isLiveCat
                          ? 'crystal-live-active text-rose-700'
                          : 'crystal-orb-active text-amber-900'
                        : 'crystal-sheer text-[#0F172A] hover:bg-white/25'
                    }`}
                  >
                    {isForYou && <Sparkles className="w-3.5 h-3.5 text-amber-600" />}
                    {isLiveCat && (
                      <span
                        className={`w-2 h-2 rounded-full ${
                          active ? 'bg-rose-600 animate-pulse' : 'bg-rose-500'
                        }`}
                      />
                    )}
                    {isCinemaCat && <Film className="w-3.5 h-3.5 text-sky-600" />}
                    <span>{cat}</span>
                  </button>
                );
              })}
            </div>

            {loadingHome || isSearching ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-y-6 sm:gap-5">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div key={i} className="animate-pulse">
                    <div className="-mx-3 sm:mx-0 aspect-video sm:rounded-2xl bg-white/22" />
                    <div className="pt-2.5 flex gap-3">
                      <div className="w-10 h-10 rounded-full bg-white/25 shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 bg-white/25 rounded w-5/6" />
                        <div className="h-3 bg-white/16 rounded w-1/2" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : visibleVideos.length === 0 ? (
              <div className="crystal-sheer rounded-3xl py-16 px-6 text-center space-y-3">
                <div className="text-base font-bold text-[#0F172A]">No videos found</div>
                <p className="text-sm text-slate-700">
                  Reload your personalized feed or search any video or live channel.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setVideoSearchQuery('');
                    setVideoSearchResults(null);
                    fetchHomeFeed(selectedCategory, affinityQueryKey);
                  }}
                  className="min-h-[42px] px-5 rounded-full crystal-orb-active text-amber-900 text-xs font-bold inline-flex items-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reload Feed</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-y-6 sm:gap-5">
                {visibleVideos.map((video) => {
                  const prog = watchProgress[video.id];
                  const resumePct =
                    prog && prog.duration > 0 ? (prog.currentTime / prog.duration) * 100 : 0;
                  return (
                    <VideoCard
                      key={video.id}
                      video={video}
                      onSelect={playVideo}
                      onListenAudio={(v) => {
                        playMusicTrack(v);
                        showAppToast('Playing as Background Audio');
                      }}
                      onToggleQueue={handleToggleQueue}
                      inQueue={savedQueueIds.has(video.id)}
                      onNotInterested={handleNotInterested}
                      onBlockChannel={handleBlockChannel}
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
            onListenAudio={(v) => {
              playMusicTrack(v);
              showAppToast('Playing as Background Audio');
            }}
            onToggleQueue={handleToggleQueue}
            inQueue={savedQueueIds.has(activeVideo.id)}
            onNotInterested={handleNotInterested}
            onBlockChannel={handleBlockChannel}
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

        {/* YT MUSIC — ULTRA-TRANSPARENT CRYSTAL HI-FI TURNTABLE + DIRECT SONG SEARCH */}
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
            onSearchSongs={(q) => runLiveSearch(q, 'music', false)}
            onSelectTrack={playMusicTrack}
            onWatchMusicVideo={playVideo}
            onAddToQueue={handleToggleQueue}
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

      {/* Subtle Floating Crystal Toast */}
      {appToast && !isVideoFullscreen && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full crystal-glass-strong text-xs font-bold text-[#0F172A] pointer-events-none">
          {appToast}
        </div>
      )}

      {/* Floating Crystal Video Miniplayer */}
      {videoMiniplayer && activeView !== 'watch' && !isVideoFullscreen && (
        <div className="fixed bottom-24 right-4 z-40 w-[260px] sm:w-[320px] crystal-glass-strong rounded-3xl overflow-hidden">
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

      {/* Floating Compact Circular Music Disc Bubble (ZERO wide bottom bar!) */}
      {activeMusicTrack && activeView !== 'music' && !isVideoFullscreen && (
        <div
          className={`fixed right-4 z-40 flex items-center gap-2 transition-all duration-300 ${
            navVisible ? 'bottom-24 md:bottom-6' : 'bottom-5 md:bottom-6'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveView('music')}
            className="w-12 h-12 rounded-full crystal-orb-active p-1 flex items-center justify-center shadow-md"
            title={`${activeMusicTrack.title} · Open Music`}
            aria-label="Open now playing music"
          >
            <img
              src={activeMusicTrack.thumbnail}
              alt={activeMusicTrack.title}
              referrerPolicy="no-referrer"
              className={`w-full h-full rounded-full object-cover ${
                musicPlaying ? 'animate-[spin_8s_linear_infinite]' : ''
              }`}
            />
          </button>
          <button
            type="button"
            onClick={toggleMusicPlay}
            className="w-10 h-10 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center"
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
            className="w-10 h-10 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center"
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
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* MOBILE ONLY: 4 PURE FLOATING ROUND CRYSTAL ORBS — ZERO BAR BEHIND THEM · SCROLL-ONLY · HIDDEN IN FULLSCREEN */}
      {!isVideoFullscreen && (
        <nav
          className={`md:hidden fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center justify-center gap-4 pb-safe pointer-events-none transition-all duration-300 ${
            navVisible
              ? 'translate-y-0 opacity-100 scale-100'
              : 'translate-y-20 opacity-0 scale-90'
          }`}
          aria-label="Primary floating round navigation"
        >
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
                ? 'crystal-orb-active text-amber-800 scale-105'
                : 'crystal-orb text-[#0F172A] hover:scale-105'
            }`}
          >
            <Home className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveView('music')}
            aria-label="YT Music"
            title="YouTube Music"
            className={`${navVisible ? 'pointer-events-auto' : 'pointer-events-none'} w-14 h-14 rounded-full flex items-center justify-center transition-all duration-150 active:scale-95 ${
              activeView === 'music'
                ? 'crystal-orb-active text-amber-800 scale-105'
                : 'crystal-orb text-[#0F172A] hover:scale-105'
            }`}
          >
            <Music className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleOpenSearch}
            aria-label="Search"
            title="Search"
            className={`${navVisible ? 'pointer-events-auto' : 'pointer-events-none'} w-14 h-14 rounded-full flex items-center justify-center transition-all duration-150 active:scale-95 ${
              searchOpen
                ? 'crystal-orb-active text-amber-800 scale-105'
                : 'crystal-orb text-[#0F172A] hover:scale-105'
            }`}
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => openHub('account')}
            aria-label="You and Settings"
            title="Control Hub & My Algorithm"
            className={`${navVisible ? 'pointer-events-auto' : 'pointer-events-none'} w-14 h-14 rounded-full flex items-center justify-center font-display font-extrabold text-lg transition-all duration-150 active:scale-95 ${
              youDrawerOpen
                ? 'crystal-orb-active text-amber-800 scale-105'
                : 'crystal-orb text-[#0F172A] hover:scale-105'
            }`}
          >
            {account ? account.name.slice(0, 1).toUpperCase() : 'U'}
          </button>
        </nav>
      )}

      {/* Bottom Translucent Search Sheet with Hindi+English Voice Search & Live Only Toggle */}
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

      {/* Clean Crystal Glass U Control Hub with Queue, My Algorithm, History & Install App */}
      <YouSettingsDrawer
        open={youDrawerOpen}
        initialTab={youDrawerTab}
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
        interestProfile={interestProfile}
        onTogglePinnedTopic={handleTogglePinnedTopic}
        onAddCustomTopic={handleAddCustomTopic}
        onUnblockChannel={(ch) =>
          setInterestProfile((prev) => ({
            ...prev,
            blockedChannels: prev.blockedChannels.filter((c) => c !== ch),
          }))
        }
        onResetAlgorithm={() => setInterestProfile(DEFAULT_INTEREST_PROFILE)}
        savedQueue={savedQueue}
        onPlayQueueItem={handlePlayQueueItem}
        onRemoveQueueItem={(id) =>
          setSavedQueue((prev) => prev.filter((item) => item.id !== id))
        }
        onClearQueue={() => setSavedQueue([])}
      />
    </div>
  );
}
