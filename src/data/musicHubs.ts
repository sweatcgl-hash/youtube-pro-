export type MusicPlatformId =
  | 'ytmusic'
  | 'kukufm'
  | 'spotify'
  | 'jiosaavn'
  | 'gaana'
  | 'wynk'
  | 'applemusic';

export interface MusicPlatformHub {
  id: MusicPlatformId;
  name: string;
  shortLabel: string;
  tagline: string;
  accentFrom: string;
  accentTo: string;
  moods: string[];
}

export const MUSIC_PLATFORM_HUBS: MusicPlatformHub[] = [
  {
    id: 'ytmusic',
    name: 'YT Music',
    shortLabel: 'YTM',
    tagline: 'Trending Charts · Official Audio · 8D',
    accentFrom: '#FF0033',
    accentTo: '#FF5E3A',
    moods: ['All', 'Bollywood', 'Punjabi', 'Romance', 'Party', 'Lo-Fi', 'Workout', 'English', 'Indie'],
  },
  {
    id: 'kukufm',
    name: 'Kuku FM',
    shortLabel: 'Kuku',
    tagline: 'Free Hindi Audiobooks, Stories & Shows',
    accentFrom: '#F97316',
    accentTo: '#EA580C',
    moods: ['All', 'Stories', 'Self-Help', 'Biography', 'Horror', 'Motivation', 'Spirituality', 'Finance', 'History'],
  },
  {
    id: 'spotify',
    name: 'Spotify',
    shortLabel: 'SPT',
    tagline: 'Viral 50 India · Today’s Hits · Podcasts',
    accentFrom: '#1DB954',
    accentTo: '#16A34A',
    moods: ['All', 'Viral 50', 'Top Hits', 'Desi Hip-Hop', 'Chill Vibes', 'Podcasts', 'Bollywood', 'English', 'Indie'],
  },
  {
    id: 'jiosaavn',
    name: 'JioSaavn',
    shortLabel: 'Jio',
    tagline: 'Bollywood Superhits · Regional · Jukeboxes',
    accentFrom: '#2BC5B4',
    accentTo: '#0D9488',
    moods: ['All', 'Bollywood', 'Romance', '90s Gold', 'Punjabi', 'Bhojpuri', 'Haryanvi', 'Bhakti', 'Party'],
  },
  {
    id: 'gaana',
    name: 'Gaana',
    shortLabel: 'Gna',
    tagline: 'Gaana Originals · Retro · Ghazal & Sufi',
    accentFrom: '#E72C30',
    accentTo: '#B91C1C',
    moods: ['All', 'Top 50', 'Retro 90s', 'Ghazal', 'Sufi', 'Party', 'Bhakti', 'Punjabi', 'Romance'],
  },
  {
    id: 'wynk',
    name: 'Wynk',
    shortLabel: 'Wynk',
    tagline: 'Wynk Top 20 · Hellotunes · Workout Beats',
    accentFrom: '#EC4899',
    accentTo: '#8B5CF6',
    moods: ['All', 'Top 20', 'Punjabi', 'Workout', 'Lo-Fi', 'Bollywood', 'Party', 'Romance', 'English'],
  },
  {
    id: 'applemusic',
    name: 'Apple Music',
    shortLabel: 'AM',
    tagline: 'Top 100 Spatial Audio · Global Essentials',
    accentFrom: '#FB7185',
    accentTo: '#E11D48',
    moods: ['All', 'Top 100', 'Spatial 3D', 'Acoustic', 'Global Pop', 'Bollywood', 'Chill', 'Workout', 'Indie'],
  },
];

export type RadioCategoryId =
  | 'All'
  | 'Hindi Music'
  | 'Music FM'
  | 'Remix'
  | 'Bhakti'
  | 'Ghazal'
  | 'News & Sports'
  | 'Bhojpuri'
  | 'Haryanvi'
  | 'Regional'
  | 'English';

export interface RadioCategoryMeta {
  id: RadioCategoryId;
  label: string;
  shortLabel: string;
}

export const RADIO_CATEGORIES: RadioCategoryMeta[] = [
  { id: 'Hindi Music', label: 'Hindi Music', shortLabel: 'Hindi' },
  { id: 'Music FM', label: 'Music FM', shortLabel: 'FM' },
  { id: 'Remix', label: 'Remix', shortLabel: 'Remix' },
  { id: 'Bhakti', label: 'Bhakti', shortLabel: 'Bhakti' },
  { id: 'Ghazal', label: 'Ghazal', shortLabel: 'Ghazal' },
  { id: 'News & Sports', label: 'News & Sports', shortLabel: 'News' },
  { id: 'Bhojpuri', label: 'Bhojpuri', shortLabel: 'Bhojpuri' },
  { id: 'Haryanvi', label: 'Haryanvi', shortLabel: 'Haryanvi' },
  { id: 'Regional', label: 'Regional', shortLabel: 'Regional' },
  { id: 'English', label: 'English', shortLabel: 'English' },
  { id: 'All', label: 'All India', shortLabel: 'All' },
];

export interface RadioStation {
  id: string;
  name: string;
  frequency: string;
  category: RadioCategoryId;
  language: string;
  tagline: string;
  streamUrl: string;
  backupStreamUrl?: string;
  favicon?: string;
  bitrate?: number;
  country?: string;
  accentFrom: string;
  accentTo: string;
}
