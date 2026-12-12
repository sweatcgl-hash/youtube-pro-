import { useEffect, useRef, useState } from 'react';
import {
  Captions,
  Check,
  FastForward,
  FlipHorizontal2,
  Headphones,
  Link2,
  ListPlus,
  ListVideo,
  Loader2,
  Lock,
  Maximize,
  Maximize2,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  Rewind,
  Scaling,
  Settings,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Sun,
  Timer,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { SponsorSegment, VideoChapter, VideoItem } from '../data/videos';
import {
  setScreenWakeLock,
  syncOsMediaSession,
  syncOsMediaSessionPosition,
} from '../lib/mediaSession';
import {
  formatTimecode,
  humanQualityLabel,
  loadYouTubeIframeApi,
  YOUTUBE_NOCOOKIE_HOST,
  type YTCaptionTrack,
  type YTPlayerInstance,
} from '../lib/ytApi';
import { ChannelPlayerLogo } from './ChannelPlayerLogo';
import { VideoCard } from './VideoCard';

export type AspectMode = 'fit' | 'fill' | 'stretch';
export type ColorProfile = 'natural' | 'vivid' | 'cinema' | 'warm';
type BottomSheetMenu = 'quality' | 'speed' | 'cc' | 'audio' | 'settings' | null;

interface MxVideoPlayerProps {
  video: VideoItem;
  relatedVideos: VideoItem[];
  nextVideo?: VideoItem | null;
  prevVideo?: VideoItem | null;
  onPlayNext?: () => void;
  onPlayPrev?: () => void;
  minimized?: boolean;
  onExpand?: () => void;
  onClosePlayer?: () => void;
  resumeTimeSec?: number;
  sponsorBlockEnabled: boolean;
  onChangeSponsorBlock: (enabled: boolean) => void;
  onProgressSave?: (videoId: string, currentTime: number, duration: number) => void;
  onFullscreenChange?: (isFs: boolean) => void;
  onSelectVideo: (video: VideoItem) => void;
  onListenAudio?: (video: VideoItem, startSec?: number) => void;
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
  backgroundAudioEnabled?: boolean;
  onLoadMoreRelated?: () => void;
  loadingMoreRelated?: boolean;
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
  nextVideo = null,
  prevVideo = null,
  onPlayNext,
  onPlayPrev,
  minimized = false,
  onExpand,
  onClosePlayer,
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
  backgroundAudioEnabled = true,
  onLoadMoreRelated,
  loadingMoreRelated = false,
}: MxVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const relatedSentinelRef = useRef<HTMLDivElement | null>(null);
  const onLoadMoreRelatedRef = useRef(onLoadMoreRelated);
  onLoadMoreRelatedRef.current = onLoadMoreRelated;
  const playerMountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef(false);
  const hideHudTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const holdSpeedTimerRef = useRef<number | null>(null);
  const holdBoostActiveRef = useRef(false);
  const fallbackAttemptedRef = useRef(false);
  const fallbackIdRef = useRef<string | null>(null);
  const expectedVideoIdRef = useRef(video.id);
  const loadedVideoIdRef = useRef<string | null>(null);
  const pendingStartSecRef = useRef<number>(
    !video.isLive && video.duration !== 'LIVE' && resumeTimeSec > 8 ? Math.floor(resumeTimeSec) : 0
  );
  const lastValidTimeRef = useRef<number>(0);
  const adSkipCooldownRef = useRef<number>(0);
  const unstartedSinceRef = useRef<number | null>(Date.now());
  const autoplayNudgeStageRef = useRef<number>(0);
  const errorStreakRef = useRef<number>(0);
  const skippedSegmentsRef = useRef<Set<string>>(new Set());
  const bufferingSinceRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' | 'center' }>({
    time: 0,
    side: 'center',
  });

  // Smooth Draggable Floating PiP Mini-Player position offset
  const [pipOffset, setPipOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Automatic Infinite Scroll for Watch Mode "Up Next" Grid
  useEffect(() => {
    if (minimized || !onLoadMoreRelatedRef.current || loadingMoreRelated) return;
    const el = relatedSentinelRef.current;

    const triggerNearBottom = () => {
      if (!onLoadMoreRelatedRef.current) return;
      const scrollTop = Math.max(
        window.scrollY,
        document.documentElement.scrollTop,
        document.body.scrollTop
      );
      const docHeight = document.documentElement.scrollHeight;
      if (docHeight > 0 && docHeight - (window.innerHeight + scrollTop) < 1100) {
        onLoadMoreRelatedRef.current();
      }
    };

    const observer = el
      ? new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              onLoadMoreRelatedRef.current?.();
            }
          },
          { rootMargin: '950px' }
        )
      : null;

    if (el && observer) observer.observe(el);
    window.addEventListener('scroll', triggerNearBottom, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', triggerNearBottom);
    };
  }, [minimized, loadingMoreRelated, relatedVideos.length]);

  const pipDragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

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
  const [isBuffering, setIsBuffering] = useState(true);
  const [hasFrameRendered, setHasFrameRendered] = useState(false);
  const [needsUnmuteTap, setNeedsUnmuteTap] = useState(false);
  const [posterSrc, setPosterSrc] = useState(video.thumbnail);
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

  // Bottom-bar YouTube controls state (Quality, Speed, CC, Audio, Settings, Copy Link)
  const [openMenu, setOpenMenu] = useState<BottomSheetMenu>(null);
  const [selectedQuality, setSelectedQuality] = useState<string>(preferredQuality);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [captionTracks, setCaptionTracks] = useState<YTCaptionTrack[]>([]);
  const [activeCaptionLang, setActiveCaptionLang] = useState<string>('');
  const [audioProfile, setAudioProfile] = useState<string>('original');
  const [copiedLink, setCopiedLink] = useState(false);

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
  const nextVideoRef = useRef(nextVideo);
  const prevVideoRef = useRef(prevVideo);
  const speedRef = useRef(playbackSpeed);
  const volumeRef = useRef(volume);
  const qualityRef = useRef(selectedQuality);
  const openMenuRef = useRef(openMenu);
  const sponsorEnabledRef = useRef(sponsorBlockEnabled);
  const sponsorSegmentsRef = useRef(sponsorSegments);
  const onProgressSaveRef = useRef(onProgressSave);
  const onSelectVideoRef = useRef(onSelectVideo);
  const onPlayNextRef = useRef(onPlayNext);
  const onPlayPrevRef = useRef(onPlayPrev);
  const resumeTimeRef = useRef(resumeTimeSec);
  const isPlayingRef = useRef(isPlaying);
  const hasFrameRenderedRef = useRef(hasFrameRendered);
  const backgroundAudioRef = useRef(backgroundAudioEnabled);
  const videoTitleRef = useRef(video.title);
  const videoLiveRef = useRef(Boolean(video.isLive || video.duration === 'LIVE'));

  loopRef.current = loopEnabled;
  loopARef.current = loopA;
  loopBRef.current = loopB;
  autoplayRef.current = autoplayNext;
  relatedRef.current = relatedVideos;
  nextVideoRef.current = nextVideo;
  prevVideoRef.current = prevVideo;
  speedRef.current = playbackSpeed;
  volumeRef.current = volume;
  qualityRef.current = selectedQuality;
  openMenuRef.current = openMenu;
  sponsorEnabledRef.current = sponsorBlockEnabled;
  sponsorSegmentsRef.current = sponsorSegments;
  onProgressSaveRef.current = onProgressSave;
  onSelectVideoRef.current = onSelectVideo;
  onPlayNextRef.current = onPlayNext;
  onPlayPrevRef.current = onPlayPrev;
  resumeTimeRef.current = resumeTimeSec;
  isPlayingRef.current = isPlaying;
  hasFrameRenderedRef.current = hasFrameRendered;
  backgroundAudioRef.current = backgroundAudioEnabled;
  videoTitleRef.current = video.title;
  videoLiveRef.current = Boolean(video.isLive || video.duration === 'LIVE');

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

  // Keep quality updated cleanly without remounting the player
  useEffect(() => {
    setSelectedQuality(preferredQuality);
    try {
      playerRef.current?.setPlaybackQuality?.(preferredQuality);
    } catch {
      // Ignore
    }
  }, [preferredQuality]);

  // Synchronous Gesture-Blessed Stream Loader (NEVER destroys iframe -> ZERO black screen & instant sound!)
  const instantLoadIntoPersistentPlayer = (target: VideoItem, startSec = 0) => {
    const p = playerRef.current;
    // Save outgoing video's progress cleanly
    if (p && expectedVideoIdRef.current && expectedVideoIdRef.current !== target.id) {
      try {
        const t = p.getCurrentTime();
        const d = p.getDuration();
        if (Number.isFinite(t) && Number.isFinite(d) && d > 0 && t > 2) {
          onProgressSaveRef.current?.(expectedVideoIdRef.current, t, d);
        }
      } catch {
        // Ignore
      }
    }

    expectedVideoIdRef.current = target.id;
    fallbackAttemptedRef.current = false;
    fallbackIdRef.current = null;
    lastValidTimeRef.current = startSec;
    unstartedSinceRef.current = Date.now();
    bufferingSinceRef.current = Date.now();
    autoplayNudgeStageRef.current = 0;
    skippedSegmentsRef.current.clear();

    setPosterSrc(target.thumbnail);
    setHasFrameRendered(false);
    setIsBuffering(true);
    setIsPlaying(true);
    setCurrentTime(startSec);
    setDuration(0);
    setOpenMenu(null);
    setLoopA(null);
    setLoopB(null);
    setCaptionTracks([]);
    setCaptionsEnabled(false);
    setActiveCaptionLang('');

    if (p && playerReadyRef.current && p.loadVideoById) {
      loadedVideoIdRef.current = target.id;
      try {
        p.loadVideoById({
          videoId: target.id,
          startSeconds: startSec,
          suggestedQuality: qualityRef.current,
        });
        p.setPlaybackRate(speedRef.current);
        if (volumeRef.current === 0) {
          p.mute();
        } else {
          p.unMute();
          p.setVolume(volumeRef.current);
        }
        p.playVideo();
        setNeedsUnmuteTap(false);
      } catch {
        // Handled by watchdog
      }
    } else {
      pendingStartSecRef.current = startSec;
    }
  };

  const handleInstantSelectVideo = (target: VideoItem) => {
    errorStreakRef.current = 0;
    instantLoadIntoPersistentPlayer(target, 0);
    onSelectVideoRef.current(target);
  };

  const handleInstantNextVideo = (fromAutoError = false) => {
    const candidate = nextVideoRef.current || relatedRef.current[0] || null;
    if (!candidate) {
      showToast('Loading more related videos...', 1200);
      onPlayNextRef.current?.();
      return;
    }
    if (!fromAutoError) {
      errorStreakRef.current = 0;
    }
    instantLoadIntoPersistentPlayer(candidate, 0);
    if (onPlayNextRef.current) {
      onPlayNextRef.current();
    } else {
      onSelectVideoRef.current(candidate);
    }
    if (!fromAutoError) {
      showToast(`Next · ${candidate.title.slice(0, 36)}`, 1200);
    }
    revealHud();
  };

  const handleInstantPrevVideo = () => {
    const p = playerRef.current;
    const nowSec = (() => {
      try {
        return p?.getCurrentTime() || currentTime;
      } catch {
        return currentTime;
      }
    })();

    const candidate = prevVideoRef.current;
    if (!candidate || nowSec > 8) {
      try {
        p?.seekTo(0, true);
        p?.playVideo();
        setCurrentTime(0);
        setIsPlaying(true);
        showToast('Restarted · 0:00', 900);
      } catch {
        // Ignore
      }
      revealHud();
      return;
    }

    errorStreakRef.current = 0;
    instantLoadIntoPersistentPlayer(candidate, 0);
    if (onPlayPrevRef.current) {
      onPlayPrevRef.current();
    } else {
      onSelectVideoRef.current(candidate);
    }
    showToast(`Previous · ${candidate.title.slice(0, 34)}`, 1200);
    revealHud();
  };

  const handleInstantNextRef = useRef(handleInstantNextVideo);
  const handleInstantPrevRef = useRef(handleInstantPrevVideo);
  handleInstantNextRef.current = handleInstantNextVideo;
  handleInstantPrevRef.current = handleInstantPrevVideo;

  const recoverUnplayableStream = (reasonLabel: string) => {
    const failedId = expectedVideoIdRef.current;
    if (!fallbackAttemptedRef.current) {
      fallbackAttemptedRef.current = true;
      fetch(
        `/api/youtube/playable-fallback?title=${encodeURIComponent(videoTitleRef.current)}&excludeId=${encodeURIComponent(failedId)}`
      )
        .then((r) => r.json() as Promise<{ id?: string | null }>)
        .then((data) => {
          if (
            expectedVideoIdRef.current === failedId &&
            data.id &&
            playerRef.current?.loadVideoById
          ) {
            fallbackIdRef.current = data.id;
            unstartedSinceRef.current = Date.now();
            bufferingSinceRef.current = Date.now();
            autoplayNudgeStageRef.current = 0;
            playerRef.current.loadVideoById({
              videoId: data.id,
              startSeconds: 0,
              suggestedQuality: qualityRef.current,
            });
            playerRef.current.playVideo();
            return;
          }
          if (expectedVideoIdRef.current === failedId && errorStreakRef.current < 3) {
            errorStreakRef.current += 1;
            showToast(`${reasonLabel} · Playing next`, 1300);
            handleInstantNextRef.current(true);
          }
        })
        .catch(() => {
          if (expectedVideoIdRef.current === failedId && errorStreakRef.current < 3) {
            errorStreakRef.current += 1;
            showToast(`${reasonLabel} · Playing next`, 1300);
            handleInstantNextRef.current(true);
          }
        });
      return;
    }

    if (errorStreakRef.current < 3) {
      errorStreakRef.current += 1;
      showToast(`${reasonLabel} · Playing next`, 1300);
      handleInstantNextRef.current(true);
    }
  };

  const recoverStreamRef = useRef(recoverUnplayableStream);
  recoverStreamRef.current = recoverUnplayableStream;

  // PERSISTENT SINGLE-IFRAME ZERO-AD NOCOOKIE ENGINE — Mounts ONCE per watch session (NEVER destroyed on Next/Select!)
  useEffect(() => {
    let mounted = true;
    playerReadyRef.current = false;
    loadedVideoIdRef.current = null;
    bufferingSinceRef.current = Date.now();
    unstartedSinceRef.current = Date.now();

    const initialId = expectedVideoIdRef.current;

    loadYouTubeIframeApi().then(() => {
      if (!mounted || !playerMountRef.current || !window.YT?.Player) return;

      const targetEl = document.createElement('div');
      targetEl.className = 'w-full h-full';
      playerMountRef.current.innerHTML = '';
      playerMountRef.current.appendChild(targetEl);

      loadedVideoIdRef.current = initialId;
      playerRef.current = new window.YT.Player(targetEl, {
        host: YOUTUBE_NOCOOKIE_HOST,
        videoId: initialId,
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
          enablejsapi: 1,
          origin: window.location.origin,
          widget_referrer: window.location.origin,
          vq: qualityRef.current,
        },
        events: {
          onReady: (evt) => {
            if (!mounted) return;
            const p = evt.target;
            playerReadyRef.current = true;
            try {
              p.setPlaybackQuality?.(qualityRef.current);
              p.setPlaybackQualityRange?.(qualityRef.current, qualityRef.current);
              p.setPlaybackRate(speedRef.current);
              if (volumeRef.current === 0) {
                p.mute();
              } else {
                p.unMute();
                p.setVolume(volumeRef.current);
              }

              // If user already tapped Next/another video while iframe was bootstrapping, load it immediately!
              if (
                expectedVideoIdRef.current &&
                loadedVideoIdRef.current !== expectedVideoIdRef.current &&
                p.loadVideoById
              ) {
                loadedVideoIdRef.current = expectedVideoIdRef.current;
                p.loadVideoById({
                  videoId: expectedVideoIdRef.current,
                  startSeconds: pendingStartSecRef.current,
                  suggestedQuality: qualityRef.current,
                });
              } else if (pendingStartSecRef.current > 8) {
                const d = p.getDuration() || 0;
                if (d === 0 || pendingStartSecRef.current < d - 10) {
                  p.seekTo(pendingStartSecRef.current, true);
                  setCurrentTime(pendingStartSecRef.current);
                  showToast(`Resumed at ${formatTimecode(pendingStartSecRef.current)}`, 1300);
                }
              }

              p.playVideo();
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
              // ACTIVE AD-SHIELD: verify playing video ID matches expected video (kill any injected pre-roll/mid-roll ad!)
              try {
                const activeId = p.getVideoData?.()?.video_id;
                if (
                  activeId &&
                  expectedVideoIdRef.current &&
                  activeId !== expectedVideoIdRef.current &&
                  activeId !== fallbackIdRef.current
                ) {
                  const nowTs = Date.now();
                  if (nowTs - adSkipCooldownRef.current > 900) {
                    adSkipCooldownRef.current = nowTs;
                    p.mute();
                    p.loadVideoById?.({
                      videoId: fallbackIdRef.current || expectedVideoIdRef.current,
                      startSeconds: Math.floor(lastValidTimeRef.current),
                      suggestedQuality: qualityRef.current,
                    });
                    p.playVideo();
                  }
                  return;
                }
              } catch {
                // Ignore
              }

              setHasFrameRendered(true);
              setIsPlaying(true);
              setIsBuffering(false);
              bufferingSinceRef.current = null;
              unstartedSinceRef.current = null;
              autoplayNudgeStageRef.current = 0;
              errorStreakRef.current = 0;

              try {
                if (volumeRef.current > 0 && p.isMuted?.()) {
                  setNeedsUnmuteTap(true);
                } else {
                  setNeedsUnmuteTap(false);
                }
                if (qualityRef.current !== 'default') {
                  p.setPlaybackQuality?.(qualityRef.current);
                }
                const dur = p.getDuration() || 0;
                if (dur > 0) setDuration(dur);
                refreshCaptionTracks(p);
              } catch {
                // Ignore
              }
              scheduleHideHud();
            } else if (evt.data === 3) {
              setIsBuffering(true);
              if (!bufferingSinceRef.current) bufferingSinceRef.current = Date.now();
            } else if (evt.data === 2) {
              setIsPlaying(false);
              setIsBuffering(false);
              bufferingSinceRef.current = null;
              setHudVisible(true);
              if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
            } else if (evt.data === 5 || evt.data === -1) {
              if (!unstartedSinceRef.current) unstartedSinceRef.current = Date.now();
              if (isPlayingRef.current) {
                try {
                  p.playVideo();
                } catch {
                  // Ignore
                }
              }
            } else if (evt.data === 0) {
              setIsBuffering(false);
              bufferingSinceRef.current = null;
              if (loopRef.current) {
                p.seekTo(0, true);
                p.playVideo();
              } else if (autoplayRef.current) {
                handleInstantNextRef.current(false);
              } else {
                setIsPlaying(false);
                setHudVisible(true);
              }
            }
          },
          onError: (evt) => {
            if (!mounted) return;
            if ([2, 5, 100, 101, 150].includes(evt.data)) {
              recoverStreamRef.current('Stream restricted');
            }
          },
        },
      });
    });

    let saveTick = 0;
    const pollId = window.setInterval(() => {
      const p = playerRef.current;
      if (!p || !playerReadyRef.current || dragStateRef.current?.axis === 'horizontal') return;
      try {
        const state = p.getPlayerState?.() ?? -1;
        const t = p.getCurrentTime();
        const d = p.getDuration();

        // 1. ACTIVE 250ms AD-SHIELD: Mute & instantly skip any YouTube pre-roll/mid-roll ad
        const activeId = p.getVideoData?.()?.video_id;
        if (
          activeId &&
          expectedVideoIdRef.current &&
          activeId !== expectedVideoIdRef.current &&
          activeId !== fallbackIdRef.current
        ) {
          const nowTs = Date.now();
          if (nowTs - adSkipCooldownRef.current > 900) {
            adSkipCooldownRef.current = nowTs;
            p.mute();
            p.loadVideoById?.({
              videoId: fallbackIdRef.current || expectedVideoIdRef.current,
              startSeconds: Math.floor(lastValidTimeRef.current),
              suggestedQuality: qualityRef.current,
            });
            p.playVideo();
          }
          return;
        }

        // 2. ZERO BLACK-SCREEN AUTOPLAY & STALL WATCHDOG
        if (isPlayingRef.current && !hasFrameRenderedRef.current) {
          const waited = unstartedSinceRef.current ? Date.now() - unstartedSinceRef.current : 0;
          if (waited > 1100 && autoplayNudgeStageRef.current === 0) {
            autoplayNudgeStageRef.current = 1;
            p.playVideo();
          } else if (waited > 2100 && autoplayNudgeStageRef.current === 1 && (state === -1 || state === 5)) {
            // Browser blocked unmuted autoplay -> start muted instantly so video plays with ZERO black screen!
            autoplayNudgeStageRef.current = 2;
            p.mute();
            p.playVideo();
            if (volumeRef.current > 0) setNeedsUnmuteTap(true);
          } else if (waited > 5400 && autoplayNudgeStageRef.current < 3 && state !== 1) {
            autoplayNudgeStageRef.current = 3;
            recoverStreamRef.current('Auto-recovering');
          }
        } else if (
          bufferingSinceRef.current &&
          isPlayingRef.current &&
          Date.now() - bufferingSinceRef.current > 5000
        ) {
          bufferingSinceRef.current = Date.now();
          if (Number.isFinite(t) && t > 0) {
            p.seekTo(t, true);
          }
          p.playVideo();
        }

        if (Number.isFinite(t)) {
          setCurrentTime(t);
          if (state === 1 && t > 0.2) {
            lastValidTimeRef.current = t;
            if (!hasFrameRenderedRef.current) {
              setHasFrameRendered(true);
              setIsBuffering(false);
            }
          }

          // A-B Loop enforcement
          if (loopARef.current !== null && loopBRef.current !== null && t >= loopBRef.current) {
            p.seekTo(loopARef.current, true);
            setCurrentTime(loopARef.current);
            return;
          }

          // Real SponsorBlock Auto-Skip (250ms precision — skips sponsors, promos, intros, outros, interactions)
          if (sponsorEnabledRef.current && sponsorSegmentsRef.current.length > 0) {
            for (const seg of sponsorSegmentsRef.current) {
              const key = `${seg.start}-${seg.end}`;
              if (
                !skippedSegmentsRef.current.has(key) &&
                t >= seg.start &&
                t < seg.end - 0.4
              ) {
                skippedSegmentsRef.current.add(key);
                p.seekTo(seg.end, true);
                setCurrentTime(seg.end);
                const skippedSec = Math.round(seg.end - seg.start);
                const label = seg.category.charAt(0).toUpperCase() + seg.category.slice(1);
                showToast(`Ad/Sponsor Skipped · ${label} (+${skippedSec}s)`, 1500);
                break;
              }
            }
          }
        }
        if (Number.isFinite(d) && d > 0) {
          setDuration(d);
          syncOsMediaSessionPosition(t, d, speedRef.current);
          saveTick += 1;
          if (saveTick % 12 === 0 && Number.isFinite(t) && t > 2 && expectedVideoIdRef.current) {
            onProgressSaveRef.current?.(expectedVideoIdRef.current, t, d);
          }
        }
      } catch {
        // Ignore
      }
    }, 250);

    return () => {
      mounted = false;
      playerReadyRef.current = false;
      window.clearInterval(pollId);
      if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      if (holdSpeedTimerRef.current) window.clearTimeout(holdSpeedTimerRef.current);
      if (playerRef.current) {
        try {
          const t = playerRef.current.getCurrentTime();
          const d = playerRef.current.getDuration();
          if (Number.isFinite(t) && Number.isFinite(d) && d > 0 && t > 2 && expectedVideoIdRef.current) {
            onProgressSaveRef.current?.(expectedVideoIdRef.current, t, d);
          }
          playerRef.current.destroy();
        } catch {
          // Ignore
        }
        playerRef.current = null;
      }
    };
  }, []);

  // Seamless External Video Switch Sync (e.g., tapping a video from Home/Search/History while player is already mounted!)
  useEffect(() => {
    setPosterSrc(video.thumbnail);
    const startAt =
      !videoLiveRef.current && resumeTimeRef.current > 8
        ? Math.floor(resumeTimeRef.current)
        : 0;

    if (loadedVideoIdRef.current === video.id && expectedVideoIdRef.current === video.id) {
      return;
    }

    instantLoadIntoPersistentPlayer(video, startAt);
  }, [video.id]);

  // OS Lock-Screen MediaSession + Screen Wake Lock + Screen-Lock Resume Resilience
  useEffect(() => {
    void setScreenWakeLock(isPlaying && !minimized);

    syncOsMediaSession(
      {
        title: video.title,
        artist: video.channel,
        artwork: video.thumbnail,
      },
      isPlaying,
      {
        onPlay: () => {
          try {
            playerRef.current?.playVideo();
            setIsPlaying(true);
          } catch {
            // Ignore
          }
        },
        onPause: () => {
          try {
            playerRef.current?.pauseVideo();
            setIsPlaying(false);
          } catch {
            // Ignore
          }
        },
        onNext: () => {
          handleInstantNextRef.current(false);
        },
        onPrev: () => {
          handleInstantPrevRef.current();
        },
        onSeekBackward: (offset) => {
          try {
            const now = playerRef.current?.getCurrentTime() || 0;
            playerRef.current?.seekTo(Math.max(0, now - offset), true);
          } catch {
            // Ignore
          }
        },
        onSeekForward: (offset) => {
          try {
            const now = playerRef.current?.getCurrentTime() || 0;
            playerRef.current?.seekTo(now + offset, true);
          } catch {
            // Ignore
          }
        },
        onSeekTo: (sec) => {
          try {
            playerRef.current?.seekTo(sec, true);
          } catch {
            // Ignore
          }
        },
      }
    );

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (backgroundAudioRef.current && isPlayingRef.current) {
          // Keep audio alive on screen lock / app switch
          window.setTimeout(() => {
            try {
              if (playerRef.current?.getPlayerState() === 2) {
                playerRef.current.playVideo();
              }
            } catch {
              // Ignore
            }
          }, 260);
        }
      } else if (document.visibilityState === 'visible') {
        void setScreenWakeLock(isPlayingRef.current && !minimized);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      void setScreenWakeLock(false);
    };
  }, [video.id, video.title, video.channel, video.thumbnail, isPlaying, minimized]);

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
      } else if (e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleInstantNextRef.current(false);
      } else if (e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handleInstantPrevRef.current();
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
      if (needsUnmuteTap && volumeRef.current > 0) {
        p.unMute();
        p.setVolume(volumeRef.current);
        setNeedsUnmuteTap(false);
      }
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

  const handleCopyVideoLink = async () => {
    const shareUrl = `https://youtu.be/${video.id}`;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = shareUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedLink(true);
      showToast('Video link copied · Ready to share', 1500);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } else {
      showToast(shareUrl, 2000);
    }
    revealHud();
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    const wasPlaying = isPlayingRef.current;

    if (!isFullscreen) {
      setOpenMenu(null);
      setIsFullscreen(true);
      let orientationLocked = false;

      if (el && el.requestFullscreen) {
        try {
          await el.requestFullscreen();
        } catch {
          // Seamless fixed full-viewport cinema fallback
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

      if (wasPlaying) {
        window.setTimeout(() => {
          try {
            playerRef.current?.playVideo();
          } catch {
            // Ignore
          }
        }, 120);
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
      if (wasPlaying) {
        window.setTimeout(() => {
          try {
            playerRef.current?.playVideo();
          } catch {
            // Ignore
          }
        }, 120);
      }
      revealHud();
    }
  };

  const handlePipPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!minimized) return;
    pipDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pipOffset.x,
      origY: pipOffset.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePipPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = pipDragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true;
    const maxLeft = -(window.innerWidth - 290);
    const maxUp = -(window.innerHeight - 250);
    const nx = Math.max(Math.min(maxLeft, 0), Math.min(12, drag.origX + dx));
    const ny = Math.max(Math.min(maxUp, 0), Math.min(72, drag.origY + dy));
    setPipOffset({ x: nx, y: ny });
  };

  const handlePipPointerUp = () => {
    const drag = pipDragRef.current;
    pipDragRef.current = null;
    if (drag && !drag.moved) {
      onExpand?.();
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

    if (needsUnmuteTap && playerRef.current && volumeRef.current > 0) {
      try {
        playerRef.current.unMute();
        playerRef.current.setVolume(volumeRef.current);
        setNeedsUnmuteTap(false);
      } catch {
        // Ignore
      }
    }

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

  const viewportFrameClass = minimized
    ? 'relative w-full aspect-video overflow-hidden select-none bg-slate-950/20'
    : isFullscreen
      ? rotateLandscape
        ? 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rotate-90 w-[100dvh] h-[100dvw] z-[100] overflow-hidden select-none bg-slate-950'
        : 'fixed inset-0 w-screen h-screen z-[100] overflow-hidden select-none bg-slate-950'
      : 'relative -mx-2.5 sm:mx-0 w-[calc(100%+1.25rem)] sm:w-full aspect-video max-h-[76dvh] sm:rounded-[1.75rem] overflow-hidden select-none vision-player-shell bg-slate-950';

  return (
    <div
      className={
        minimized
          ? 'fixed bottom-24 right-4 z-40 w-[268px] sm:w-[336px] crystal-glass-strong rounded-3xl overflow-hidden shadow-[0_22px_50px_-14px_rgba(15,23,42,0.38)]'
          : 'space-y-5'
      }
      style={
        minimized
          ? { transform: `translate3d(${pipOffset.x}px, ${pipOffset.y}px, 0)` }
          : undefined
      }
    >
      <div className={minimized ? '' : 'space-y-5'}>
        {/* Main Persistent Zero-Freeze MX Player Stage (Centered full cinema width on phone, tablet & desktop!) */}
        <div className={minimized ? '' : 'w-full max-w-5xl mx-auto space-y-3'}>
          {/* Pure Apple Vision Glass Cinema Stage — Ambient Glow + Smooth Morphing Watch / FS / PiP */}
          <div className="relative">
            {!minimized && !isFullscreen && (
              <div
                aria-hidden="true"
                className="hidden sm:block absolute -inset-3 -z-10 rounded-[2.4rem] opacity-40 blur-3xl saturate-150 pointer-events-none transition-opacity duration-500"
                style={{
                  backgroundImage: `url(${video.thumbnail})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
            )}
            <div ref={containerRef} className={viewportFrameClass}>
            {/* Tightly overscanned YouTube iframe completely masks YouTube's top title bar & bottom native controls */}
            <div
              className="relative w-full h-[calc(100%+180px)] -top-[90px] pointer-events-none transition-transform duration-200"
              style={{
                filter: videoFilterStyle,
                transform: mirrorVideo ? 'scaleX(-1)' : undefined,
              }}
            >
              <div className={`w-full h-full transition-transform duration-200 ${aspectClass}`}>
                <div ref={playerMountRef} className="w-full h-full" />
              </div>
            </div>

            {/* Crisp HD Poster Bridge — ZERO Black Screen while video switches or decodes its first real frame! */}
            <div
              className={`absolute inset-0 z-[9] pointer-events-none transition-opacity duration-200 ${
                hasFrameRendered ? 'opacity-0' : 'opacity-100'
              }`}
              aria-hidden="true"
            >
              <img
                src={posterSrc}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => {
                  if (posterSrc !== video.fallbackThumbnail) {
                    setPosterSrc(video.fallbackThumbnail);
                  }
                }}
                className="w-full h-full object-cover brightness-[0.82]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-950/15 to-slate-950/25" />
            </div>

            {/* Subtle Apple Vision Optical Inner Bezel Ring */}
            {!minimized && !isFullscreen && (
              <div className="absolute inset-0 sm:rounded-[1.85rem] ring-1 ring-inset ring-white/35 pointer-events-none z-[15]" />
            )}

            {/* Instant 1-Tap Unmute Round 3D Orb (only if browser policy forced muted start — ZERO capsule pill!) */}
            {!minimized && needsUnmuteTap && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[25] pointer-events-auto flex flex-col items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      playerRef.current?.unMute();
                      playerRef.current?.setVolume(volumeRef.current || 85);
                      setNeedsUnmuteTap(false);
                      showToast('Sound ON', 800);
                    } catch {
                      // Ignore
                    }
                  }}
                  className="w-11 h-11 rounded-full vision-3d-orb-active text-white flex items-center justify-center shadow-lg"
                  aria-label="Tap for Sound"
                  title="Tap for Sound"
                >
                  <Volume2 className="w-5 h-5 mx-icon-shadow" />
                </button>
                <span className="text-[10px] font-extrabold text-white drop-shadow">
                  Tap Sound
                </span>
              </div>
            )}

            {/* Clean Apple Vision Buffering Spinner (Masks native YouTube spinner!) */}
            {!minimized && isBuffering && (
              <div className="absolute inset-0 z-[16] pointer-events-none flex items-center justify-center">
                <div className="w-12 h-12 rounded-full vision-3d-orb flex items-center justify-center text-white">
                  <Loader2 className="w-5 h-5 animate-spin text-cyan-200" />
                </div>
              </div>
            )}

            {/* Subtle Bottom Cinema Scrim when Vision HUD is Visible */}
            {!minimized && !isLocked && (
              <div
                className={`absolute inset-x-0 bottom-0 h-32 pointer-events-none z-[12] transition-opacity duration-200 ${
                  hudVisible ? 'opacity-100' : 'opacity-0'
                }`}
                style={{
                  background:
                    'linear-gradient(180deg, transparent 0%, rgba(2,6,23,0.18) 45%, rgba(2,6,23,0.52) 100%)',
                }}
              />
            )}

            {/* Draggable PiP Touch Surface OR Full-Screen MX Gesture Layer */}
            {minimized ? (
              <div
                onPointerDown={handlePipPointerDown}
                onPointerMove={handlePipPointerMove}
                onPointerUp={handlePipPointerUp}
                onPointerCancel={() => {
                  pipDragRef.current = null;
                }}
                className="absolute inset-0 z-10 touch-none cursor-grab active:cursor-grabbing"
                title="Drag to move · Tap to expand"
              />
            ) : (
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
            )}

            {/* Screen Locked Floating Round 3D Unlock Orb (Bottom-Left Only — Top & Middle Stay 100% Plain!) */}
            {isLocked && (
              <div className="absolute bottom-3 left-3 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setIsLocked(false);
                    revealHud();
                  }}
                  className="w-10 h-10 vision-3d-orb-active text-white flex items-center justify-center"
                  aria-label="Unlock screen"
                  title="Unlock screen"
                >
                  <Unlock className="w-4 h-4 mx-icon-shadow" />
                </button>
              </div>
            )}

            {/* PURE TRANSPARENT 3D LEFT VERTICAL MX BRIGHTNESS BAR */}
            {!minimized && activeGauge === 'brightness' && !isLocked && (
              <div className="absolute left-4 sm:left-7 top-1/2 -translate-y-1/2 z-20 pointer-events-none flex flex-col items-center gap-2 crystal-hud px-2.5 py-3 rounded-full">
                <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300 mx-icon-shadow" />
                <div className="relative w-2 h-24 sm:h-36 rounded-full crystal-groove overflow-hidden flex items-end">
                  <div
                    className="w-full rounded-full bg-gradient-to-t from-amber-500 via-amber-300 to-white transition-all duration-75"
                    style={{ height: `${brightnessPercent}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono font-extrabold text-white tabular-nums mx-icon-shadow">
                  {brightness}%
                </span>
              </div>
            )}

            {/* PURE TRANSPARENT 3D RIGHT VERTICAL MX VOLUME BAR */}
            {!minimized && activeGauge === 'volume' && !isLocked && (
              <div className="absolute right-4 sm:right-7 top-1/2 -translate-y-1/2 z-20 pointer-events-none flex flex-col items-center gap-2 crystal-hud px-2.5 py-3 rounded-full">
                {volume === 0 ? (
                  <VolumeX className="w-4 h-4 sm:w-5 sm:h-5 text-rose-300 mx-icon-shadow" />
                ) : (
                  <Volume2 className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-300 mx-icon-shadow" />
                )}
                <div className="relative w-2 h-24 sm:h-36 rounded-full crystal-groove overflow-hidden flex items-end">
                  <div
                    className="w-full rounded-full neon-progress-fill transition-all duration-75"
                    style={{ height: `${volume}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono font-extrabold text-white tabular-nums mx-icon-shadow">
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

            {/* APPLE VISION FLOATING PRECISION GLASS HUD — ZERO TOP BAR · ONE UNIFIED FLOATING GLASS CAPSULE */}
            {!minimized && !isLocked && (
              <div
                className={`absolute inset-x-0 bottom-0 z-20 px-2 sm:px-3.5 pb-2 sm:pb-3 pt-1 flex flex-col justify-end gap-1.5 pointer-events-none transition-opacity duration-200 ${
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

                    {openMenu === 'speed' && (
                      <div className="space-y-1.5">
                        <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-[#0F172A]/80">
                          Playback Speed
                        </div>
                        <div className="grid grid-cols-4 gap-1.5 px-1">
                          {SPEED_STEPS.map((sp) => {
                            const active = playbackSpeed === sp;
                            return (
                              <button
                                key={sp}
                                type="button"
                                onClick={() => {
                                  onChangePlaybackSpeed(sp);
                                  setOpenMenu(null);
                                  showToast(`Speed · ${sp}x`, 900);
                                  revealHud();
                                }}
                                className={`w-10 h-10 mx-auto rounded-full font-mono text-[11px] font-extrabold flex items-center justify-center transition-all ${
                                  active
                                    ? 'crystal-orb-active text-amber-950'
                                    : 'crystal-orb text-[#0F172A]'
                                }`}
                              >
                                {sp}x
                              </button>
                            );
                          })}
                        </div>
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

                {/* DIRECT-FLOATING BLUR-FREE BOTTOM CONTROLS (ZERO blur box behind progress bar or buttons!) */}
                <div className="px-2 sm:px-3.5 pt-4 pb-1 sm:pb-1.5 rounded-b-2xl bg-gradient-to-t from-black/45 via-black/10 to-transparent flex flex-col gap-1 pointer-events-auto">
                  {/* SLIM NEON LIGHT PROGRESS BAR — DIRECT OVER VIDEO, ZERO BLUR BOX */}
                  <div className="flex items-center gap-2 pointer-events-auto mx-icon-shadow">
                    <span className="text-[10px] sm:text-[11px] font-mono tabular-nums font-bold text-white min-w-[32px]">
                      {isLiveStream ? 'LIVE' : formatTimecode(currentTime)}
                    </span>

                    <div className="relative flex-1 flex items-center h-4 sm:h-5">
                      <div className="w-full h-[3px] sm:h-1 rounded-full bg-white/35 relative">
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
                      <span className="text-[10px] sm:text-[11px] font-mono tabular-nums font-semibold text-white/95 min-w-[32px] text-right">
                        {duration > 0 ? formatTimecode(duration) : video.duration}
                      </span>
                    )}
                  </div>

                  {/* MOBILE PORTRAIT (<640px): ZERO-OVERLAP 2-ROW CRYSTAL CONTROL STAGE (PREV · -10s · PLAY/PAUSE · +10s · NEXT!) */}
                  <div className="sm:hidden flex flex-col gap-1.5 pointer-events-auto text-white pt-0.5">
                    {/* Mobile Row 1: Left (Lock) · DEAD-CENTER (Prev · -10s · Play/Pause · +10s · Next) · Right (Fullscreen) */}
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
                      <div className="flex items-center justify-start">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            setIsLocked(true);
                          }}
                          className="w-8 h-8 vision-3d-orb flex items-center justify-center text-white shrink-0"
                          aria-label="Lock screen"
                          title="Lock screen"
                        >
                          <Lock className="w-3.5 h-3.5 mx-icon-shadow" />
                        </button>
                      </div>

                      <div className="flex items-center justify-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleInstantPrevVideo}
                          className="w-8 h-8 vision-3d-orb flex items-center justify-center text-white"
                          aria-label="Previous video"
                          title="Previous Video"
                        >
                          <SkipBack className="w-3.5 h-3.5 fill-current mx-icon-shadow" />
                        </button>
                        <button
                          type="button"
                          onClick={() => seekBy(-10, 'left')}
                          className="w-8 h-8 vision-3d-orb flex items-center justify-center text-white"
                          aria-label="Backward 10 seconds"
                          title="-10s"
                        >
                          <Rewind className="w-3.5 h-3.5 mx-icon-shadow" />
                        </button>
                        <button
                          type="button"
                          onClick={togglePlayPause}
                          className="w-10 h-10 vision-3d-orb-active flex items-center justify-center text-white"
                          aria-label={isPlaying ? 'Pause' : 'Play'}
                        >
                          {isPlaying ? (
                            <Pause className="w-[18px] h-[18px] fill-current mx-icon-shadow" />
                          ) : (
                            <Play className="w-[18px] h-[18px] fill-current ml-0.5 mx-icon-shadow" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => seekBy(10, 'right')}
                          className="w-8 h-8 vision-3d-orb flex items-center justify-center text-white"
                          aria-label="Forward 10 seconds"
                          title="+10s"
                        >
                          <FastForward className="w-3.5 h-3.5 mx-icon-shadow" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInstantNextVideo(false)}
                          className="w-8 h-8 vision-3d-orb flex items-center justify-center text-white"
                          aria-label="Next video"
                          title="Next Video"
                        >
                          <SkipForward className="w-3.5 h-3.5 fill-current mx-icon-shadow" />
                        </button>
                      </div>

                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={toggleFullscreen}
                          className="w-8 h-8 vision-3d-orb flex items-center justify-center text-white shrink-0"
                          aria-label="Toggle horizontal fullscreen"
                          title="Auto Horizontal Fullscreen"
                        >
                          {isFullscreen ? (
                            <Minimize className="w-3.5 h-3.5 mx-icon-shadow" />
                          ) : (
                            <Maximize className="w-3.5 h-3.5 mx-icon-shadow" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Mobile Row 2: Clean Centered Utility Orbs (Speed · Copy Link · 4K · Audio · CC · PiP · Ratio · Settings — ZERO overlap!) */}
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleMenu('speed')}
                        className={`w-8 h-8 flex items-center justify-center text-[10px] font-mono font-extrabold tracking-tight shrink-0 ${
                          openMenu === 'speed' || playbackSpeed !== 1
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Playback speed"
                        title={`Speed (${playbackSpeed}x)`}
                      >
                        <span className="mx-icon-shadow">{playbackSpeed}x</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyVideoLink()}
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                          copiedLink ? 'vision-3d-orb-active text-white' : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Copy video link"
                        title="Copy Video Link"
                      >
                        {copiedLink ? (
                          <Check className="w-3.5 h-3.5 mx-icon-shadow" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5 mx-icon-shadow" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMenu('quality')}
                        className={`w-8 h-8 flex items-center justify-center text-[10px] font-mono font-extrabold tracking-tight shrink-0 ${
                          openMenu === 'quality'
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Video quality"
                        title="Quality (4K / 2K / 1080p / 720p)"
                      >
                        <span className="mx-icon-shadow">
                          {humanQualityLabel(selectedQuality).replace('p', '')}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMenu('audio')}
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                          openMenu === 'audio'
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Audio track"
                        title="Audio Track"
                      >
                        <Headphones className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMenu('cc')}
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                          captionsEnabled || openMenu === 'cc'
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Subtitles and CC"
                        title="Subtitles / CC"
                      >
                        <Captions className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          if (isFullscreen) {
                            setIsFullscreen(false);
                            setRotateLandscape(false);
                            if (document.fullscreenElement) {
                              void document.exitFullscreen().catch(() => undefined);
                            }
                          }
                          onMinimize();
                        }}
                        className="w-8 h-8 vision-3d-orb flex items-center justify-center text-white shrink-0"
                        aria-label="Floating mini-player (PiP)"
                        title="Floating PiP Mini-Player"
                      >
                        <PictureInPicture2 className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>
                      <button
                        type="button"
                        onClick={cycleAspect}
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                          aspectMode !== 'fit'
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Change video ratio"
                        title={`Ratio: ${ASPECT_LABELS[aspectMode]}`}
                      >
                        <Scaling className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMenu('settings')}
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                          openMenu === 'settings'
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Player settings"
                        title="Settings"
                      >
                        <Settings className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>
                    </div>
                  </div>

                  {/* LANDSCAPE / TABLET / DESKTOP (>=640px): SINGLE BALANCED 3-ZONE ROW (LEFT TOOLS · PREV/-10/PLAY/+10/NEXT · RIGHT TOOLS) */}
                  <div className="hidden sm:grid grid-cols-[1fr_auto_1fr] items-center gap-2 pointer-events-auto text-white py-0.5">
                    {/* LEFT WING ROUND 3D ORBS: Lock · Speed · Copy Link · Audio · CC */}
                    <div className="flex items-center justify-start gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          setIsLocked(true);
                        }}
                        className="w-8 h-8 vision-3d-orb flex items-center justify-center text-white shrink-0"
                        aria-label="Lock screen"
                        title="Lock screen"
                      >
                        <Lock className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleMenu('speed')}
                        className={`w-8 h-8 flex items-center justify-center text-[10.5px] font-mono font-extrabold tracking-tight shrink-0 ${
                          openMenu === 'speed' || playbackSpeed !== 1
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Playback speed"
                        title={`Speed (${playbackSpeed}x)`}
                      >
                        <span className="mx-icon-shadow">{playbackSpeed}x</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyVideoLink()}
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                          copiedLink
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Copy video link"
                        title="Copy Video Link to Share"
                      >
                        {copiedLink ? (
                          <Check className="w-3.5 h-3.5 mx-icon-shadow" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5 mx-icon-shadow" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleMenu('audio')}
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                          openMenu === 'audio'
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Audio channel and track"
                        title="Audio Track & Sound Profile"
                      >
                        <Headphones className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleMenu('cc')}
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                          captionsEnabled || openMenu === 'cc'
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Subtitles and CC"
                        title="Subtitles / CC"
                      >
                        <Captions className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>
                    </div>

                    {/* DEAD-CENTER MIDDLE TRANSPORT: Prev · -10s · Play/Pause · +10s · Next */}
                    <div className="flex items-center justify-center gap-1.5 md:gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleInstantPrevVideo}
                        className="w-8 h-8 md:w-9 md:h-9 vision-3d-orb flex items-center justify-center text-white"
                        aria-label="Previous video"
                        title="Previous Video (Shift+P)"
                      >
                        <SkipBack className="w-3.5 h-3.5 md:w-4 md:h-4 fill-current mx-icon-shadow" />
                      </button>

                      <button
                        type="button"
                        onClick={() => seekBy(-10, 'left')}
                        className="w-8 h-8 md:w-9 md:h-9 vision-3d-orb flex items-center justify-center text-white"
                        aria-label="Backward 10 seconds"
                        title="-10s"
                      >
                        <Rewind className="w-3.5 h-3.5 md:w-4 md:h-4 mx-icon-shadow" />
                      </button>

                      <button
                        type="button"
                        onClick={togglePlayPause}
                        className="w-10 h-10 vision-3d-orb-active flex items-center justify-center text-white"
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                      >
                        {isPlaying ? (
                          <Pause className="w-[19px] h-[19px] fill-current mx-icon-shadow" />
                        ) : (
                          <Play className="w-[19px] h-[19px] fill-current ml-0.5 mx-icon-shadow" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => seekBy(10, 'right')}
                        className="w-8 h-8 md:w-9 md:h-9 vision-3d-orb flex items-center justify-center text-white"
                        aria-label="Forward 10 seconds"
                        title="+10s"
                      >
                        <FastForward className="w-3.5 h-3.5 md:w-4 md:h-4 mx-icon-shadow" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleInstantNextVideo(false)}
                        className="w-8 h-8 md:w-9 md:h-9 vision-3d-orb flex items-center justify-center text-white"
                        aria-label="Next video"
                        title="Next Video (Shift+N)"
                      >
                        <SkipForward className="w-3.5 h-3.5 md:w-4 md:h-4 fill-current mx-icon-shadow" />
                      </button>
                    </div>

                    {/* RIGHT WING ROUND 3D ORBS: 4K Quality · Settings · PiP · Ratio · Fullscreen */}
                    <div className="flex items-center justify-end gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleMenu('quality')}
                        className={`w-8 h-8 flex items-center justify-center text-[10.5px] font-mono font-extrabold tracking-tight shrink-0 ${
                          openMenu === 'quality'
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Video quality"
                        title="Quality (4K / 2K / 1080p / 720p)"
                      >
                        <span className="mx-icon-shadow">
                          {humanQualityLabel(selectedQuality).replace('p', '')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleMenu('settings')}
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                          openMenu === 'settings'
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Player settings"
                        title="Settings (Picture Engine, SponsorBlock, Chapters, A-B Loop)"
                      >
                        <Settings className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          if (isFullscreen) {
                            setIsFullscreen(false);
                            setRotateLandscape(false);
                            if (document.fullscreenElement) {
                              void document.exitFullscreen().catch(() => undefined);
                            }
                          }
                          onMinimize();
                        }}
                        className="w-8 h-8 vision-3d-orb flex items-center justify-center text-white shrink-0"
                        aria-label="Floating mini-player (PiP)"
                        title="Floating PiP Mini-Player"
                      >
                        <PictureInPicture2 className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>

                      <button
                        type="button"
                        onClick={cycleAspect}
                        className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                          aspectMode !== 'fit'
                            ? 'vision-3d-orb-active text-white'
                            : 'vision-3d-orb text-white'
                        }`}
                        aria-label="Change video ratio"
                        title={`Ratio: ${ASPECT_LABELS[aspectMode]}`}
                      >
                        <Scaling className="w-3.5 h-3.5 mx-icon-shadow" />
                      </button>

                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        className="w-8 h-8 vision-3d-orb flex items-center justify-center text-white shrink-0"
                        aria-label="Toggle horizontal fullscreen"
                        title="Auto Horizontal Fullscreen"
                      >
                        {isFullscreen ? (
                          <Minimize className="w-3.5 h-3.5 mx-icon-shadow" />
                        ) : (
                          <Maximize className="w-3.5 h-3.5 mx-icon-shadow" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
            </div>
          </div>

          {/* Floating Draggable PiP Mini-Player Compact Footer Bar (ZERO stream reload!) */}
          {minimized && (
            <div className="px-3 py-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onExpand}
                className="min-w-0 flex-1 text-left"
                title="Expand video"
              >
                <div className="text-xs font-extrabold text-[#0F172A] truncate">{video.title}</div>
                <div className="text-[11px] text-slate-700 truncate">
                  {video.channel} · {isLiveStream ? 'LIVE' : formatTimecode(currentTime)}
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={togglePlayPause}
                  className="w-8 h-8 rounded-full crystal-orb-active text-amber-950 flex items-center justify-center"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>
                {onListenAudio && (
                  <button
                    type="button"
                    onClick={() => onListenAudio(video, currentTime)}
                    className="w-8 h-8 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center"
                    aria-label="Switch to background audio"
                    title="Background Audio"
                  >
                    <Headphones className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExpand}
                  className="w-8 h-8 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center"
                  aria-label="Expand video"
                  title="Expand"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onClosePlayer}
                  className="w-8 h-8 rounded-full crystal-orb text-rose-700 flex items-center justify-center"
                  aria-label="Close mini-player"
                  title="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 3D Floating Glass Watch Info Strip + Quick PiP / Background Audio / Queue Actions */}
          {!minimized && (
            <div className="card-3d-hd rounded-[1.5rem] px-4 py-3.5 flex items-center gap-3">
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
                    <span className="inline-flex items-center gap-1 text-rose-700 font-extrabold text-[10.5px] shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-pulse" />
                      LIVE · AD-FREE
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyVideoLink()}
                  className={`w-9 h-9 rounded-full flex items-center justify-center ${
                    copiedLink
                      ? 'crystal-orb-active text-amber-900'
                      : 'crystal-orb text-[#0F172A] hover:text-amber-800'
                  }`}
                  title="Copy Video Link to Share"
                  aria-label="Copy video link"
                >
                  {copiedLink ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={onMinimize}
                  className="w-9 h-9 rounded-full crystal-orb text-[#0F172A] hover:text-amber-800 flex items-center justify-center"
                  title="Floating Mini-Player (PiP)"
                  aria-label="Floating Mini-Player"
                >
                  <PictureInPicture2 className="w-4 h-4" />
                </button>
                {onListenAudio && (
                  <button
                    type="button"
                    onClick={() => onListenAudio(video, currentTime)}
                    className="w-9 h-9 rounded-full crystal-orb text-[#0F172A] hover:text-amber-800 flex items-center justify-center"
                    title="Continue in Background Audio (Exact Second)"
                    aria-label="Listen as Background Audio"
                  >
                    <Headphones className="w-4 h-4" />
                  </button>
                )}
                {onToggleQueue && (
                  <button
                    type="button"
                    onClick={() => onToggleQueue(video)}
                    className={`w-9 h-9 rounded-full flex items-center justify-center ${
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
          )}

          {/* Optional Compact Horizontal Chapters Strip — 100% ROUND Timestamp Orbs (ZERO capsule pills!) */}
          {!minimized && chapters.length > 0 && (
            <div className="flex items-start gap-3 overflow-x-auto no-scrollbar pb-0.5 px-1">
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
                    className="flex flex-col items-center gap-1 shrink-0 w-[70px]"
                    title={`${ch.timeLabel} · ${ch.title}`}
                  >
                    <span
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-mono text-[9.5px] font-extrabold ${
                        isActive ? 'crystal-orb-active text-amber-950' : 'crystal-orb text-[#0F172A]'
                      }`}
                    >
                      {ch.timeLabel}
                    </span>
                    <span className="text-[10px] font-bold text-slate-800 truncate w-full text-center">
                      {ch.title}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* MULTI-COLUMN 3D HD UP NEXT GRID — ALWAYS 2-UP IN PORTRAIT & 3-4-UP IN HORIZONTAL/TABLET + UNLIMITED INFINITE SCROLL! */}
        {!minimized && (
          <section className="w-full space-y-3 pt-1">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-extrabold text-[#0F172A] tracking-tight">Up Next</h2>
              <button
                type="button"
                onClick={() => onChangeAutoplayNext(!autoplayNext)}
                className="inline-flex items-center gap-2 text-xs font-extrabold text-[#0F172A]"
                aria-label={autoplayNext ? 'Disable Autoplay' : 'Enable Autoplay'}
              >
                <span>Autoplay</span>
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                    autoplayNext ? 'crystal-orb-active text-amber-950' : 'crystal-orb text-slate-600'
                  }`}
                >
                  {autoplayNext ? <Check className="w-4 h-4" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 landscape:grid-cols-4 lg:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3.5 landscape:gap-3.5 lg:gap-4">
              {relatedVideos.map((item) => (
                <VideoCard
                  key={item.id}
                  video={item}
                  onSelect={handleInstantSelectVideo}
                  onListenAudio={(v) => onListenAudio?.(v, 0)}
                  onToggleQueue={onToggleQueue}
                  onNotInterested={onNotInterested}
                  onBlockChannel={onBlockChannel}
                />
              ))}
            </div>

            {/* Automatic Infinite Scroll Sentinel for Up Next Videos */}
            {onLoadMoreRelated && (
              <div ref={relatedSentinelRef} className="pt-2 min-h-[24px]" aria-hidden="true">
                {loadingMoreRelated && (
                  <div className="grid grid-cols-2 md:grid-cols-3 landscape:grid-cols-4 lg:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3.5">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="rounded-[1.15rem] p-1.5 card-3d-hd animate-pulse"
                      >
                        <div className="aspect-video rounded-[0.85rem] bg-white/25" />
                        <div className="pt-2 space-y-1.5">
                          <div className="h-3 bg-white/30 rounded w-5/6" />
                          <div className="h-2.5 bg-white/20 rounded w-1/2" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
