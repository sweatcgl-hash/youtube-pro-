export interface YTCaptionTrack {
  languageCode: string;
  languageName?: string;
  displayName?: string;
  name?: string;
}

export const YOUTUBE_NOCOOKIE_HOST = 'https://www.youtube-nocookie.com';

export interface YTLoadVideoOptions {
  videoId: string;
  startSeconds?: number;
  endSeconds?: number;
  suggestedQuality?: string;
}

export interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  loadVideoById?: (
    videoIdOrOptions: string | YTLoadVideoOptions,
    startSeconds?: number
  ) => void;
  cueVideoById?: (
    videoIdOrOptions: string | YTLoadVideoOptions,
    startSeconds?: number
  ) => void;
  getVideoData?: () => { video_id?: string; title?: string; author?: string };
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getVolume: () => number;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setPlaybackRate: (rate: number) => void;
  getPlaybackRate: () => number;
  setPlaybackQuality?: (quality: string) => void;
  setPlaybackQualityRange?: (minQuality: string, maxQuality?: string) => void;
  getPlaybackQuality?: () => string;
  getAvailableQualityLevels?: () => string[];
  loadModule?: (moduleName: string) => void;
  unloadModule?: (moduleName: string) => void;
  getOptions?: (moduleName?: string) => string[];
  getOption?: (moduleName: string, option: string) => unknown;
  setOption?: (moduleName: string, option: string, value: unknown) => void;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          host?: string;
          videoId: string;
          width?: string | number;
          height?: string | number;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onError?: (event: { data: number; target: YTPlayerInstance }) => void;
          };
        }
      ) => YTPlayerInstance;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoader: Promise<void> | null = null;

export function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (apiLoader) return apiLoader;

  apiLoader = new Promise((resolve) => {
    const existing = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (existing) existing();
      resolve();
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return apiLoader;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function humanQualityLabel(raw?: string): string {
  switch (raw) {
    case 'highres':
    case 'hd2160':
      return '4K';
    case 'hd1440':
      return '2K';
    case 'hd1080':
      return '1080p';
    case 'hd720':
      return '720p';
    case 'large':
      return '480p';
    case 'medium':
      return '360p';
    default:
      return 'Auto';
  }
}
