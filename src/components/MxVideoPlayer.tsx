import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Captions,
  Check,
  FastForward,
  FlipHorizontal2,
  Headphones,
  ListPlus,
  ListVideo,
  Lock,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  Rewind,
  Scaling,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { SponsorSegment, VideoChapter, VideoItem } from '../data/videos';
import {
  formatTimecode,
  humanQualityLabel,
  loadYouTubeIframeApi,
  type YTCaptionTrack,
  type YTPlayerInstance,
} from '../lib/ytApi';
import { ChannelPlayerLogo } from './ChannelPlayerLogo';
import { VideoCard } from './VideoCard';

export type AspectMode = 'fit' | 'fill' | 'stretch';
export type ColorProfile = 'natural' | 'vivid' | 'cinema' | 'warm';
type BottomSheetMenu = 'quality' | 'cc' | 'audio' | 'settings' | null;

interface MxVideoPlayerProps {
  video: VideoItem;
  relatedVideos: VideoItem[];
  resumeTimeSec?: number;
  sponsorBlockEnabled: boolean;
  onChangeSponsorBlock: (enabled: boolean) => void;
  onProgressSave?: (videoId: string, currentTime: number, duration: number) => void;
  onFullscreenChange?: (isFs: boolean) => void;
  onSelectVideo: (video: VideoItem) => void;
  onListenAudio?: (video: VideoItem) => void;
  onToggleQueue?: (video: VideoItem) => void;
  inQueue?: boolean;
  onNotInterested?: (video: VideoItem) => void;
  onBlockChannel?: (channel: string) => void;
  onBack: () => void;
  onMinimize: () => void;
  playbackSpeed: number;
  onChangePlaybackSpeed: (speed: number) => void;
  brightness: number;
  onChangeBrightness: (value: number) => void;
  volume: number;
  onChangeVolume: (value: number) => void;
  aspectMode: AspectMode;
  onChangeAspectMode: (mode: AspectMode) => void;
  preferredQuality: 'hd2160' | 'hd1440' | 'hd1080';
  autoplayNext: boolean;
  onChangeAutoplayNext: (value: boolean) => void;
}

type DragAxis = 'pending' | 'vertical' | 'horizontal';

const SPEED_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SLEEP_STEPS = [0, 15, 30, 60];
const ASPECT_ORDER: AspectMode[] = ['fit', 'fill', 'stretch'];
const ASPECT_LABELS: Record<AspectMode, string> = {
  fit: 'Fit',
  fill: 'Zoom',
  stretch: 'Stretch',
};

const QUALITY_OPTIONS: Array<{ id: string; label: string; detail: string }> = [
  { id: 'hd2160', label: '4K', detail: '2160p Ultra HD' },
  { id: 'hd1440', label: '2K', detail: '1440p QHD' },
  { id: 'hd1080', label: '1080p', detail: 'Full HD' },
  { id: 'hd720', label: '720p', detail: 'HD' },
  { id: 'large', label: '480p', detail: 'Standard' },
  { id: 'default', label: 'Auto', detail: 'Adaptive' },
];

const AUDIO_PROFILES = [
  { id: 'original', label: 'Original Audio', detail: 'Default YouTube Channel' },
  { id: 'dolby', label: 'Crystal Spatial', detail: 'Wide Cinema Soundstage' },
  { id: 'bass', label: 'Deep Bass Boost', detail: 'Music & Action Punch' },
  { id: 'vocal', label: 'Voice Clarity', detail: 'Podcast & Dialog Boost' },
];

const COLOR_PROFILES: Array<{ id: ColorProfile; label: string; css: string }> = [
  { id: 'natural', label: 'Natural', css: '' },
  { id: 'vivid', label: 'Vivid HDR', css: 'contrast(1.12) saturate(1.28)' },
  { id: 'cinema', label: 'Cinema', css: 'contrast(1.10) saturate(1.10)' },
  { id: 'warm', label: 'Eye Comfort', css: 'sepia(0.18) saturate(1.06)' },
];

export function MxVideoPlayer({
  video,
  relatedVideos,
  resumeTimeSec = 0,
  sponsorBlockEnabled,
  onChangeSponsorBlock,
  onProgressSave,
  onFullscreenChange,
  onSelectVideo,
  onListenAudio,
  onToggleQueue,
  inQueue = false,
  onNotInterested,
  onBlockChannel,
  onBack,
  onMinimize,
  playbackSpeed,
  onChangePlaybackSpeed,
  brightness,
  onChangeBrightness,
  volume,
  onChangeVolume,
  aspectMode,
  onChangeAspectMode,
  preferredQuality,
  autoplayNext,
  onChangeAutoplayNext,
}: MxVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerMountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const hideHudTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const holdSpeedTimerRef = useRef<number | null>(null);
  const holdBoostActiveRef = useRef(false);
  const fallbackAttemptedRef = useRef(false);
  const skippedSegmentsRef = useRef<Set<string>>(new Set());
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' | 'center' }>({
    time: 0,
    side: 'center',
  });

  const dragStateRef = useRef<{
    active: boolean;
    axis: DragAxis;
    side: 'left' | 'right';
    startX: number;
    startY: number;
    startValue: number;
    startTime: number;
    targetSeekTime: number;
    rectWidth: number;
    rotated: boolean;
  } | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isLocked, setIsLocked] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);

  // Fullscreen + Auto-Horizontal Mobile Cinema Mode
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [rotateLandscape, setRotateLandscape] = useState(false);

  // Pro Playback Features (SponsorBlock, Chapters, A-B Loop, Picture Engine, 2x Hold)
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [sleepSecondsLeft, setSleepSecondsLeft] = useState(0);
  const [colorProfile, setColorProfile] = useState<ColorProfile>('natural');
  const [mirrorVideo, setMirrorVideo] = useState(false);
  const [holdBoost2x, setHoldBoost2x] = useState(false);

  const [sponsorSegments, setSponsorSegments] = useState<SponsorSegment[]>([]);
  const [chapters, setChapters] = useState<VideoChapter[]>([]);

  // Bottom-bar YouTube controls state (Quality, CC, Audio, Settings)
  const [openMenu, setOpenMenu] = useState<BottomSheetMenu>(null);
  const [selectedQuality, setSelectedQuality] = useState<string>(preferredQuality);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [captionTracks, setCaptionTracks] = useState<YTCaptionTrack[]>([]);
  const [activeCaptionLang, setActiveCaptionLang] = useState<string>('');
  const [audioProfile, setAudioProfile] = useState<string>('original');

  // Pure floating on-screen MX Player gesture & status toasts
  const [activeGauge, setActiveGauge] = useState<'brightness' | 'volume' | null>(null);
  const [floatingToast, setFloatingToast] = useState<string | null>(null);
  const [seekOverlay, setSeekOverlay] = useState<{
    timeLabel: string;
    deltaLabel: string;
    side?: 'left' | 'right' | 'center';
  } | null>(null);

  const loopRef = useRef(loopEnabled);
  const loopARef = useRef(loopA);
  const loopBRef = useRef(loopB);
  const autoplayRef = useRef(autoplayNext);
  const relatedRef = useRef(relatedVideos);
  const speedRef = useRef(playbackSpeed);
  const volumeRef = useRef(volume);
  const qualityRef = useRef(selectedQuality);
  const openMenuRef = useRef(openMenu);
  const sponsorEnabledRef = useRef(sponsorBlockEnabled);
  const sponsorSegmentsRef = useRef(sponsorSegments);
  const onProgressSaveRef = useRef(onProgressSave);
  const resumeTimeRef = useRef(resumeTimeSec);

  loopRef.current = loopEnabled;
  loopARef.current = loopA;
  loopBRef.current = loopB;
  autoplayRef.current = autoplayNext;
  relatedRef.current = relatedVideos;
  speedRef.current = playbackSpeed;
  volumeRef.current = volume;
  qualityRef.current = selectedQuality;
  openMenuRef.current = openMenu;
  sponsorEnabledRef.current = sponsorBlockEnabled;
  sponsorSegmentsRef.current = sponsorSegments;
  onProgressSaveRef.current = onProgressSave;
  resumeTimeRef.current = resumeTimeSec;

  const scheduleHideHud = () => {
    if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
    hideHudTimerRef.current = window.setTimeout(() => {
      if (!openMenuRef.current) {
        setHudVisible(false);
      }
    }, 3200);
  };

  const revealHud = () => {
    setHudVisible(true);
    scheduleHideHud();
  };

  const clearFeedbackLater = (ms = 800) => {
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      setActiveGauge(null);
      setSeekOverlay(null);
      setFloatingToast(null);
    }, ms);
  };

  const showToast = (msg: string, ms = 1200) => {
    setFloatingToast(msg);
    clearFeedbackLater(ms);
  };

  const refreshCaptionTracks = (player: YTPlayerInstance | null) => {
    if (!player) return;
    try {
      player.loadModule?.('captions');
      const rawTracks = player.getOption?.('captions', 'tracklist');
      if (Array.isArray(rawTracks)) {
        const mapped: YTCaptionTrack[] = rawTracks
          .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
          .map((t) => ({
            languageCode: String(t.languageCode || ''),
            languageName: typeof t.languageName === 'string' ? t.languageName : undefined,
            displayName: typeof t.displayName === 'string' ? t.displayName : undefined,
            name: typeof t.name === 'string' ? t.name : undefined,
          }))
          .filter((t) => Boolean(t.languageCode));
        setCaptionTracks(mapped);
      }
    } catch {
      // Optional
    }
  };

  // Notify parent App whenever Fullscreen changes so bottom nav orbs & header hide completely
  useEffect(() => {
    onFullscreenChange?.(isFullscreen);
    return () => {
      onFullscreenChange?.(false);
    };
  }, [isFullscreen, onFullscreenChange]);

  // Fetch real SponsorBlock segments & YouTube Chapters in parallel for every video
  useEffect(() => {
    let cancelled = false;
    setSponsorSegments([]);
    setChapters([]);
    skippedSegmentsRef.current.clear();

    if (!video.isLive && video.duration !== 'LIVE') {
      fetch(`/api/youtube/sponsorblock?videoId=${encodeURIComponent(video.id)}`)
        .then((r) => r.json() as Promise<{ segments?: SponsorSegment[] }>)
        .then((data) => {
          if (!cancelled && Array.isArray(data.segments)) {
            setSponsorSegments(data.segments);
          }
        })
        .catch(() => undefined);

      fetch(`/api/youtube/chapters?videoId=${encodeURIComponent(video.id)}`)
        .then((r) => r.json() as Promise<{ chapters?: VideoChapter[] }>)
        .then((data) => {
          if (!cancelled && Array.isArray(data.chapters)) {
            setChapters(data.chapters);
          }
        })
        .catch(() => undefined);
    }

    return () => {
      cancelled = true;
    };
  }, [video.id, video.isLive, video.duration]);

  // Mount YouTube IFrame Player API
  useEffect(() => {
    let mounted = true;
    fallbackAttemptedRef.current = false;
    setCurrentTime(0);
    setDuration(0);
    setHudVisible(true);
    setOpenMenu(null);
    setLoopA(null);
    setLoopB(null);
    setSelectedQuality(preferredQuality);
    setCaptionTracks([]);
    setCaptionsEnabled(false);
    setActiveCaptionLang('');

    loadYouTubeIframeApi().then(() => {
      if (!mounted || !playerMountRef.current || !window.YT?.Player) return;

      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore
        }
        playerRef.current = null;
      }

      const targetEl = document.createElement('div');
      targetEl.className = 'w-full h-full';
      playerMountRef.current.innerHTML = '';
      playerMountRef.current.appendChild(targetEl);

      const startAt =
        !video.isLive && video.duration !== 'LIVE' && resumeTimeRef.current > 8
          ? Math.floor(resumeTimeRef.current)
          : 0;

      playerRef.current = new window.YT.Player(targetEl, {
        host: 'https://www.youtube.com',
        videoId: video.id,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          modestbranding: 1,
          iv_load_policy: 3,
          cc_load_policy: 0,
          playsinline: 1,
          origin: window.location.origin,
          vq: qualityRef.current,
        },
        events: {
          onReady: (evt) => {
            if (!mounted) return;
            const p = evt.target;
            try {
              p.setPlaybackQuality?.(qualityRef.current);
              p.setPlaybackQualityRange?.(qualityRef.current, qualityRef.current);
              p.setPlaybackRate(speedRef.current);
              p.setVolume(volumeRef.current);
              if (volumeRef.current === 0) p.mute();
              const d = p.getDuration() || 0;
              setDuration(d);
              if (startAt > 8 && d > 0 && startAt < d - 10) {
                p.seekTo(startAt, true);
                setCurrentTime(startAt);
                showToast(`Resumed at ${formatTimecode(startAt)}`, 1400);
              }
              setIsPlaying(true);
              refreshCaptionTracks(p);
              scheduleHideHud();
            } catch {
              // Ignore
            }
          },
          onStateChange: (evt) => {
            if (!mounted) return;
            const p = evt.target;
            if (evt.data === 1) {
              setIsPlaying(true);
              try {
                if (qualityRef.current !== 'default') {
                  p.setPlaybackQuality?.(qualityRef.current);
                }
                setDuration(p.getDuration() || 0);
                refreshCaptionTracks(p);
              } catch {
                // Ignore
              }
              scheduleHideHud();
            } else if (evt.data === 2) {
              setIsPlaying(false);
              setHudVisible(true);
              if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
            } else if (evt.data === 0) {
              if (loopRef.current) {
                p.seekTo(0, true);
                p.playVideo();
              } else if (autoplayRef.current && relatedRef.current.length > 0) {
                onSelectVideo(relatedRef.current[0]);
              } else {
                setIsPlaying(false);
                setHudVisible(true);
              }
            }
          },
          onError: (evt) => {
            if (!mounted || fallbackAttemptedRef.current) return;
            if (evt.data === 100 || evt.data === 101 || evt.data === 150) {
              fallbackAttemptedRef.current = true;
              fetch(
                `/api/youtube/playable-fallback?title=${encodeURIComponent(video.title)}&excludeId=${encodeURIComponent(video.id)}`
              )
                .then((r) => r.json() as Promise<{ id?: string | null }>)
                .then((data) => {
                  if (mounted && data.id && playerRef.current?.loadVideoById) {
                    playerRef.current.loadVideoById(data.id, 0);
                  }
                })
                .catch(() => undefined);
            }
          },
        },
      });
    });

    let saveTick = 0;
    const pollId = window.setInterval(() => {
      const p = playerRef.current;
      if (!p || dragStateRef.current?.axis === 'horizontal') return;
      try {
        const t = p.getCurrentTime();
        const d = p.getDuration();
        if (Number.isFinite(t)) {
          setCurrentTime(t);

          // A-B Loop enforcement
          if (loopARef.current !== null && loopBRef.current !== null && t >= loopBRef.current) {
            p.seekTo(loopARef.current, true);
            setCurrentTime(loopARef.current);
            return;
          }

          // Real SponsorBlock Auto-Skip
          if (sponsorEnabledRef.current && sponsorSegmentsRef.current.length > 0) {
            for (const seg of sponsorSegmentsRef.current) {
              const key = `${seg.start}-${seg.end}`;
              if (
                !skippedSegmentsRef.current.has(key) &&
                t >= seg.start &&
                t < seg.end - 0.5
              ) {
                skippedSegmentsRef.current.add(key);
                p.seekTo(seg.end, true);
                setCurrentTime(seg.end);
                const skippedSec = Math.round(seg.end - seg.start);
                const label = seg.category.charAt(0).toUpperCase() + seg.category.slice(1);
                showToast(`SponsorBlock · Skipped ${label} (+${skippedSec}s)`, 1600);
                break;
              }
            }
          }
        }
        if (Number.isFinite(d) && d > 0) {
          setDuration(d);
          saveTick += 1;
          if (saveTick % 7 === 0 && Number.isFinite(t) && t > 2) {
            onProgressSaveRef.current?.(video.id, t, d);
          }
        }
      } catch {
        // Ignore
      }
    }, 400);

    return () => {
      mounted = false;
      window.clearInterval(pollId);
      if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      if (holdSpeedTimerRef.current) window.clearTimeout(holdSpeedTimerRef.current);
      if (playerRef.current) {
        try {
          const t = playerRef.current.getCurrentTime();
          const d = playerRef.current.getDuration();
          if (Number.isFinite(t) && Number.isFinite(d) && d > 0 && t > 2) {
            onProgressSaveRef.current?.(video.id, t, d);
          }
          playerRef.current.destroy();
        } catch {
          // Ignore
        }
        playerRef.current = null;
      }
    };
  }, [video.id, video.title, video.isLive, video.duration, preferredQuality, onSelectVideo]);

  useEffect(() => {
    try {
      if (!holdBoostActiveRef.current) {
        playerRef.current?.setPlaybackRate(playbackSpeed);
      }
    } catch {
      // Ignore
    }
  }, [playbackSpeed]);

  useEffect(() => {
    try {
      playerRef.current?.setVolume(volume);
      if (volume === 0) {
        playerRef.current?.mute();
      } else {
        playerRef.current?.unMute();
      }
    } catch {
      // Ignore
    }
  }, [volume]);

  useEffect(() => {
    if (sleepMinutes <= 0) {
      setSleepSecondsLeft(0);
      return;
    }
    setSleepSecondsLeft(sleepMinutes * 60);
  }, [sleepMinutes]);

  useEffect(() => {
    if (sleepSecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSleepSecondsLeft((prev) => {
        if (prev <= 1) {
          try {
            playerRef.current?.pauseVideo();
          } catch {
            // Ignore
          }
          setSleepMinutes(0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepSecondsLeft]);

  // Native Fullscreen + Portrait Landscape-Rotation Sync + Keyboard Power Shortcuts
  useEffect(() => {
    const syncOrientation = () => {
      if (!isFullscreen) {
        setRotateLandscape(false);
        return;
      }
      setRotateLandscape(window.innerHeight > window.innerWidth);
    };

    const onFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        setIsFullscreen(false);
        setRotateLandscape(false);
        try {
          (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
        } catch {
          // Ignore
        }
      } else {
        syncOrientation();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
        setRotateLandscape(false);
      } else if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        seekBy(-10, 'left');
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        seekBy(10, 'right');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        onChangeVolume(Math.min(100, volumeRef.current + 5));
        setActiveGauge('volume');
        clearFeedbackLater(750);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        onChangeVolume(Math.max(0, volumeRef.current - 5));
        setActiveGauge('volume');
        clearFeedbackLater(750);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        onChangeVolume(volumeRef.current === 0 ? 85 : 0);
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        cycleAspect();
      }
    };

    syncOrientation();
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen]);

  const togglePlayPause = () => {
    const p = playerRef.current;
    if (!p) return;
    try {
      if (isPlaying) {
        p.pauseVideo();
        setIsPlaying(false);
        setHudVisible(true);
        if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
      } else {
        p.playVideo();
        setIsPlaying(true);
        revealHud();
      }
    } catch {
      // Ignore
    }
  };

  const seekBy = (deltaSec: number, side: 'left' | 'right' | 'center' = 'center') => {
    const p = playerRef.current;
    if (!p) return;
    try {
      const now = p.getCurrentTime() || currentTime;
      const maxD = duration || 99999;
      const next = Math.max(0, Math.min(maxD, now + deltaSec));
      p.seekTo(next, true);
      setCurrentTime(next);
      setSeekOverlay({
        timeLabel: formatTimecode(next),
        deltaLabel: deltaSec > 0 ? `+${deltaSec}s` : `${deltaSec}s`,
        side,
      });
      clearFeedbackLater(800);
    } catch {
      // Ignore
    }
  };

  const handleScrub = (nextTime: number) => {
    const p = playerRef.current;
    setCurrentTime(nextTime);
    if (!p) return;
    try {
      p.seekTo(nextTime, true);
      scheduleHideHud();
    } catch {
      // Ignore
    }
  };

  const applyQuality = (qId: string) => {
    setSelectedQuality(qId);
    const p = playerRef.current;
    try {
      if (qId === 'default') {
        p?.setPlaybackQuality?.('default');
      } else {
        p?.setPlaybackQuality?.(qId);
        p?.setPlaybackQualityRange?.(qId, qId);
      }
    } catch {
      // Ignore
    }
    setOpenMenu(null);
    showToast(`Quality · ${humanQualityLabel(qId)}`, 1000);
    revealHud();
  };

  const applyCaptionTrack = (langCode: string) => {
    const p = playerRef.current;
    try {
      if (!langCode) {
        p?.setOption?.('captions', 'track', {});
        p?.unloadModule?.('captions');
        setCaptionsEnabled(false);
        setActiveCaptionLang('');
        showToast('Subtitles · OFF', 900);
      } else {
        p?.loadModule?.('captions');
        p?.setOption?.('captions', 'track', { languageCode: langCode });
        setCaptionsEnabled(true);
        setActiveCaptionLang(langCode);
        showToast(`CC · ${langCode.toUpperCase()}`, 900);
      }
    } catch {
      // Ignore
    }
    setOpenMenu(null);
    revealHud();
  };

  const toggleMenu = (menu: BottomSheetMenu) => {
    setOpenMenu((prev) => (prev === menu ? null : menu));
    setHudVisible(true);
    if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
  };

  const cycleAspect = () => {
    const next = ASPECT_ORDER[(ASPECT_ORDER.indexOf(aspectMode) + 1) % ASPECT_ORDER.length];
    onChangeAspectMode(next);
    showToast(`Ratio · ${ASPECT_LABELS[next]}`, 1000);
    revealHud();
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!isFullscreen) {
      setIsFullscreen(true);
      let orientationLocked = false;

      if (el) {
        try {
          if (el.requestFullscreen) {
            await el.requestFullscreen();
          }
        } catch {
          // Seamless full-viewport fallback
        }
      }

      try {
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>;
        };
        if (orientation?.lock) {
          await orientation.lock('landscape');
          orientationLocked = true;
        }
      } catch {
        orientationLocked = false;
      }

      if (!orientationLocked && window.innerHeight > window.innerWidth) {
        setRotateLandscape(true);
      } else {
        setRotateLandscape(false);
      }
      revealHud();
    } else {
      setIsFullscreen(false);
      setRotateLandscape(false);
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch {
        // Ignore
      }
      try {
        (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
      } catch {
        // Ignore
      }
      revealHud();
    }
  };

  const endHoldSpeedBoost = () => {
    if (holdSpeedTimerRef.current) {
      window.clearTimeout(holdSpeedTimerRef.current);
      holdSpeedTimerRef.current = null;
    }
    if (holdBoostActiveRef.current) {
      holdBoostActiveRef.current = false;
      setHoldBoost2x(false);
      try {
        playerRef.current?.setPlaybackRate(speedRef.current);
      } catch {
        // Ignore
      }
    }
  };

  // Authentic Android MX Player + YouTube Pro Gestures (Brightness, Volume, Seek, Double-Tap, Hold 2x)
  const handleGesturePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLocked) return;
    if (openMenu) {
      setOpenMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = rotateLandscape
      ? (e.clientY - rect.top) / Math.max(rect.height, 1)
      : (e.clientX - rect.left) / Math.max(rect.width, 1);
    const side: 'left' | 'right' = relX < 0.5 ? 'left' : 'right';

    dragStateRef.current = {
      active: true,
      axis: 'pending',
      side,
      startX: e.clientX,
      startY: e.clientY,
      startValue: side === 'left' ? brightness : volume,
      startTime: currentTime,
      targetSeekTime: currentTime,
      rectWidth: Math.max(rotateLandscape ? rect.height : rect.width, 240),
      rotated: rotateLandscape,
    };

    // Start 450ms long-press timer for instant 2x speed boost (YouTube / ReVanced gesture)
    if (holdSpeedTimerRef.current) window.clearTimeout(holdSpeedTimerRef.current);
    holdSpeedTimerRef.current = window.setTimeout(() => {
      if (dragStateRef.current && dragStateRef.current.axis === 'pending') {
        holdBoostActiveRef.current = true;
        setHoldBoost2x(true);
        try {
          playerRef.current?.setPlaybackRate(2);
        } catch {
          // Ignore
        }
      }
    }, 450);

    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleGesturePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !drag.active || isLocked) return;

    const dx = drag.rotated ? e.clientY - drag.startY : e.clientX - drag.startX;
    const dy = drag.rotated ? e.clientX - drag.startX : drag.startY - e.clientY;

    if (drag.axis === 'pending') {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      endHoldSpeedBoost();
      drag.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    }

    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);

    if (drag.axis === 'vertical') {
      if (drag.side === 'left') {
        const next = Math.round(Math.max(30, Math.min(150, drag.startValue + dy * 0.6)));
        onChangeBrightness(next);
        setActiveGauge('brightness');
        setSeekOverlay(null);
      } else {
        const next = Math.round(Math.max(0, Math.min(100, drag.startValue + dy * 0.55)));
        onChangeVolume(next);
        setActiveGauge('volume');
        setSeekOverlay(null);
      }
    } else if (drag.axis === 'horizontal') {
      const maxDur = duration || 600;
      const seekSpan = Math.min(180, Math.max(60, maxDur * 0.25));
      const deltaSec = Math.round((dx / drag.rectWidth) * seekSpan);
      const next = Math.max(0, Math.min(maxDur, drag.startTime + deltaSec));
      drag.targetSeekTime = next;
      setCurrentTime(next);
      setActiveGauge(null);
      const sign = deltaSec >= 0 ? '+' : '-';
      setSeekOverlay({
        timeLabel: formatTimecode(next),
        deltaLabel: `${sign}${formatTimecode(Math.abs(deltaSec))}`,
        side: 'center',
      });
    }
  };

  const handleGesturePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasHoldBoost = holdBoostActiveRef.current;
    endHoldSpeedBoost();

    const drag = dragStateRef.current;
    dragStateRef.current = null;

    if (wasHoldBoost) return;

    if (drag && drag.axis !== 'pending') {
      if (drag.axis === 'horizontal') {
        try {
          playerRef.current?.seekTo(drag.targetSeekTime, true);
        } catch {
          // Ignore
        }
      }
      clearFeedbackLater(650);
      return;
    }

    if (isLocked) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = rotateLandscape
      ? (e.clientY - rect.top) / Math.max(rect.height, 1)
      : (e.clientX - rect.left) / Math.max(rect.width, 1);
    const zone: 'left' | 'right' | 'center' =
      relX < 0.32 ? 'left' : relX > 0.68 ? 'right' : 'center';

    const now = Date.now();
    if (now - lastTapRef.current.time < 280 && lastTapRef.current.side === zone && zone !== 'center') {
      seekBy(zone === 'left' ? -10 : 10, zone);
      lastTapRef.current = { time: 0, side: 'center' };
    } else {
      lastTapRef.current = { time: now, side: zone };
      if (hudVisible && isPlaying) {
        setHudVisible(false);
        setOpenMenu(null);
      } else {
        revealHud();
      }
    }
  };

  const aspectClass =
    aspectMode === 'fill'
      ? 'scale-[1.28]'
      : aspectMode === 'stretch'
        ? 'scale-x-[1.22] scale-y-[1.08]'
        : 'scale-100';

  const activeColorCss = COLOR_PROFILES.find((c) => c.id === colorProfile)?.css ?? '';
  const videoFilterStyle = `brightness(${brightness / 100}) ${activeColorCss}`.trim();

  const brightnessPercent = Math.round(((brightness - 30) / 120) * 100);
  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const isLiveStream = Boolean(video.isLive || video.duration === 'LIVE');

  const viewportFrameClass = isFullscreen
    ? rotateLandscape
      ? 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rotate-90 w-[100dvh] h-[100dvw] z-[100] overflow-hidden select-none bg-transparent'
      : 'fixed inset-0 w-screen h-screen z-[100] overflow-hidden select-none bg-transparent'
    : 'relative -mx-3 sm:mx-0 w-[calc(100%+1.5rem)] sm:w-full aspect-video sm:rounded-3xl overflow-hidden select-none sm:border sm:border-white/65 shadow-[0_20px_48px_-16px_rgba(14,116,144,0.20)]';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Pure Transparent Android MX Player Column */}
        <div className="lg:col-span-8 space-y-3">
          {/* Pure See-Through Glass Viewport — Auto Horizontal Fullscreen on Mobile */}
          <div ref={containerRef} className={viewportFrameClass}>
            {/* Vertically overscanned YouTube iframe cleanly clips out YouTube's top title bar & bottom native controls */}
            <div
              className="relative w-full h-[calc(100%+144px)] -top-[72px] pointer-events-none transition-transform duration-200"
              style={{
                filter: videoFilterStyle,
                transform: mirrorVideo ? 'scaleX(-1)' : undefined,
              }}
            >
              <div className={`w-full h-full transition-transform duration-200 ${aspectClass}`}>
                <div ref={playerMountRef} className="w-full h-full" />
              </div>
            </div>

            {/* Full-screen MX Touch & Mouse Gesture Layer */}
            <div
              onPointerDown={handleGesturePointerDown}
              onPointerMove={handleGesturePointerMove}
              onPointerUp={handleGesturePointerUp}
              onPointerCancel={() => {
                endHoldSpeedBoost();
                dragStateRef.current = null;
                clearFeedbackLater(300);
              }}
              className="absolute inset-0 z-10 touch-none cursor-pointer"
            />

            {/* Screen Locked Floating Bare Unlock Icon (Bottom-Left) */}
            {isLocked && (
              <div className="absolute bottom-3 left-3 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setIsLocked(false);
                    revealHud();
                  }}
                  className="p-2 text-white mx-icon-shadow hover:scale-110 transition-transform"
                  aria-label="Unlock screen"
                  title="Unlock screen"
                >
                  <Unlock className="w-5 h-5" />
                </button>
              </div>
            )}

            {/* PURE TRANSPARENT LEFT VERTICAL MX BRIGHTNESS BAR */}
            {activeGauge === 'brightness' && !isLocked && (
              <div className="absolute left-4 sm:left-7 top-1/2 -translate-y-1/2 z-20 pointer-events-none flex flex-col items-center gap-1.5 mx-icon-shadow">
                <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
                <div className="relative w-1.5 h-24 sm:h-36 rounded-full bg-white/30 overflow-hidden flex items-end">
                  <div
                    className="w-full rounded-full bg-amber-400 transition-all duration-75"
                    style={{ height: `${brightnessPercent}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono font-bold text-white tabular-nums">
                  {brightness}%
                </span>
              </div>
            )}

            {/* PURE TRANSPARENT RIGHT VERTICAL MX VOLUME BAR */}
            {activeGauge === 'volume' && !isLocked && (
              <div className="absolute right-4 sm:right-7 top-1/2 -translate-y-1/2 z-20 pointer-events-none flex flex-col items-center gap-1.5 mx-icon-shadow">
                {volume === 0 ? (
                  <VolumeX className="w-4 h-4 sm:w-5 sm:h-5 text-rose-300" />
                ) : (
                  <Volume2 className="w-4 h-4 sm:w-5 sm:h-5 text-sky-300" />
                )}
                <div className="relative w-1.5 h-24 sm:h-36 rounded-full bg-white/30 overflow-hidden flex items-end">
                  <div
                    className="w-full rounded-full bg-sky-400 transition-all duration-75"
                    style={{ height: `${volume}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono font-bold text-white tabular-nums">
                  {volume}%
                </span>
              </div>
            )}

            {/* HOLD 2X SPEED BOOST INDICATOR */}
            {holdBoost2x && !isLocked && (
              <div className="absolute inset-x-0 top-4 z-20 flex justify-center pointer-events-none mx-icon-shadow">
                <span className="text-xs sm:text-sm font-mono font-extrabold text-cyan-300 tracking-wider uppercase">
                  2x &gt;&gt;
                </span>
              </div>
            )}

            {/* FLOATING TRANSPARENT STATUS / RATIO / SPONSORBLOCK TOAST */}
            {floatingToast && !isLocked && !seekOverlay && !holdBoost2x && (
              <div className="absolute inset-x-0 top-1/4 z-20 flex justify-center pointer-events-none mx-icon-shadow px-4">
                <span className="text-xs sm:text-sm font-display font-extrabold tracking-wide text-white text-center">
                  {floatingToast}
                </span>
              </div>
            )}

            {/* PURE FLOATING MX HORIZONTAL SEEK / DOUBLE-TAP TIMECODE */}
            {seekOverlay && !isLocked && (
              <div
                className={`absolute inset-y-0 z-20 flex items-center pointer-events-none mx-icon-shadow ${
                  seekOverlay.side === 'left'
                    ? 'left-6 sm:left-12'
                    : seekOverlay.side === 'right'
                      ? 'right-6 sm:right-12'
                      : 'inset-x-0 justify-center'
                }`}
              >
                <div className="text-center">
                  <div className="text-lg sm:text-2xl font-mono font-extrabold text-white tabular-nums">
                    {seekOverlay.timeLabel}
                  </div>
                  <div className="text-xs font-mono font-bold text-cyan-300 tabular-nums">
                    {seekOverlay.deltaLabel}
                  </div>
                </div>
              </div>
            )}

            {/* COMPACT BOTTOM-PINNED HUD — SLIM NEON BAR + ONE SINGLE UNIFIED ROW IN BOTH PORTRAIT & LANDSCAPE */}
            {!isLocked && (
              <div
                className={`absolute inset-x-0 bottom-0 z-20 px-2 sm:px-4 pb-1.5 sm:pb-2.5 pt-1 flex flex-col justify-end gap-0.5 sm:gap-1 pointer-events-none transition-opacity duration-200 ${
                  hudVisible ? 'opacity-100' : 'opacity-0'
                }`}
              >
                {/* Clear See-Through Shisha Glass Popover for Quality / CC / Audio / Settings */}
                {openMenu && (
                  <div className="self-end mb-1 w-64 sm:w-72 max-h-[68%] overflow-y-auto crystal-hud rounded-2xl p-2.5 sm:p-3 text-[#0F172A] pointer-events-auto">
                    {openMenu === 'quality' && (
                      <div className="space-y-1">
                        <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-[#0F172A]/80">
                          Video Quality
                        </div>
                        {QUALITY_OPTIONS.map((q) => {
                          const active = selectedQuality === q.id;
                          return (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => applyQuality(q.id)}
                              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors ${
                                active ? 'bg-white/55 text-amber-900' : 'hover:bg-white/25 text-[#0F172A]'
                              }`}
                            >
                              <span>
                                {q.label}{' '}
                                <span className="font-normal text-slate-700">· {q.detail}</span>
                              </span>
                              {active && <Check className="w-3.5 h-3.5 text-amber-700" />}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {openMenu === 'cc' && (
                      <div className="space-y-1">
                        <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-[#0F172A]/80">
                          Subtitles / CC
                        </div>
                        <button
                          type="button"
                          onClick={() => applyCaptionTrack('')}
                          className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-between ${
                            !captionsEnabled
                              ? 'bg-white/55 text-amber-900'
                              : 'hover:bg-white/25 text-[#0F172A]'
                          }`}
                        >
                          <span>Off</span>
                          {!captionsEnabled && <Check className="w-3.5 h-3.5 text-amber-700" />}
                        </button>

                        {(captionTracks.length > 0
                          ? captionTracks
                          : [
                              { languageCode: 'en', displayName: 'English (Auto / CC)' },
                              { languageCode: 'hi', displayName: 'Hindi (Auto / CC)' },
                            ]
                        ).map((track) => {
                          const active = captionsEnabled && activeCaptionLang === track.languageCode;
                          return (
                            <button
                              key={track.languageCode}
                              type="button"
                              onClick={() => applyCaptionTrack(track.languageCode)}
                              className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-between ${
                                active
                                  ? 'bg-white/55 text-amber-900'
                                  : 'hover:bg-white/25 text-[#0F172A]'
                              }`}
                            >
                              <span className="truncate">
                                {track.displayName || track.languageName || track.name || track.languageCode}
                              </span>
                              {active && <Check className="w-3.5 h-3.5 text-amber-700 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {openMenu === 'audio' && (
                      <div className="space-y-2">
                        <div className="px-2 text-[11px] font-bold uppercase tracking-wide text-[#0F172A]/80">
                          Audio Channel &amp; Sound Profile
                        </div>
                        <div className="space-y-1">
                          {AUDIO_PROFILES.map((ap) => {
                            const active = audioProfile === ap.id;
                            return (
                              <button
                                key={ap.id}
                                type="button"
                                onClick={() => {
                                  setAudioProfile(ap.id);
                                  setOpenMenu(null);
                                  showToast(`Audio · ${ap.label}`, 1000);
                                }}
                                className={`w-full px-2.5 py-1.5 rounded-xl text-left text-xs flex items-center justify-between ${
                                  active
                                    ? 'bg-white/55 text-amber-900 font-semibold'
                                    : 'hover:bg-white/25 text-[#0F172A]'
                                }`}
                              >
                                <div>
                                  <div>{ap.label}</div>
                                  <div className="text-[10px] text-slate-700">{ap.detail}</div>
                                </div>
                                {active && <Check className="w-3.5 h-3.5 text-amber-700" />}
                              </button>
                            );
                          })}
                        </div>
                        <div className="px-2 pt-2 border-t border-white/40 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onChangeVolume(volume === 0 ? 85 : 0)}
                            className="text-[#0F172A]"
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
                            className="flex-1 h-1 accent-cyan-400 cursor-pointer"
                            aria-label="Audio volume"
                          />
                          <span className="text-[11px] font-mono tabular-nums w-8 text-right">
                            {volume}%
                          </span>
                        </div>
                      </div>
                    )}

                    {openMenu === 'settings' && (
                      <div className="space-y-2.5 text-xs">
                        <div className="px-1 text-[11px] font-bold uppercase tracking-wide text-[#0F172A]/80">
                          Pro Player Engine
                        </div>

                        {/* Playback Speed */}
                        <div className="space-y-1">
                          <div className="px-1 text-[11px] font-semibold text-slate-800">
                            Speed ({playbackSpeed}x · Hold video for 2x)
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {SPEED_STEPS.map((sp) => (
                              <button
                                key={sp}
                                type="button"
                                onClick={() => onChangePlaybackSpeed(sp)}
                                className={`px-2 py-1 rounded-lg font-mono text-[11px] font-semibold ${
                                  playbackSpeed === sp
                                    ? 'bg-white/60 text-amber-900'
                                    : 'hover:bg-white/25 text-[#0F172A]'
                                }`}
                              >
                                {sp}x
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Cinema Picture Engine */}
                        <div className="space-y-1 pt-1.5 border-t border-white/40">
                          <div className="px-1 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                            <span>Picture Engine</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            {COLOR_PROFILES.map((cp) => (
                              <button
                                key={cp.id}
                                type="button"
                                onClick={() => {
                                  setColorProfile(cp.id);
                                  showToast(`Picture · ${cp.label}`, 900);
                                }}
                                className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                                  colorProfile === cp.id
                                    ? 'bg-white/60 text-amber-900'
                                    : 'hover:bg-white/25 text-[#0F172A]'
                                }`}
                              >
                                {cp.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Power Toggles: SponsorBlock, A-B Loop, Loop, Mirror, Sleep Timer, Miniplayer */}
                        <div className="pt-1.5 border-t border-white/40 space-y-1">
                          <button
                            type="button"
                            onClick={() => onChangeSponsorBlock(!sponsorBlockEnabled)}
                            className="w-full px-2 py-1.5 rounded-xl hover:bg-white/25 flex items-center justify-between font-medium"
                          >
                            <span className="inline-flex items-center gap-2">
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                              <span>SponsorBlock Skip</span>
                            </span>
                            <span className="font-mono text-[11px] font-bold text-amber-800">
                              {sponsorBlockEnabled ? 'ON' : 'OFF'}
                            </span>
                          </button>

                          {!isLiveStream && (
                            <button
                              type="button"
                              onClick={() => {
                                if (loopA === null) {
                                  setLoopA(currentTime);
                                  showToast(`A-B Loop · Point A set (${formatTimecode(currentTime)})`, 1000);
                                } else if (loopB === null && currentTime > loopA + 1) {
                                  setLoopB(currentTime);
                                  showToast(
                                    `A-B Loop Active (${formatTimecode(loopA)} - ${formatTimecode(currentTime)})`,
                                    1200
                                  );
                                } else {
                                  setLoopA(null);
                                  setLoopB(null);
                                  showToast('A-B Loop · Cleared', 900);
                                }
                              }}
                              className="w-full px-2 py-1.5 rounded-xl hover:bg-white/25 flex items-center justify-between font-medium"
                            >
                              <span className="inline-flex items-center gap-2">
                                <Repeat className="w-3.5 h-3.5" />
                                <span>A-B Section Loop</span>
                              </span>
                              <span className="font-mono text-[10px] font-bold text-amber-800">
                                {loopA === null
                                  ? 'SET A'
                                  : loopB === null
                                    ? `A:${formatTimecode(loopA)} · SET B`
                                    : `${formatTimecode(loopA)}-${formatTimecode(loopB)}`}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setLoopEnabled((v) => !v)}
                            className="w-full px-2 py-1.5 rounded-xl hover:bg-white/25 flex items-center justify-between font-medium"
                          >
                            <span className="inline-flex items-center gap-2">
                              <Repeat className="w-3.5 h-3.5" />
                              <span>Loop Full Video</span>
                            </span>
                            <span className="font-mono text-[11px] font-bold text-amber-800">
                              {loopEnabled ? 'ON' : 'OFF'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setMirrorVideo((v) => !v)}
                            className="w-full px-2 py-1.5 rounded-xl hover:bg-white/25 flex items-center justify-between font-medium"
                          >
                            <span className="inline-flex items-center gap-2">
                              <FlipHorizontal2 className="w-3.5 h-3.5" />
                              <span>Mirror Flip</span>
                            </span>
                            <span className="font-mono text-[11px] font-bold text-amber-800">
                              {mirrorVideo ? 'ON' : 'OFF'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const idx = SLEEP_STEPS.indexOf(sleepMinutes);
                              setSleepMinutes(SLEEP_STEPS[(idx + 1) % SLEEP_STEPS.length]);
                            }}
                            className="w-full px-2 py-1.5 rounded-xl hover:bg-white/25 flex items-center justify-between font-medium"
                          >
                            <span className="inline-flex items-center gap-2">
                              <Timer className="w-3.5 h-3.5" />
                              <span>Sleep Timer</span>
                            </span>
                            <span className="font-mono text-[11px] font-bold text-amber-800 tabular-nums">
                              {sleepSecondsLeft > 0 ? formatTimecode(sleepSecondsLeft) : 'OFF'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenu(null);
                              if (isFullscreen) {
                                setIsFullscreen(false);
                                setRotateLandscape(false);
                              }
                              onMinimize();
                            }}
                            className="w-full px-2 py-1.5 rounded-xl hover:bg-white/25 flex items-center justify-between font-medium"
                          >
                            <span className="inline-flex items-center gap-2">
                              <PictureInPicture2 className="w-3.5 h-3.5" />
                              <span>Floating Miniplayer</span>
                            </span>
                          </button>
                        </div>

                        {/* Video Chapters inside Settings if available */}
                        {chapters.length > 0 && (
                          <div className="pt-1.5 border-t border-white/40 space-y-1">
                            <div className="px-1 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1.5">
                              <ListVideo className="w-3.5 h-3.5 text-amber-700" />
                              <span>Chapters ({chapters.length})</span>
                            </div>
                            <div className="max-h-28 overflow-y-auto space-y-0.5">
                              {chapters.map((ch) => (
                                <button
                                  key={`${ch.startSec}-${ch.title}`}
                                  type="button"
                                  onClick={() => {
                                    handleScrub(ch.startSec);
                                    setOpenMenu(null);
                                    showToast(ch.title, 1000);
                                  }}
                                  className="w-full px-2 py-1 rounded-lg hover:bg-white/30 flex items-center justify-between gap-2 text-left text-[11px]"
                                >
                                  <span className="truncate font-medium">{ch.title}</span>
                                  <span className="font-mono text-[10px] text-amber-900 shrink-0">
                                    {ch.timeLabel}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* SLIM NEON LIGHT PROGRESS BAR — PINNED TIGHT AT BOTTOM, NEVER CLIMBS TO MIDDLE */}
                <div className="flex items-center gap-2 pointer-events-auto mx-icon-shadow">
                  <span className="text-[10px] sm:text-[11px] font-mono tabular-nums font-bold text-white min-w-[34px]">
                    {isLiveStream ? 'LIVE' : formatTimecode(currentTime)}
                  </span>

                  <div className="relative flex-1 flex items-center h-4 sm:h-5">
                    <div className="w-full h-[3px] sm:h-1 rounded-full bg-white/30 relative">
                      {/* SponsorBlock Segment Highlights */}
                      {duration > 0 &&
                        sponsorBlockEnabled &&
                        sponsorSegments.map((seg) => (
                          <span
                            key={`${seg.start}-${seg.end}`}
                            className="absolute top-0 h-full rounded-full bg-emerald-400/90 pointer-events-none"
                            style={{
                              left: `${Math.min(100, (seg.start / duration) * 100)}%`,
                              width: `${Math.max(1, ((seg.end - seg.start) / duration) * 100)}%`,
                            }}
                          />
                        ))}

                      {/* A-B Loop Highlight */}
                      {duration > 0 && loopA !== null && loopB !== null && (
                        <span
                          className="absolute top-0 h-full rounded-full bg-amber-300/95 pointer-events-none"
                          style={{
                            left: `${Math.min(100, (loopA / duration) * 100)}%`,
                            width: `${Math.max(1, ((loopB - loopA) / duration) * 100)}%`,
                          }}
                        />
                      )}

                      <div
                        className="h-full rounded-full neon-progress-fill transition-[width] duration-100"
                        style={{ width: isLiveStream ? '100%' : `${progressPercent}%` }}
                      />
                      <span
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full neon-progress-thumb pointer-events-none"
                        style={{ left: isLiveStream ? '100%' : `${progressPercent}%` }}
                        aria-hidden="true"
                      />
                    </div>
                    {!isLiveStream && (
                      <input
                        type="range"
                        min={0}
                        max={duration || 100}
                        step={1}
                        value={Math.min(currentTime, duration || 100)}
                        onChange={(e) => handleScrub(Number(e.target.value))}
                        aria-label="Seek timeline"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    )}
                  </div>

                  {isLiveStream ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono font-extrabold text-rose-400 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                      <span>LIVE</span>
                    </span>
                  ) : (
                    <span className="text-[10px] sm:text-[11px] font-mono tabular-nums font-semibold text-white/95 min-w-[34px] text-right">
                      {duration > 0 ? formatTimecode(duration) : video.duration}
                    </span>
                  )}
                </div>

                {/* ONE SINGLE UNIFIED ROW IN BOTH PORTRAIT & LANDSCAPE: Back·Lock | -10s·Play/Pause·+10s | 4K·CC·Audio·Settings·Ratio·Fullscreen */}
                <div className="flex items-center justify-between gap-1 sm:gap-3 pointer-events-auto text-white mx-icon-shadow min-h-[28px] sm:min-h-[34px]">
                  {/* Left: Back · Lock */}
                  <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (isFullscreen) {
                          toggleFullscreen();
                        } else {
                          onBack();
                        }
                      }}
                      className="p-1 hover:scale-110 active:scale-95 transition-transform"
                      aria-label={isFullscreen ? 'Exit fullscreen' : 'Back'}
                      title={isFullscreen ? 'Exit Fullscreen' : 'Back'}
                    >
                      <ArrowLeft className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        setIsLocked(true);
                      }}
                      className="p-1 hover:scale-110 active:scale-95 transition-transform"
                      aria-label="Lock screen"
                      title="Lock screen"
                    >
                      <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>
                  </div>

                  {/* Center: Backward (-10s) · Play/Pause · Forward (+10s) */}
                  <div className="flex items-center gap-2 sm:gap-5 shrink-0">
                    <button
                      type="button"
                      onClick={() => seekBy(-10, 'left')}
                      className="p-1 hover:scale-110 active:scale-95 transition-transform"
                      aria-label="Backward 10 seconds"
                      title="-10s"
                    >
                      <Rewind className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={togglePlayPause}
                      className="p-1 hover:scale-115 active:scale-95 transition-transform"
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? (
                        <Pause className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
                      ) : (
                        <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => seekBy(10, 'right')}
                      className="p-1 hover:scale-110 active:scale-95 transition-transform"
                      aria-label="Forward 10 seconds"
                      title="+10s"
                    >
                      <FastForward className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  </div>

                  {/* Right: 4K/1080p · CC · Audio · Settings · Ratio · Fullscreen — ALL ON THE SAME SINGLE ROW! */}
                  <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleMenu('quality')}
                      className={`px-0.5 py-1 text-[10px] sm:text-[11px] font-mono font-extrabold tracking-tight hover:scale-110 transition-transform ${
                        openMenu === 'quality' ? 'text-cyan-300' : 'text-white'
                      }`}
                      aria-label="Video quality"
                      title="Quality (4K / 1080p / 720p)"
                    >
                      {humanQualityLabel(selectedQuality)}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleMenu('cc')}
                      className={`p-1 hover:scale-110 transition-transform ${
                        captionsEnabled || openMenu === 'cc' ? 'text-cyan-300' : 'text-white'
                      }`}
                      aria-label="Subtitles and CC"
                      title="Subtitles / CC"
                    >
                      <Captions className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleMenu('audio')}
                      className={`p-1 hover:scale-110 transition-transform ${
                        openMenu === 'audio' ? 'text-cyan-300' : 'text-white'
                      }`}
                      aria-label="Audio channel and track"
                      title="Audio Track & Sound Profile"
                    >
                      <Headphones className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleMenu('settings')}
                      className={`p-1 hover:scale-110 transition-transform ${
                        openMenu === 'settings' ? 'text-cyan-300' : 'text-white'
                      }`}
                      aria-label="Player settings"
                      title="Settings (Speed, Picture Engine, SponsorBlock, Chapters, A-B Loop)"
                    >
                      <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={cycleAspect}
                      className="p-1 hover:scale-110 transition-transform inline-flex items-center gap-1 text-[11px] font-semibold"
                      aria-label="Change video ratio"
                      title={`Ratio: ${ASPECT_LABELS[aspectMode]}`}
                    >
                      <Scaling className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      <span className="hidden md:inline">{ASPECT_LABELS[aspectMode]}</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      className="p-1 hover:scale-110 transition-transform"
                      aria-label="Toggle horizontal fullscreen"
                      title="Auto Horizontal Fullscreen"
                    >
                      {isFullscreen ? (
                        <Minimize className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                      ) : (
                        <Maximize className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Concise Frameless Title + Player-Style Channel Logo + Quick Audio/Queue Actions */}
          <div className="crystal-sheer rounded-2xl px-3.5 py-3 flex items-center gap-3">
            <ChannelPlayerLogo
              channel={video.channel}
              avatarUrl={video.channelAvatar}
              accent={video.channelAccent}
              isLive={isLiveStream}
            />
            <div className="min-w-0 flex-1">
              <h1 className="text-[15px] sm:text-base font-bold text-[#0F172A] leading-snug line-clamp-2">
                {video.title}
              </h1>
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700 mt-0.5">
                <span className="truncate">{video.channel}</span>
                {isLiveStream && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 font-bold text-[10px] shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-pulse" />
                    LIVE · AD-FREE
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onListenAudio && (
                <button
                  type="button"
                  onClick={() => onListenAudio(video)}
                  className="w-9 h-9 rounded-full crystal-orb text-[#0F172A] hover:text-amber-800 flex items-center justify-center active:scale-95 transition-all"
                  title="Listen as Background Audio (YT Music)"
                  aria-label="Listen as Background Audio"
                >
                  <Headphones className="w-4 h-4" />
                </button>
              )}
              {onToggleQueue && (
                <button
                  type="button"
                  onClick={() => onToggleQueue(video)}
                  className={`w-9 h-9 rounded-full flex items-center justify-center active:scale-95 transition-all ${
                    inQueue
                      ? 'crystal-orb-active text-amber-800'
                      : 'crystal-orb text-[#0F172A]'
                  }`}
                  title={inQueue ? 'Saved in Queue' : 'Save to Queue'}
                  aria-label={inQueue ? 'Saved in Queue' : 'Save to Queue'}
                >
                  {inQueue ? <Check className="w-4 h-4" /> : <ListPlus className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>

          {/* Optional Compact Horizontal Chapters Strip if this YouTube Video has Real Chapters */}
          {chapters.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {chapters.map((ch) => {
                const isActive =
                  currentTime >= ch.startSec &&
                  chapters.every(
                    (other) => other.startSec <= ch.startSec || currentTime < other.startSec
                  );
                return (
                  <button
                    key={`${ch.startSec}-${ch.title}`}
                    type="button"
                    onClick={() => handleScrub(ch.startSec)}
                    className={`min-h-[34px] px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all ${
                      isActive ? 'crystal-orb-active text-amber-800' : 'crystal-sheer text-[#0F172A]'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-amber-800">{ch.timeLabel}</span>
                    <span className="max-w-[160px] truncate">{ch.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Up Next Thumbnails Queue (Side Column on Tablet Landscape & Desktop) */}
        <aside className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold text-[#0F172A]">Up Next</h2>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <span>Autoplay</span>
              <input
                type="checkbox"
                checked={autoplayNext}
                onChange={(e) => onChangeAutoplayNext(e.target.checked)}
                className="w-4 h-4 accent-amber-500 cursor-pointer"
              />
            </label>
          </div>

          <div className="space-y-2.5">
            {relatedVideos.map((item) => (
              <VideoCard
                key={item.id}
                video={item}
                onSelect={onSelectVideo}
                onListenAudio={onListenAudio}
                onToggleQueue={onToggleQueue}
                onNotInterested={onNotInterested}
                onBlockChannel={onBlockChannel}
                compact
              />
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
