export interface VideoItem {
  id: string;
  title: string;
  channel: string;
  channelInitials: string;
  channelAccent: string;
  channelAvatar?: string;
  views: string;
  publishedAt: string;
  duration: string;
  category: string;
  thumbnail: string;
  fallbackThumbnail: string;
  description: string;
  kind: 'video' | 'music';
  isLive?: boolean;
}

export interface SponsorSegment {
  start: number;
  end: number;
  category: string;
}

export interface VideoChapter {
  title: string;
  startSec: number;
  timeLabel: string;
}

export const VIDEO_CATEGORIES = [
  'For You',
  '4K Cinema',
  'Live',
  'Movies & Trailers',
  'Cricket & Sports',
  'Gaming',
  'Tech & Mobile',
  'Podcasts',
  'Coding',
  'Science & Space',
];

export const LIVE_SUBTOPICS = [
  'All Live',
  'News India',
  '24/7 Music',
  'Sports & Cricket',
  '4K Space & Earth',
  'Gaming Live',
];

export const QUICK_INTEREST_TOPICS = [
  'Tech & Smartphones',
  'Bollywood & Music',
  'Cricket & Sports',
  '4K Cinema & Travel',
  'Coding & AI',
  'Movies & Trailers',
  'Gaming 4K',
  'Podcasts & Finance',
  'Science & Space',
];

export const MUSIC_MOODS = [
  'All',
  'Bollywood',
  'Punjabi',
  'Romance',
  'Party',
  'Lo-Fi',
  'Workout',
  'English',
  'Indie',
];

const CHANNEL_ACCENTS = [
  '#D97706',
  '#0284C7',
  '#0F766E',
  '#4F46E5',
  '#059669',
  '#E11D48',
];

export function makeChannelInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'YT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function makeChannelAccent(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return CHANNEL_ACCENTS[Math.abs(hash) % CHANNEL_ACCENTS.length];
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (url.hostname.includes('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => ['embed', 'live', 'shorts'].includes(p));
      if (
        markerIdx !== -1 &&
        parts[markerIdx + 1] &&
        /^[a-zA-Z0-9_-]{11}$/.test(parts[markerIdx + 1])
      ) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}
