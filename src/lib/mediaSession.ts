interface MediaSessionTrack {
  title: string;
  artist: string;
  artwork?: string;
}

interface MediaSessionHandlers {
  onPlay?: () => void;
  onPause?: () => void;
  onNext?: () => void;
  onPrev?: () => void;
}

export function syncOsMediaSession(
  track: MediaSessionTrack | null,
  isPlaying: boolean,
  handlers: MediaSessionHandlers
) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

  try {
    const ms = navigator.mediaSession;
    if (!track) {
      ms.metadata = null;
      ms.playbackState = 'none';
      return;
    }

    if (typeof MediaMetadata !== 'undefined') {
      ms.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: 'Premium Crystal Player',
        artwork: track.artwork
          ? [
              { src: track.artwork, sizes: '512x512', type: 'image/jpeg' },
              { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            ]
          : [{ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' }],
      });
    }

    ms.playbackState = isPlaying ? 'playing' : 'paused';
    ms.setActionHandler('play', handlers.onPlay ?? null);
    ms.setActionHandler('pause', handlers.onPause ?? null);
    ms.setActionHandler('nexttrack', handlers.onNext ?? null);
    ms.setActionHandler('previoustrack', handlers.onPrev ?? null);
  } catch {
    // Ignore browser MediaSession restrictions
  }
}
