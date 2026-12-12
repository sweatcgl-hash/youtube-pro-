import express from 'express';
import dns from 'dns';
import net from 'net';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface MediaItemPayload {
  id: string;
  title: string;
  channel: string;
  channelAvatar?: string;
  views: string;
  publishedAt: string;
  duration: string;
  thumbnail: string;
  category: string;
  kind: 'video' | 'music';
  isLive?: boolean;
}

interface SponsorSegmentPayload {
  start: number;
  end: number;
  category: string;
}

interface ChapterPayload {
  title: string;
  startSec: number;
  timeLabel: string;
}

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const feedCache = new Map<string, CacheEntry<MediaItemPayload[]>>();
const CACHE_TTL_MS = 4 * 60 * 1000;

function getCached(key: string): MediaItemPayload[] | null {
  const entry = feedCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    feedCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(key: string, data: MediaItemPayload[]) {
  if (data.length === 0) return;
  feedCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
}

function extractText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const obj = node as Record<string, unknown>;
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) =>
        r && typeof r === 'object' && typeof (r as Record<string, unknown>).text === 'string'
          ? (r as Record<string, unknown>).text
          : ''
      )
      .join('');
  }
  return '';
}

function upgradeMusicThumb(url: string | undefined, videoId: string): string {
  if (!url) return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  return url
    .replace(/=w\d+-h\d+[^&]*/i, '=w544-h544-l90-rj')
    .replace(/=s\d+[^&]*/i, '=s544-c-k-c0x00ffffff-no-rj');
}

function parseYouTubeVideoTree(
  data: unknown,
  category: string,
  limit = 24,
  forceLiveOnly = false
): MediaItemPayload[] {
  const results: MediaItemPayload[] = [];
  const seen = new Set<string>();

  function walk(node: unknown) {
    if (!node || typeof node !== 'object' || results.length >= limit) return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }

    const obj = node as Record<string, unknown>;
    if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
      const vr = obj.videoRenderer as Record<string, unknown>;
      const videoId = typeof vr.videoId === 'string' ? vr.videoId : '';
      const navUrl =
        ((vr.navigationEndpoint as Record<string, unknown> | undefined)?.commandMetadata as
          | Record<string, unknown>
          | undefined)?.webCommandMetadata as Record<string, unknown> | undefined;
      const isShort = typeof navUrl?.url === 'string' && navUrl.url.startsWith('/shorts/');

      if (videoId && !isShort && !seen.has(videoId)) {
        const lengthText = extractText(vr.lengthText);
        const badges = Array.isArray(vr.badges) ? vr.badges : [];
        const hasLiveBadge = badges.some((b) => {
          const br = (b as Record<string, unknown>)?.metadataBadgeRenderer as
            | Record<string, unknown>
            | undefined;
          return (
            br?.style === 'BADGE_STYLE_TYPE_LIVE_NOW' ||
            String(br?.label || '').toUpperCase() === 'LIVE'
          );
        });
        const isLive = hasLiveBadge || !lengthText;

        if (forceLiveOnly && !isLive) {
          return;
        }

        seen.add(videoId);
        const title = extractText(vr.title) || 'YouTube Video';
        const channel =
          extractText(vr.ownerText) ||
          extractText(vr.longBylineText) ||
          extractText(vr.shortBylineText) ||
          'Creator';
        const views =
          extractText(vr.shortViewCountText) ||
          extractText(vr.viewCountText) ||
          (isLive ? 'Live Now' : 'YouTube');
        const publishedAt = extractText(vr.publishedTimeText) || (isLive ? 'LIVE' : 'Recent');
        const duration = isLive ? 'LIVE' : lengthText;

        const thumbArr = ((vr.thumbnail as Record<string, unknown> | undefined)?.thumbnails ??
          []) as Array<{ url?: string }>;
        const bestThumb =
          thumbArr[thumbArr.length - 1]?.url ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

        const chanThumbArr = (
          (
            (vr.channelThumbnailSupportedRenderers as Record<string, unknown> | undefined)
              ?.channelThumbnailWithLinkRenderer as Record<string, unknown> | undefined
          )?.thumbnail as Record<string, unknown> | undefined
        )?.thumbnails as Array<{ url?: string }> | undefined;
        const channelAvatar = chanThumbArr?.[chanThumbArr.length - 1]?.url;

        results.push({
          id: videoId,
          title,
          channel,
          channelAvatar,
          views,
          publishedAt,
          duration,
          thumbnail: bestThumb,
          category,
          kind: 'video',
          isLive,
        });
      }
      return;
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') walk(val);
    }
  }

  walk(data);
  return results;
}

function parseYouTubeSearchHtml(
  html: string,
  category: string,
  limit = 24,
  forceLiveOnly = false
): MediaItemPayload[] {
  const marker = 'var ytInitialData = ';
  const start = html.indexOf(marker);
  if (start === -1) return [];

  const jsonStart = start + marker.length;
  const endScript = html.indexOf(';</script>', jsonStart);
  if (endScript === -1) return [];

  try {
    const data = JSON.parse(html.slice(jsonStart, endScript));
    return parseYouTubeVideoTree(data, category, limit, forceLiveOnly);
  } catch {
    return [];
  }
}

async function fetchYouTubeInnertubeSearch(
  query: string,
  category: string,
  limit = 24,
  liveOnly = false
): Promise<MediaItemPayload[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const body: Record<string, unknown> = {
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20241120.01.00',
          hl: 'en',
          gl: 'IN',
        },
      },
      query,
    };
    // Official YouTube Search Live filter ("EgJAAQ==") returns currently broadcasting Live Channels
    if (liveOnly) {
      body.params = 'EgJAAQ%3D%3D';
    }

    const response = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': BROWSER_UA,
        Origin: 'https://www.youtube.com',
        Referer: 'https://www.youtube.com/',
        'Accept-Language': 'en-IN,en;q=0.9,hi;q=0.8',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) return [];
    const data = await response.json();
    const strict = parseYouTubeVideoTree(data, category, limit, liveOnly);
    if (strict.length > 0 || !liveOnly) return strict;
    return parseYouTubeVideoTree(data, category, limit, false);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveYouTubeVideos(
  query: string,
  category: string,
  limit = 24,
  liveOnly = false
): Promise<MediaItemPayload[]> {
  const innertubeItems = await fetchYouTubeInnertubeSearch(query, category, limit, liveOnly);
  if (innertubeItems.length > 0) return innertubeItems;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const sp = liveOnly ? '&sp=EgJAAQ%253D%253D' : '';
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=IN${sp}`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        'Accept-Language': 'en-IN,en;q=0.9',
      },
    });
    if (response.ok) {
      const html = await response.text();
      const parsed = parseYouTubeSearchHtml(html, category, limit, liveOnly);
      if (parsed.length > 0) return parsed;
    }
  } catch {
    // Fall through
  } finally {
    clearTimeout(timer);
  }

  if (!liveOnly) {
    const musicFallback = await fetchYouTubeMusicSearch(query, category, false);
    return musicFallback.map((item) => ({ ...item, kind: 'video' }));
  }
  return [];
}

function parseYouTubeMusicData(
  data: unknown,
  category: string,
  limit = 30
): MediaItemPayload[] {
  const results: MediaItemPayload[] = [];
  const seen = new Set<string>();

  function parseSubtitleParts(raw: string): { artist: string; views: string; duration: string } {
    const parts = raw
      .split(/\s*[•·]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    let duration = '';
    let views = '';
    const artistParts: string[] = [];

    for (const part of parts) {
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(part)) {
        duration = part;
      } else if (/plays|views/i.test(part)) {
        views = part;
      } else if (!/^(Song|Video|Single|Album|EP)$/i.test(part)) {
        artistParts.push(part);
      }
    }

    return {
      artist: artistParts[0] || 'YouTube Music',
      views: views || 'YT Music',
      duration: duration || 'Audio',
    };
  }

  function walk(node: unknown) {
    if (!node || typeof node !== 'object' || results.length >= limit) return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }

    const obj = node as Record<string, unknown>;

    if (obj.musicTwoRowItemRenderer && typeof obj.musicTwoRowItemRenderer === 'object') {
      const m = obj.musicTwoRowItemRenderer as Record<string, unknown>;
      const nav = m.navigationEndpoint as Record<string, unknown> | undefined;
      const vid = (nav?.watchEndpoint as Record<string, unknown> | undefined)?.videoId;
      if (typeof vid === 'string' && vid && !seen.has(vid)) {
        seen.add(vid);
        const title = extractText(m.title) || 'YT Music Track';
        const subRaw = extractText(m.subtitle);
        const { artist, views, duration } = parseSubtitleParts(subRaw);
        const thumbs = (
          (
            (m.thumbnailRenderer as Record<string, unknown> | undefined)
              ?.musicThumbnailRenderer as Record<string, unknown> | undefined
          )?.thumbnail as Record<string, unknown> | undefined
        )?.thumbnails as Array<{ url?: string }> | undefined;

        results.push({
          id: vid,
          title,
          channel: artist,
          views,
          publishedAt: 'YT Music',
          duration,
          thumbnail: upgradeMusicThumb(thumbs?.[thumbs.length - 1]?.url, vid),
          category,
          kind: 'music',
        });
      }
    }

    if (
      obj.musicResponsiveListItemRenderer &&
      typeof obj.musicResponsiveListItemRenderer === 'object'
    ) {
      const m = obj.musicResponsiveListItemRenderer as Record<string, unknown>;
      const playlistData = m.playlistItemData as Record<string, unknown> | undefined;
      const overlay = m.overlay as Record<string, unknown> | undefined;
      const playNav = (
        (
          (overlay?.musicItemThumbnailOverlayRenderer as Record<string, unknown> | undefined)
            ?.content as Record<string, unknown> | undefined
        )?.musicPlayButtonRenderer as Record<string, unknown> | undefined
      )?.playNavigationEndpoint as Record<string, unknown> | undefined;
      const vid =
        (typeof playlistData?.videoId === 'string' && playlistData.videoId) ||
        (playNav?.watchEndpoint as Record<string, unknown> | undefined)?.videoId;

      if (typeof vid === 'string' && vid && !seen.has(vid)) {
        seen.add(vid);
        const cols = ((m.flexColumns as Array<Record<string, unknown>> | undefined) ?? []).map(
          (c) =>
            extractText(
              (c.musicResponsiveListItemFlexColumnRenderer as Record<string, unknown> | undefined)
                ?.text
            )
        );
        const title = cols[0] || 'YT Music Track';
        const subRaw = cols.slice(1).filter(Boolean).join(' • ');
        const { artist, views, duration } = parseSubtitleParts(subRaw);
        const thumbs = (
          (
            (m.thumbnail as Record<string, unknown> | undefined)
              ?.musicThumbnailRenderer as Record<string, unknown> | undefined
          )?.thumbnail as Record<string, unknown> | undefined
        )?.thumbnails as Array<{ url?: string }> | undefined;

        results.push({
          id: vid,
          title,
          channel: artist,
          views,
          publishedAt: 'YT Music',
          duration,
          thumbnail: upgradeMusicThumb(thumbs?.[thumbs.length - 1]?.url, vid),
          category,
          kind: 'music',
        });
      }
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') walk(val);
    }
  }

  walk(data);
  return results;
}

async function fetchYouTubeMusicBrowse(
  browseId: string,
  category: string
): Promise<MediaItemPayload[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': BROWSER_UA,
        Origin: 'https://music.youtube.com',
        Referer: 'https://music.youtube.com/',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB_REMIX',
            clientVersion: '1.20241120.01.00',
            hl: 'en',
            gl: 'IN',
          },
        },
        browseId,
      }),
    });
    if (!response.ok) return [];
    const data = await response.json();
    return parseYouTubeMusicData(data, category, 32);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYouTubeMusicSearch(
  query: string,
  category: string,
  songsOnly = true
): Promise<MediaItemPayload[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3200);
  try {
    const body: Record<string, unknown> = {
      context: {
        client: {
          clientName: 'WEB_REMIX',
          clientVersion: '1.20241120.01.00',
          hl: 'en',
          gl: 'IN',
        },
      },
      query,
    };
    if (songsOnly) {
      body.params = 'EgWKAQIIAWoMEAMQBBAJEA4QChAF';
    }
    const response = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': BROWSER_UA,
        Origin: 'https://music.youtube.com',
        Referer: 'https://music.youtube.com/',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) return [];
    const data = await response.json();
    return parseYouTubeMusicData(data, category, 30);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function extractChaptersFromNext(data: unknown): ChapterPayload[] {
  const chapters: ChapterPayload[] = [];
  const seen = new Set<number>();

  function walk(node: unknown) {
    if (!node || typeof node !== 'object' || chapters.length >= 40) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj.chapterRenderer && typeof obj.chapterRenderer === 'object') {
      const ch = obj.chapterRenderer as Record<string, unknown>;
      const title = extractText(ch.title);
      const ms = Number(ch.timeRangeStartMillis);
      if (title && Number.isFinite(ms)) {
        const startSec = Math.floor(ms / 1000);
        if (!seen.has(startSec)) {
          seen.add(startSec);
          const mins = Math.floor(startSec / 60);
          const secs = startSec % 60;
          chapters.push({
            title,
            startSec,
            timeLabel: `${mins}:${String(secs).padStart(2, '0')}`,
          });
        }
      }
      return;
    }
    if (obj.macroMarkersListItemRenderer && typeof obj.macroMarkersListItemRenderer === 'object') {
      const ch = obj.macroMarkersListItemRenderer as Record<string, unknown>;
      const title = extractText(ch.title);
      const timeLabel = extractText(ch.timeDescription);
      const onTap = ch.onTap as Record<string, unknown> | undefined;
      const startSec = Number(
        (onTap?.watchEndpoint as Record<string, unknown> | undefined)?.startTimeSeconds
      );
      if (title && Number.isFinite(startSec) && !seen.has(startSec)) {
        seen.add(startSec);
        chapters.push({
          title,
          startSec,
          timeLabel:
            timeLabel || `${Math.floor(startSec / 60)}:${String(startSec % 60).padStart(2, '0')}`,
        });
      }
      return;
    }
    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') walk(val);
    }
  }

  walk(data);
  return chapters.sort((a, b) => a.startSec - b.startSec);
}

function extractRelatedVideosFromNext(data: unknown, excludeId: string): MediaItemPayload[] {
  const results: MediaItemPayload[] = [];
  const seen = new Set<string>([excludeId]);

  function walk(node: unknown) {
    if (!node || typeof node !== 'object' || results.length >= 24) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj.compactVideoRenderer && typeof obj.compactVideoRenderer === 'object') {
      const r = obj.compactVideoRenderer as Record<string, unknown>;
      const id = typeof r.videoId === 'string' ? r.videoId : '';
      if (id && /^[a-zA-Z0-9_-]{11}$/.test(id) && !seen.has(id)) {
        const title = extractText(r.title);
        if (title) {
          seen.add(id);
          const channel =
            extractText(r.longBylineText) ||
            extractText(r.shortBylineText) ||
            'YouTube';
          const views =
            extractText(r.shortViewCountText) ||
            extractText(r.viewCountText) ||
            '';
          const publishedAt = extractText(r.publishedTimeText) || '';
          const duration = extractText(r.lengthText) || 'LIVE';
          const isLive = duration.toUpperCase() === 'LIVE';
          const thumbs = (r.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined)
            ?.thumbnails;
          const bestThumb =
            thumbs && thumbs.length > 0 && thumbs[thumbs.length - 1]?.url
              ? thumbs[thumbs.length - 1].url!
              : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
          const avatarThumbs = (
            r.channelThumbnail as { thumbnails?: Array<{ url?: string }> } | undefined
          )?.thumbnails;
          const channelAvatar =
            avatarThumbs && avatarThumbs.length > 0 ? avatarThumbs[0]?.url : undefined;
          results.push({
            id,
            title,
            channel,
            channelAvatar,
            views,
            publishedAt,
            duration,
            thumbnail: bestThumb,
            category: 'Related',
            kind: 'video',
            isLive,
          });
        }
      }
      return;
    }
    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') walk(val);
    }
  }

  walk(data);
  return results;
}

const YOUTUBE_CATEGORY_POOLS: Record<string, { queries: string[]; liveOnly?: boolean }> = {
  'For You': {
    queries: [
      'trending top quality videos india 4k',
      'popular hindi tech science travel documentary 4k',
      'viral entertaining videos india latest full hd',
      'best cinema music comedy podcasts india latest',
      'new trending videos india this week 4k',
      'amazing world travel wildlife cars india 4k',
      'indian street food vlog travel adventure 4k',
      'latest bollywood movie trailer songs 4k hd',
      'smartphones laptops gadgets review india 4k',
      'stand up comedy hindi funny show latest',
      'cricket best matches highlights india full hd',
      'space cosmos science mysteries documentary 4k',
      'supercars motorcycles review test drive 4k',
      'pc gaming ultra graphics 4k 60fps gameplay',
      'hindi podcast motivation business stories full',
      'nature aerial drone mountains ocean 4k hdr',
      'south indian blockbuster movie clips trailer 4k',
      'india history mystery unexplained documentary',
      'best photography filmmaking editing tutorial 4k',
      'luxury architecture tiny homes tour 4k',
      'fitness workout transformation tips hindi',
      'wildlife safari lions tigers nature 4k 60fps',
      'cooking chef recipes indian restaurant style',
      'ai robotics future technology explained 4k',
      'football ucl goals skills highlights 4k',
      'music unplugged acoustic live concert india',
      'epic road trip ladakh himachal kashmir 4k',
      'aviation airplanes cockpit landing 4k',
      'ancient temples architecture india 4k drone',
      'stock market finance startup stories india',
      'diy electronics inventions engineering cool',
      'top viral short films cinematic storytelling 4k',
    ],
  },
  '4K Cinema': {
    queries: [
      '4k 60fps hdr ultra hd cinematic nature wildlife',
      '4k hdr dolby vision scenic earth aerial drone',
      '4k 60fps underwater ocean coral reef hdr',
      '4k hdr night city tokyo dubai new york drone',
      '4k ultra hd mountains swiss alps himalayas',
      '4k hdr space cosmos planets cinematic demo',
      '4k 60fps supercars cinematic film hdr',
      '4k hdr rainforest waterfalls tropical island drone',
      '4k ultra hd aurora borealis iceland norway',
      '4k 60fps japan cherry blossom kyoto cinematic',
      '4k hdr african safari wildlife animals documentary',
      '4k cinematic short film sci fi visual effects',
    ],
  },
  Live: {
    queries: [
      'live tv news music sports india 24/7',
      'india live news channel stream today',
      '24/7 live music radio nature cam earth space',
      'live cricket sports gaming stream india',
      'live hindi news aaj tak abp zee tv',
      'live world webcams tokyo times square beach 4k',
      'live devotional temple darshan aarti india',
      'live lofi chill study radio music 24/7',
    ],
    liveOnly: true,
  },
  'Movies & Trailers': {
    queries: [
      'official movie trailer 4k india latest',
      'bollywood hollywood new movie trailer 2025 4k',
      'south indian action movie trailer hindi 4k',
      'upcoming cinema teaser trailer hd',
      'hollywood sci fi superhero official trailer 4k',
      'best action thriller movie scenes 4k hd',
      'hindi dubbed blockbuster full movie clips hd',
      'animated pixar anime movie official trailer 4k',
      'indian web series official trailer latest',
      'movie breakdown ending explained hindi',
    ],
  },
  'Cricket & Sports': {
    queries: [
      'cricket highlights match latest full',
      'indian cricket best moments batting bowling hd',
      'football ucl premier league highlights 4k',
      'ipl t20 thriller cricket match highlights',
      'virat kohli rohit sharma ms dhoni best innings',
      'world cup cricket classic match highlights',
      'formula 1 motogp racing highlights 4k',
      'badminton kabaddi wrestling olympics india highlights',
      'ufc boxing knockout highlights hd',
      'cricket bowling yorkers catches compilation',
    ],
  },
  Gaming: {
    queries: [
      'pc gaming gameplay 4k 60fps ultra graphics',
      'gta 5 rdr2 cyberpunk 4k realistic gameplay',
      'bgmi valorant pro gameplay india hd',
      'new open world game walkthrough 4k 60fps',
      'minecraft indian gamer survival series latest',
      'forza horizon gran turismo 4k steering wheel gameplay',
      'god of war spider man elden ring 4k boss fight',
      'free fire cod mobile esports tournament highlights',
      'unreal engine 5 upcoming games trailer 4k',
      'gaming pc build setup tour 4k',
    ],
  },
  'Tech & Mobile': {
    queries: [
      'latest smartphone tech review india 4k',
      'flagship phone camera comparison 2025 india',
      'best gadgets laptops ai tech explained',
      'unboxing flagship mobile review hindi',
      'iphone samsung galaxy ultra camera test 4k',
      'best budget smartphones under 20000 30000 india',
      'smartwatch earbuds headphones review india',
      'electric car ev scooter review india 4k',
      'ai tools future tech news hindi',
      'apple macbook windows gaming laptop review',
    ],
  },
  Podcasts: {
    queries: [
      'hindi podcast latest episode full',
      'indian entrepreneurship science podcast full',
      'top comedy talk show podcast india',
      'motivation history deep dive podcast hindi',
      'geopolitics defence india podcast full episode',
      'bollywood celebrity interview podcast hindi',
      'health fitness longevity doctor podcast',
      'horror mystery real stories podcast hindi',
      'tech founder startup podcast india',
      'spirituality philosophy life lessons podcast hindi',
    ],
  },
  Coding: {
    queries: [
      'programming coding tutorial full project',
      'web development react typescript ai build',
      'system design software engineering explained',
      'python javascript full course latest',
      'nextjs nodejs full stack app tutorial',
      'machine learning ai agent python project',
      'dsa coding interview preparation hindi english',
      'flutter android ios mobile app development',
      'devops docker kubernetes cloud tutorial',
      'cybersecurity ethical hacking explained',
    ],
  },
  'Science & Space': {
    queries: [
      'space science documentary 4k hindi english',
      'james webb telescope universe mysteries 4k',
      'quantum physics black holes documentary hd',
      'isro nasa rocket launch space science',
      'earth history dinosaurs evolution documentary 4k',
      'deep ocean mariana trench mysteries 4k',
      'mars rover solar system planets documentary',
      'engineering megastructures bridges tunnels 4k',
      'human brain psychology science explained',
      'nuclear fusion energy physics documentary',
    ],
  },
};

const LIVE_TOPIC_QUERIES: Record<string, string[]> = {
  'All Live': [
    'live news music sports india 24/7',
    'live tv news channel india today',
    'live 24/7 music radio earth space cam',
    'live gaming esports cricket stream india',
    'live world city nature wildlife webcam 4k',
  ],
  'News India': [
    'india hindi news live channel tv',
    'breaking news live india 24x7',
    'english news live india world today',
  ],
  '24/7 Music': [
    'hindi bollywood lofi music radio 24/7 live',
    'nonstop chill hits live radio',
    'punjabi romantic music radio 24/7 live',
  ],
  'Sports & Cricket': [
    'cricket football sports live match stream',
    'live sports score match stream',
    'live cricket commentary analysis today',
  ],
  '4K Space & Earth': [
    'earth from space nasa 4k nature live cam',
    'live wildlife safari webcam 4k',
    'live underwater aquarium beach sunset cam 4k',
  ],
  'Gaming Live': [
    'bgmi gta valorant gaming live stream india',
    'esports gaming tournament live',
    'minecraft free fire live stream india',
  ],
};

const YTMUSIC_MOOD_POOLS: Record<string, string[]> = {
  All: [
    'top trending songs india latest',
    'bollywood superhit songs 2025 arijit singh',
    'viral indian hits punjabi hindi songs',
    'best melodic hindi romantic evergreen songs',
    'top global pop chill hits audio',
    'indian indie coke studio unplugged songs',
    'shreya ghoshal sonu nigam soulful hindi songs',
    'diljit dosanjh karan aujla trending punjabi songs',
    'atif aslam kk mohit chauhan nostalgic hits',
    'bollywood dance party chartbusters latest',
    'south indian telugu tamil viral hit songs',
    'sufi qawwali nusrat fateh ali khan rahman songs',
    'hindi lofi chill night drive beats',
    '90s kumar sanu udit narayan alka yagnik hits',
    'vishal mishra jublin nautiyal darshan raval songs',
    'ar rahman pritams best soundtrack songs',
    'anuv jain prateek kuhad indie acoustic gems',
    'english pop synthwave hits weeknd dua lipa',
    'bhajan devotional peaceful morning songs india',
    'bollywood retro kishore kumar lata mangeshkar classics',
  ],
  Bollywood: [
    'latest bollywood hit songs',
    'new bollywood movie songs 2025',
    'bollywood blockbuster superhits audio',
    'best hindi film songs arijit shreya',
    'ar rahman pritam vishal shekhar hit songs',
    'bollywood romantic chartbusters 2024 2025',
    'srk salman ranbir movie superhit songs',
    'hindi film unplugged acoustic songs',
    'bollywood evergreen 2000s hits kk sonu nigam',
    'bollywood item dance party hit songs',
  ],
  Punjabi: [
    'latest punjabi hit songs',
    'diljit dosanjh karan aujla ap dhillon songs',
    'new punjabi chartbusters audio',
    'punjabi romantic and bass hits',
    'sidhu moose wala shubh top punjabi songs',
    'guru randhawa harrdy sandhu b praak songs',
    'punjabi car bass driving hits',
    'punjabi folk bhangra energetic songs',
    'ammy virk parmish verma satinder sartaaj songs',
    'trending punjabi viral instagram songs',
  ],
  Romance: [
    'hindi romantic songs arijit singh',
    'atif aslam shreya ghoshal love songs',
    'soulful hindi love ballads audio',
    '90s 2000s bollywood romantic hits',
    'kk mohit chauhan romantic evergreen songs',
    'vishal mishra darshan raval love songs',
    'rainy weather hindi romantic melody songs',
    'unplugged acoustic hindi love songs',
    'punjabi soft romantic love songs',
    'ar rahman romantic magical melodies',
  ],
  Party: [
    'bollywood party dance hits',
    'indian dj club remix party songs',
    'badshah honey singh dance floor hits',
    'high energy punjabi bollywood party',
    'wedding sangeet dance bollywood hits',
    'neha kakkar mika singh party anthems',
    'edm bollywood mashup nonstop club hits',
    'new year weekend party hindi songs',
    'punjabi bhangra dj bass hits',
    'global dance pop club party hits',
  ],
  'Lo-Fi': [
    'lofi hindi chill beats',
    'slowed reverb bollywood lofi songs',
    'late night rain hindi lofi mix',
    'study chill instrumental lofi beats',
    'arijit singh slowed reverb lofi',
    'old 90s hindi songs lofi chill remix',
    'midnight car drive hindi lofi songs',
    'sleep peaceful flute piano lofi india',
    'punjabi chilled lofi slowed reverb',
    'japanese chillhop coffee shop lofi beats',
  ],
  Workout: [
    'high energy workout gym songs',
    'hindi punjabi gym motivation songs',
    'bass boosted phonk edm workout music',
    'running power hits playlist',
    'bollywood motivational training songs',
    'rap hip hop workout beast mode music',
    'divine raftaar kr$na indian hip hop hits',
    'electronic dubstep cardio workout songs',
    'rock metal gym motivation anthems',
    'punjabi high bass workout playlist',
  ],
  English: [
    'top english pop hits',
    'the weeknd dua lipa billie eilish hits',
    'global billboard top 50 songs',
    'english chill acoustic hits',
    'taylor swift ed sheeran bruno mars hits',
    'coldplay imagine dragons onerepublic songs',
    'eminem drake travis scott hip hop hits',
    'charlie puth shawn mendes justin bieber songs',
    'alan walker marshmello avicii edm hits',
    'classic english rock 80s 90s legends',
  ],
  Indie: [
    'indian indie acoustic songs',
    'anuv jain prateek kuhad ritviz songs',
    'coke studio india best songs',
    'hindi unplugged indie gems',
    'the local train when chai met toast songs',
    'oaff savera zaeden indie pop hindi',
    'coke studio pakistan classic viral songs',
    'bhuvan bam lucky ali indie acoustic songs',
    'indie folk sufi fusion india',
    'bedroom pop indian indie new artists',
  ],
};

const PAGE_QUERY_MODIFIERS = [
  '',
  'latest',
  'new',
  'best',
  'full hd',
  'top',
  '2025',
  'trending',
  'popular',
  '2024',
  'official',
  'hits',
  'highlights',
  'special',
  'viral',
  'collection',
  'nonstop',
  '4k',
  'india',
  'superhit',
  'hd',
  'episode',
  'exclusive',
  'amazing',
];

function parsePageParam(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(500, Math.floor(n));
}

function parseSeedParam(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n) % 10000;
}

function pickRotatingQuery(pool: string[], index: number, seed: number): string {
  if (pool.length === 0) return 'trending videos india';
  const offset = index + seed;
  const baseIdx = ((offset % pool.length) + pool.length) % pool.length;
  const cycle = Math.floor(offset / pool.length);
  const modifier =
    cycle > 0 ? ` ${PAGE_QUERY_MODIFIERS[(cycle + seed) % PAGE_QUERY_MODIFIERS.length]}` : '';
  return `${pool[baseIdx]}${modifier}`.trim();
}

function interleaveUnique(lists: MediaItemPayload[][], maxItems = 32): MediaItemPayload[] {
  const merged: MediaItemPayload[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(...lists.map((l) => l.length), 0);
  for (let i = 0; i < maxLen && merged.length < maxItems; i++) {
    for (const list of lists) {
      const item = list[i];
      if (item && item.id && !seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
        if (merged.length >= maxItems) break;
      }
    }
  }
  return merged;
}

function shuffleWithSeed<T>(items: T[], seed: number): T[] {
  if (seed <= 0 || items.length <= 2) return items;
  const copy = [...items];
  let s = seed * 9301 + 49297;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // 0. Personalized YouTube-Style Unlimited Algorithm Feed (Dual-Query Interleaved + Refresh-Fresh!)
  app.get('/api/youtube/recommended', async (req, res) => {
    const rawQueries = typeof req.query.queries === 'string' ? req.query.queries.trim() : '';
    const page = parsePageParam(req.query.page);
    const seed = parseSeedParam(req.query.seed);
    const bypassCache = req.query.refresh === '1';

    const topicList = rawQueries
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .slice(0, 4);

    const discoveryPool = YOUTUBE_CATEGORY_POOLS['For You'].queries;

    if (topicList.length === 0) {
      const fallbackKey = `yt_feed_v2:for you:p${page}:s${seed}`;
      const cached = bypassCache ? null : getCached(fallbackKey);
      if (cached) {
        res.json({ personalized: false, page, hasMore: true, items: cached });
        return;
      }
      const q1 = pickRotatingQuery(discoveryPool, page * 2, seed);
      const q2 = pickRotatingQuery(discoveryPool, page * 2 + 1, seed + 5);
      const [b1, b2] = await Promise.all([
        fetchLiveYouTubeVideos(q1, 'For You', 18),
        fetchLiveYouTubeVideos(q2, 'For You', 18),
      ]);
      const merged = interleaveUnique([b1, b2], 32);
      const items = seed > 0 ? shuffleWithSeed(merged, seed + page) : merged;
      setCached(fallbackKey, items);
      res.json({ personalized: false, page, hasMore: true, items });
      return;
    }

    const cacheKey = `yt_rec_v2:${topicList.map((t) => t.toLowerCase()).join('|')}:p${page}:s${seed}`;
    const cached = bypassCache ? null : getCached(cacheKey);
    if (cached) {
      res.json({ personalized: true, topics: topicList, page, hasMore: true, items: cached });
      return;
    }

    const modIdx = (page + seed) % PAGE_QUERY_MODIFIERS.length;
    const topicFetchPromises: Promise<MediaItemPayload[]>[] = [];

    // Blend user's personal topics with deep rotating discovery queries so scrolling NEVER runs dry!
    const selectedTopic1 = topicList[(page * 2) % topicList.length];
    const selectedTopic2 = topicList[(page * 2 + 1) % topicList.length];
    const mod1 = page === 0 && seed === 0 ? '' : PAGE_QUERY_MODIFIERS[modIdx];
    const mod2 = PAGE_QUERY_MODIFIERS[(modIdx + 3) % PAGE_QUERY_MODIFIERS.length];

    topicFetchPromises.push(
      fetchLiveYouTubeVideos(`${selectedTopic1} ${mod1}`.trim(), selectedTopic1, 14, false)
    );
    if (selectedTopic2 !== selectedTopic1) {
      topicFetchPromises.push(
        fetchLiveYouTubeVideos(`${selectedTopic2} ${mod2}`.trim(), selectedTopic2, 12, false)
      );
    }

    // Always mix in a rotating global discovery stream so page 1..500 stays infinitely rich!
    const discoveryQuery = pickRotatingQuery(discoveryPool, page + 3, seed + 7);
    topicFetchPromises.push(fetchLiveYouTubeVideos(discoveryQuery, 'For You', 14, false));

    const batches = await Promise.all(topicFetchPromises);
    const merged = interleaveUnique(batches, 32);
    const finalItems = seed > 0 ? shuffleWithSeed(merged, seed + page) : merged;
    setCached(cacheKey, finalItems);
    res.json({ personalized: true, topics: topicList, page, hasMore: true, items: finalItems });
  });

  // 1. Live YouTube Home, 4K Cinema & Real LIVE Channels Feed (Unlimited Dual-Query Pagination!)
  app.get('/api/youtube/feed', async (req, res) => {
    const category =
      typeof req.query.category === 'string' && req.query.category.trim()
        ? req.query.category.trim()
        : 'For You';
    const liveTopic =
      typeof req.query.liveTopic === 'string' && req.query.liveTopic.trim()
        ? req.query.liveTopic.trim()
        : 'All Live';
    const page = parsePageParam(req.query.page);
    const seed = parseSeedParam(req.query.seed);
    const bypassCache = req.query.refresh === '1';

    const cacheKey = `yt_feed_v2:${category.toLowerCase()}:${category === 'Live' ? liveTopic.toLowerCase() : ''}:p${page}:s${seed}`;
    const cached = bypassCache ? null : getCached(cacheKey);
    if (cached) {
      res.json({ category, page, hasMore: true, items: cached });
      return;
    }

    if (category === 'Live') {
      const livePool = LIVE_TOPIC_QUERIES[liveTopic] || [`${liveTopic} live stream`];
      const q1 = pickRotatingQuery(livePool, page * 2, seed);
      const q2 = pickRotatingQuery(livePool, page * 2 + 1, seed + 3);
      const [b1, b2] = await Promise.all([
        fetchLiveYouTubeVideos(q1, `Live · ${liveTopic}`, 18, true),
        fetchLiveYouTubeVideos(q2, `Live · ${liveTopic}`, 18, true),
      ]);
      const merged = interleaveUnique([b1, b2], 32);
      const items = seed > 0 ? shuffleWithSeed(merged, seed + page) : merged;
      setCached(cacheKey, items);
      res.json({ category, liveTopic, page, hasMore: true, items });
      return;
    }

    const config = YOUTUBE_CATEGORY_POOLS[category] || {
      queries: [
        `${category} latest video`,
        `${category} best 4k`,
        `${category} trending`,
        `${category} popular full`,
        `${category} top highlights`,
      ],
    };
    const q1 = pickRotatingQuery(config.queries, page * 2, seed);
    const q2 = pickRotatingQuery(config.queries, page * 2 + 1, seed + 4);
    const [b1, b2] = await Promise.all([
      fetchLiveYouTubeVideos(q1, category, 18, Boolean(config.liveOnly)),
      fetchLiveYouTubeVideos(q2, category, 18, Boolean(config.liveOnly)),
    ]);
    const merged = interleaveUnique([b1, b2], 32);
    const items = seed > 0 ? shuffleWithSeed(merged, seed + page) : merged;
    setCached(cacheKey, items);
    res.json({ category, page, hasMore: true, items });
  });

  // 2. Live YouTube Search Proxy (Unlimited Rotating Pagination!)
  app.get('/api/youtube/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const liveOnly = req.query.live === '1';
    const page = parsePageParam(req.query.page);
    const bypassCache = req.query.refresh === '1';
    if (!q || q.length > 160) {
      res.status(400).json({ error: 'Search query is required', items: [] });
      return;
    }

    const cacheKey = `yt_search_v2:${q.toLowerCase()}:${liveOnly ? 'live' : 'all'}:p${page}`;
    const cached = bypassCache ? null : getCached(cacheKey);
    if (cached) {
      res.json({ query: q, page, hasMore: true, items: cached });
      return;
    }

    const mod1 = page === 0 ? '' : PAGE_QUERY_MODIFIERS[(page * 2) % PAGE_QUERY_MODIFIERS.length];
    const mod2 = PAGE_QUERY_MODIFIERS[(page * 2 + 1) % PAGE_QUERY_MODIFIERS.length];
    const q1 = mod1 ? `${q} ${mod1}` : q;
    const q2 = mod2 ? `${q} ${mod2}` : `${q} best`;

    const [b1, b2] = await Promise.all([
      fetchLiveYouTubeVideos(q1, q, 20, liveOnly),
      page > 0 ? fetchLiveYouTubeVideos(q2, q, 16, liveOnly) : Promise.resolve([]),
    ]);
    const items = interleaveUnique([b1, b2], 32);
    setCached(cacheKey, items);
    res.json({ query: q, page, hasMore: true, items });
  });

  // 3. Live YouTube Search Autocomplete Suggestions
  app.get('/api/youtube/suggest', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 120) {
      res.json({ suggestions: [] });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(q)}`;
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        res.json({ suggestions: [] });
        return;
      }
      const parsed = (await response.json()) as unknown;
      const list = Array.isArray(parsed) && Array.isArray(parsed[1]) ? parsed[1] : [];
      res.json({
        suggestions: list.filter((x): x is string => typeof x === 'string').slice(0, 6),
      });
    } catch {
      res.json({ suggestions: [] });
    } finally {
      clearTimeout(timer);
    }
  });

  // 4. Real Open-Source SponsorBlock API Proxy (Auto-skip in-video sponsors, intros, outros)
  app.get('/api/youtube/sponsorblock', async (req, res) => {
    const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.json({ segments: [] });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const cats = encodeURIComponent(
        JSON.stringify([
          'sponsor',
          'selfpromo',
          'interaction',
          'intro',
          'outro',
          'preview',
          'filler',
          'music_offtopic',
        ])
      );
      const response = await fetch(
        `https://sponsor.ajay.app/api/skipSegments?videoID=${videoId}&categories=${cats}`,
        { signal: controller.signal }
      );
      if (!response.ok) {
        res.json({ segments: [] });
        return;
      }
      const raw = (await response.json()) as Array<{
        segment?: [number, number];
        category?: string;
      }>;
      const segments: SponsorSegmentPayload[] = Array.isArray(raw)
        ? raw
            .filter(
              (s) =>
                Array.isArray(s.segment) &&
                Number.isFinite(s.segment[0]) &&
                Number.isFinite(s.segment[1]) &&
                s.segment[1] > s.segment[0]
            )
            .map((s) => ({
              start: s.segment![0],
              end: s.segment![1],
              category: String(s.category || 'sponsor'),
            }))
        : [];
      res.json({ segments });
    } catch {
      res.json({ segments: [] });
    } finally {
      clearTimeout(timer);
    }
  });

  // 5. Real YouTube Video Chapters Lookup via Innertube /next
  app.get('/api/youtube/chapters', async (req, res) => {
    const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.json({ chapters: [] });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': BROWSER_UA,
          Origin: 'https://www.youtube.com',
          Referer: `https://www.youtube.com/watch?v=${videoId}`,
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20241120.01.00',
              hl: 'en',
              gl: 'IN',
            },
          },
          videoId,
        }),
      });
      if (!response.ok) {
        res.json({ chapters: [] });
        return;
      }
      const data = await response.json();
      res.json({ chapters: extractChaptersFromNext(data) });
    } catch {
      res.json({ chapters: [] });
    } finally {
      clearTimeout(timer);
    }
  });

  // 6. Real YouTube Up-Next Related Videos via Innertube /next (with instant live-search supplement)
  app.get('/api/youtube/related', async (req, res) => {
    const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
    const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
    const channel = typeof req.query.channel === 'string' ? req.query.channel.trim() : '';

    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.json({ items: [] });
      return;
    }

    const cacheKey = `yt_related_v1:${videoId}`;
    const cached = getCached(cacheKey);
    if (cached && cached.length > 0) {
      res.json({ items: cached });
      return;
    }

    let items: MediaItemPayload[] = [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': BROWSER_UA,
          Origin: 'https://www.youtube.com',
          Referer: `https://www.youtube.com/watch?v=${videoId}`,
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20241120.01.00',
              hl: 'en',
              gl: 'IN',
            },
          },
          videoId,
        }),
      });
      if (response.ok) {
        const data = await response.json();
        items = extractRelatedVideosFromNext(data, videoId);
      }
    } catch {
      items = [];
    } finally {
      clearTimeout(timer);
    }

    if (items.length < 10) {
      const cleanTopic = `${channel} ${title}`
        .replace(/\|.*|\(.*?\)|\[.*?\]/g, ' ')
        .trim()
        .split(/\s+/)
        .slice(0, 6)
        .join(' ');
      const fallbackQuery = cleanTopic || 'trending videos india 4k';
      const extra = await fetchLiveYouTubeVideos(fallbackQuery, 'Related', 16);
      const seen = new Set<string>([videoId, ...items.map((x) => x.id)]);
      for (const item of extra) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
        }
      }
    }

    const finalItems = items.slice(0, 20);
    setCached(cacheKey, finalItems);
    res.json({ items: finalItems });
  });

  // 7. Auto-Fallback for label-restricted / unplayable embeds (Error 101 / 150 / black-screen stall)
  app.get('/api/youtube/playable-fallback', async (req, res) => {
    const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
    const excludeId = typeof req.query.excludeId === 'string' ? req.query.excludeId.trim() : '';
    if (!title) {
      res.json({ id: null });
      return;
    }
    const cleanTitle = title.replace(/\(Official.*?\)|\[.*?\]|\|.*/gi, '').trim().slice(0, 80);
    const candidates = await fetchLiveYouTubeVideos(`${cleanTitle} full video`, 'Fallback', 12);
    const match = candidates.find((c) => c.id !== excludeId);
    if (match) {
      res.json({ id: match.id });
      return;
    }
    const backup = await fetchLiveYouTubeVideos(`${cleanTitle} lyrics audio`, 'Fallback', 8);
    const match2 = backup.find((c) => c.id !== excludeId);
    res.json({ id: match2?.id ?? null });
  });

  // Multi-Platform Free Open-Source Music & Audio Pools (Kuku FM, Spotify, JioSaavn, Gaana, Wynk, Apple Music)
  const PLATFORM_MOOD_POOLS: Record<string, Record<string, string[]>> = {
    kukufm: {
      All: [
        'kuku fm hindi audio book full summary',
        'hindi kahaniya audio story full episode',
        'best hindi audiobook self help motivation full',
        'chanakya niti bhagavad gita hindi audiobook full',
        'rich dad poor dad atomic habits hindi audiobook full',
        'hindi thriller horror suspense audio story full',
        'indian biography success story hindi audiobook',
        'hindi romantic drama audio series full episode',
      ],
      Stories: [
        'hindi audio story full kahani podcast',
        'munshi premchand classic hindi audio stories',
        'romantic emotional hindi story audiobook full',
        'detective mystery suspense hindi audio drama',
      ],
      'Self-Help': [
        'atomic habits hindi audiobook full summary',
        'the psychology of money hindi audiobook full',
        'power of subconscious mind hindi audiobook',
        'think and grow rich hindi full audiobook',
      ],
      Biography: [
        'apj abdul kalam wings of fire hindi audiobook',
        'ratan tata biography hindi audio story full',
        'swami vivekananda biography hindi audiobook',
        'elon musk steve jobs hindi biography audiobook',
      ],
      Horror: [
        'scary real ghost horror story hindi audio',
        'raat ki darawni kahaniya hindi audio podcast',
        'haunted mystery thriller hindi audio story',
        'khooni monday horror hindi audio episode',
      ],
      Motivation: [
        'sandeep maheshwari motivation hindi audio',
        'chanakya niti life lessons hindi audiobook',
        'daily morning discipline success hindi audio',
        'overcome overthinking hindi motivational audio',
      ],
      Spirituality: [
        'shrimad bhagavad gita hindi audio full',
        'ramayan mahabharat katha hindi audio full',
        'shiv puran hanuman katha hindi audio',
        'meditation peaceful spiritual talk hindi audio',
      ],
      Finance: [
        'rich dad poor dad hindi full audiobook',
        'stock market investing money mindset hindi audiobook',
        'the intelligent investor hindi audio summary',
        'zero to one startup business hindi audiobook',
      ],
      History: [
        'indian ancient history documentary hindi audio',
        'chhatrapati shivaji maharaj maharana pratap hindi audio story',
        'world war mystery empires hindi audio podcast',
        'freedom fighters india biography hindi audio',
      ],
    },
    spotify: {
      All: [
        'spotify viral 50 india trending songs 2025',
        'spotify hot hits hindi top chartbusters',
        'spotify todays top hits global pop audio',
        'spotify desi hip hop rapcaviar india songs',
        'spotify indie india chill acoustic playlist',
        'spotify top bollywood romantic hits audio',
      ],
      'Viral 50': [
        'viral 50 india trending instagram songs 2025',
        'most streamed songs india trending hits',
        'viral punjabi hindi reel songs full audio',
      ],
      'Top Hits': [
        'todays top hits global pop songs 2025',
        'hot hits hindi bollywood chartbusters',
        'billboard top 50 latest pop hits audio',
      ],
      'Desi Hip-Hop': [
        'divine raftaar krsna seedhe maut desi hip hop',
        'indian rap hip hop top hits audio',
        'hanumankind king mc stan badshah rap hits',
      ],
      'Chill Vibes': [
        'hindi chill acoustic coffee shop playlist',
        'late night drive chill pop lofi songs',
        'english chill aesthetic vibes songs audio',
      ],
      Podcasts: [
        'top hindi podcast full episode india',
        'science tech business comedy podcast india full',
        'joe rogan raj shamani ranveer show podcast',
      ],
    },
    jiosaavn: {
      All: [
        'jiosaavn top bollywood superhit songs 2025',
        'latest hindi movie jukebox full album songs',
        'superhit bollywood romantic evergreen jukebox',
        'punjabi bhojpuri haryanvi superhit songs india',
        '90s bollywood gold kumar sanu udit narayan hits',
      ],
      '90s Gold': [
        '90s bollywood gold kumar sanu alka yagnik',
        'udit narayan sonu nigam 90s superhit songs',
        'evergreen 90s hindi film melodies audio',
      ],
      Bhojpuri: [
        'bhojpuri superhit latest trending songs',
        'pawan singh khesari lal yadav hit bhojpuri songs',
        'bhojpuri romantic folk melody songs audio',
      ],
      Haryanvi: [
        'haryanvi superhit trending dj songs 2025',
        'sapna choudhary masoom sharma haryanvi hits',
        'latest haryanvi bass songs full audio',
      ],
      Bhakti: [
        'bhakti sagar hindi morning bhajan songs',
        'hanuman chalisa shiv tandav krishna bhajan',
        'gulshan kumar anuradha paudwal devotional bhajan',
      ],
    },
    gaana: {
      All: [
        'gaana top 50 hindi bollywood trending songs',
        'gaana originals hindi unplugged acoustic songs',
        'classic retro kishore kumar rafi lata hits',
        'best hindi ghazal jagjit singh pankaj udhas',
        'bollywood nonstop party dj mashup hits',
      ],
      'Top 50': [
        'top 50 bollywood hindi trending songs 2025',
        'most popular hindi film songs chartbusters',
      ],
      'Retro 90s': [
        'kishore kumar mohammed rafi lata mangeshkar classics',
        '80s 90s evergreen retro bollywood hits',
      ],
      Ghazal: [
        'jagjit singh best ghazals evergreen audio',
        'pankaj udhas mehdi hassan soulful ghazals',
        'ghulam ali chitra singh classic hindi urdu ghazal',
      ],
      Sufi: [
        'nusrat fateh ali khan rahat fateh ali sufi qawwali',
        'ar rahman kailash kher soulful sufi songs',
        'coke studio sufi fusion evergreen hits',
      ],
    },
    wynk: {
      All: [
        'wynk top 20 india trending chartbuster songs',
        'popular hindi caller tune romantic hit songs',
        'punjabi car bass beats latest hit songs',
        'bollywood workout energy high tempo songs',
      ],
      'Top 20': [
        'top 20 trending hindi punjabi songs india 2025',
        'latest viral movie chartbuster audio songs',
      ],
    },
    applemusic: {
      All: [
        'apple music top 100 india trending songs',
        'apple music global top 100 pop hits audio',
        'spatial audio 8d dolby atmos hindi english songs',
        'acoustic unplugged studio session songs india',
      ],
      'Top 100': [
        'top 100 india global trending hit songs 2025',
        'best new music release friday hits audio',
      ],
      'Spatial 3D': [
        '8d audio dolby atmos spatial bollywood songs',
        '3d surround sound headphones experience songs',
      ],
      Acoustic: [
        'unplugged acoustic studio session hindi songs',
        'mtv unplugged coke studio acoustic hits',
      ],
      'Global Pop': [
        'billboard global pop hits weeknd taylor dua lipa',
        'latest english pop rnb synthwave hits audio',
      ],
      Chill: [
        'ambient chill acoustic evening playlist audio',
        'soft melodic indie pop chill songs',
      ],
    },
  };

  // 7. Live YouTube Music & All-Platform Free Hubs (YT Music, Kuku FM, Spotify, JioSaavn, Gaana, Wynk, Apple Music!)
  app.get('/api/ytmusic/home', async (req, res) => {
    const mood =
      typeof req.query.mood === 'string' && req.query.mood.trim()
        ? req.query.mood.trim()
        : 'All';
    const source =
      typeof req.query.source === 'string' && req.query.source.trim()
        ? req.query.source.trim().toLowerCase()
        : 'ytmusic';
    const page = parsePageParam(req.query.page);
    const seed = parseSeedParam(req.query.seed);
    const bypassCache = req.query.refresh === '1';

    const cacheKey = `ytm_home_v4:${source}:${mood.toLowerCase()}:p${page}:s${seed}`;
    const cached = bypassCache ? null : getCached(cacheKey);
    if (cached && cached.length > 0) {
      res.json({ source, mood, page, hasMore: true, items: cached });
      return;
    }

    const platformMap = PLATFORM_MOOD_POOLS[source];
    const pool =
      platformMap?.[mood] ||
      YTMUSIC_MOOD_POOLS[mood] ||
      platformMap?.All || [
        `${mood} hit songs audio`,
        `${mood} latest songs india`,
        `${mood} superhits full song`,
        `${mood} trending music audio`,
      ];

    const q1 = pickRotatingQuery(pool, page * 2, seed);
    const q2 = pickRotatingQuery(pool, page * 2 + 1, seed + 5);
    const isAudiobookHub = source === 'kukufm' || mood === 'Podcasts';

    const [ytmPrimary, ytAudio1, ytAudio2] = await Promise.all([
      source === 'ytmusic' && mood === 'All' && page === 0 && seed === 0
        ? fetchYouTubeMusicBrowse('FEmusic_home', 'Quick Picks')
        : isAudiobookHub
          ? fetchLiveYouTubeVideos(q1, mood, 20, false)
          : fetchYouTubeMusicSearch(q1, mood, true),
      fetchLiveYouTubeVideos(isAudiobookHub ? `${q1} full` : `${q1} song`, mood, 20, false),
      fetchLiveYouTubeVideos(isAudiobookHub ? `${q2} hindi audio` : `${q2} audio song`, mood, 18, false),
    ]);

    const normalizedPrimary = ytmPrimary.map((item) => ({ ...item, kind: 'music' as const }));
    const normalizedYt1 = ytAudio1.map((item) => ({ ...item, kind: 'music' as const }));
    const normalizedYt2 = ytAudio2.map((item) => ({ ...item, kind: 'music' as const }));
    const merged = interleaveUnique([normalizedPrimary, normalizedYt1, normalizedYt2], 32);
    const items = seed > 0 ? shuffleWithSeed(merged, seed + page) : merged;

    if (items.length > 0) {
      setCached(cacheKey, items);
    }
    res.json({ source, mood, page, hasMore: true, items });
  });

  // 7B. Verified Instant-Play Indian & Global Radio FM Directory + Live RadioBrowser Integration
  interface RadioStationPayload {
    id: string;
    name: string;
    frequency: string;
    category: string;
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

  const CURATED_INDIAN_RADIO_STATIONS: RadioStationPayload[] = [
    // 1. HINDI MUSIC (Verified ultra-fast HTTPS MP3/AAC streams)
    {
      id: 'in-hindi-gold',
      name: 'Hindi Gold Radio',
      frequency: '98.3 FM',
      category: 'Hindi Music',
      language: 'Hindi',
      tagline: '24/7 Evergreen & Latest Bollywood Melodies',
      streamUrl: 'https://azuracast.vibesounds.in:8010/radio.mp3',
      backupStreamUrl: 'https://stream.zeno.fm/143d7gty24zuv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#F59E0B',
      accentTo: '#EC4899',
    },
    {
      id: 'in-hungama-dilse',
      name: 'Bollywood Dil Se HD',
      frequency: '93.5 FM',
      category: 'Hindi Music',
      language: 'Hindi',
      tagline: 'Non-Stop Romantic & Superhit Hindi Songs',
      streamUrl: 'https://stream.zeno.fm/143d7gty24zuv',
      backupStreamUrl: 'https://azuracast.vibesounds.in:8010/radio.mp3',
      bitrate: 128,
      country: 'India',
      accentFrom: '#EF4444',
      accentTo: '#F97316',
    },
    {
      id: 'in-bollywood-2010s',
      name: 'Bollywood 2010s & Now',
      frequency: '104.0 FM',
      category: 'Hindi Music',
      language: 'Hindi',
      tagline: 'Arijit, Pritam & Modern Bollywood Hits',
      streamUrl: 'https://drive.uber.radio/uber/bollywood2010s/icecast.audio',
      backupStreamUrl: 'https://stream.zeno.fm/a5h7vfret68uv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#06B6D4',
      accentTo: '#3B82F6',
    },
    {
      id: 'in-bollywood-purane',
      name: 'Bollywood Gaane Purane',
      frequency: '102.6 FM',
      category: 'Hindi Music',
      language: 'Hindi',
      tagline: 'Golden Retro Classics · Kishore, Rafi & Lata',
      streamUrl: 'https://stream.zeno.fm/6n6ewddtad0uv',
      backupStreamUrl: 'https://stream.zeno.fm/0ghtfp8ztm0uv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#D97706',
      accentTo: '#B45309',
    },
    {
      id: 'in-kishore-kumar',
      name: 'Kishore Kumar Forever',
      frequency: '100.1 FM',
      category: 'Hindi Music',
      language: 'Hindi',
      tagline: '24/7 Kishore Da Timeless Gems',
      streamUrl: 'https://stream.zeno.fm/0ghtfp8ztm0uv',
      backupStreamUrl: 'https://stream.zeno.fm/6n6ewddtad0uv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#8B5CF6',
      accentTo: '#6366F1',
    },
    {
      id: 'in-kumar-sanu',
      name: 'Kumar Sanu 90s Radio',
      frequency: '95.0 FM',
      category: 'Hindi Music',
      language: 'Hindi',
      tagline: '90s Melody King Romantic Hits',
      streamUrl: 'https://stream.zeno.fm/shxt7qxapy8uv',
      backupStreamUrl: 'https://www.desizoneradio.com/relay3',
      bitrate: 128,
      country: 'India',
      accentFrom: '#EC4899',
      accentTo: '#8B5CF6',
    },
    {
      id: 'in-lata-hits',
      name: 'Hits of Lata Mangeshkar',
      frequency: '91.9 FM',
      category: 'Hindi Music',
      language: 'Hindi',
      tagline: 'Nightingale of India Classic Melodies',
      streamUrl: 'https://stream.zeno.fm/g95zm67prfhvv',
      backupStreamUrl: 'https://stream.zeno.fm/btrks671ynhvv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#F43F5E',
      accentTo: '#FB7185',
    },
    {
      id: 'in-nostalgic-90s',
      name: 'Nostalgic Bollywood 90s',
      frequency: '96.7 FM',
      category: 'Hindi Music',
      language: 'Hindi',
      tagline: 'Pure 90s Bollywood Evergreen Collection',
      streamUrl: 'https://www.desizoneradio.com/relay3',
      backupStreamUrl: 'https://stream.zeno.fm/143d7gty24zuv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#10B981',
      accentTo: '#06B6D4',
    },

    // 2. MUSIC FM (Top Indian FM Broadcast Stations)
    {
      id: 'in-big-927',
      name: 'BIG 92.7 FM India',
      frequency: '92.7 FM',
      category: 'Music FM',
      language: 'Hindi',
      tagline: 'Dhun Badal Ke Toh Dekho · Classic & New FM',
      streamUrl: 'https://stream.zeno.fm/dbstwo3dvhhtv',
      backupStreamUrl: 'https://azuracast.vibesounds.in:8010/radio.mp3',
      bitrate: 128,
      country: 'India',
      accentFrom: '#2563EB',
      accentTo: '#06B6D4',
    },
    {
      id: 'in-filmy-mirchi',
      name: 'Filmy Mirchi FM',
      frequency: '98.3 FM',
      category: 'Music FM',
      language: 'Hindi',
      tagline: 'Mirchi Sunnewale Always Khush · Bollywood FM',
      streamUrl: 'https://stream.zeno.fm/6n6ewddtad0uv',
      backupStreamUrl: 'https://stream.zeno.fm/a5h7vfret68uv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#DC2626',
      accentTo: '#F59E0B',
    },
    {
      id: 'in-free-fm-100',
      name: 'Free FM Top 100 India',
      frequency: '101.3 FM',
      category: 'Music FM',
      language: 'Hindi · English',
      tagline: 'India Top 40 & Chartbusters Non-Stop FM',
      streamUrl: 'https://stream.zeno.fm/a5h7vfret68uv',
      backupStreamUrl: 'https://stream.zeno.fm/dbstwo3dvhhtv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#0EA5E9',
      accentTo: '#6366F1',
    },
    {
      id: 'in-radio-hotstar',
      name: 'Radio Hotstar Love FM',
      frequency: '104.8 FM',
      category: 'Music FM',
      language: 'Hindi',
      tagline: '90s & 2000s Romantic Love FM',
      streamUrl: 'https://leo.streamerr.co/8004/stream',
      backupStreamUrl: 'https://stream.zeno.fm/143d7gty24zuv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#E11D48',
      accentTo: '#9333EA',
    },
    {
      id: 'in-diverse-fm',
      name: 'Diverse Desi FM',
      frequency: '102.8 FM',
      category: 'Music FM',
      language: 'Hindi',
      tagline: 'Desi Beats, Bollywood & Live Radio Shows',
      streamUrl: 'https://carol.epichosts.co.uk:8570/;',
      backupStreamUrl: 'https://stream.zeno.fm/dbstwo3dvhhtv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#14B8A6',
      accentTo: '#3B82F6',
    },

    // 3. REMIX (DJ Club, Bass & Mashup FM)
    {
      id: 'in-club-remix',
      name: 'MY CLUB REMIX FM',
      frequency: '107.2 FM',
      category: 'Remix',
      language: 'Hindi · Punjabi',
      tagline: 'Non-Stop Bollywood DJ Club & Deep Bass Remix',
      streamUrl: 'https://stream.zeno.fm/u7eee0hyzp8uv',
      backupStreamUrl: 'https://stream.zeno.fm/84h97t3ewg0uv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#A855F7',
      accentTo: '#EC4899',
    },
    {
      id: 'in-my-radio-dj',
      name: 'MY RADIO DJ India',
      frequency: '106.4 FM',
      category: 'Remix',
      language: 'Hindi',
      tagline: '24/7 Party Mashup, EDM & Bollywood Bass',
      streamUrl: 'https://stream.zeno.fm/84h97t3ewg0uv',
      backupStreamUrl: 'https://stream.zeno.fm/u7eee0hyzp8uv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#F97316',
      accentTo: '#E11D48',
    },
    {
      id: 'in-bolly-party-remix',
      name: 'Bollywood Party Beats',
      frequency: '105.6 FM',
      category: 'Remix',
      language: 'Hindi',
      tagline: 'High-Energy Dance Floor & Wedding Remixes',
      streamUrl: 'https://stream.zeno.fm/a5h7vfret68uv',
      backupStreamUrl: 'https://stream.zeno.fm/u7eee0hyzp8uv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#06B6D4',
      accentTo: '#8B5CF6',
    },

    // 4. BHAKTI (Devotional, Bhajan, Aarti, Mantra)
    {
      id: 'in-bhakti-sangeet',
      name: 'Classic Bhakti Sangeet',
      frequency: '108.0 FM',
      category: 'Bhakti',
      language: 'Hindi',
      tagline: 'Peaceful Morning Bhajans, Aarti & Mantras',
      streamUrl: 'https://stream.zeno.fm/epylmeu4zf7vv',
      backupStreamUrl: 'https://stream.zeno.fm/syu0rdutvxhvv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#F59E0B',
      accentTo: '#EA580C',
    },
    {
      id: 'in-bhakti-sagar',
      name: 'Bhakti Sagar Durga Maa',
      frequency: '108.2 FM',
      category: 'Bhakti',
      language: 'Hindi',
      tagline: 'Mata Rani Bhajans, Chalisa & Devotional Hits',
      streamUrl: 'https://stream.zeno.fm/syu0rdutvxhvv',
      backupStreamUrl: 'https://stream.zeno.fm/epylmeu4zf7vv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#EA580C',
      accentTo: '#DC2626',
    },
    {
      id: 'in-bhaktisudha',
      name: 'Bhaktisudha Live Radio',
      frequency: '108.5 FM',
      category: 'Bhakti',
      language: 'Hindi · Sanskrit',
      tagline: '24/7 Krishna, Ram, Shiv Bhajan & Kirtan',
      streamUrl: 'https://n0a.radiojar.com/cfqyfcspcv8uv',
      backupStreamUrl: 'https://stream.zeno.fm/epylmeu4zf7vv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#D97706',
      accentTo: '#F59E0B',
    },
    {
      id: 'in-bhakti-hanuman',
      name: 'Bhakti World Hanuman',
      frequency: '108.8 FM',
      category: 'Bhakti',
      language: 'Hindi',
      tagline: 'Hanuman Chalisa, Sundarkand & Ram Bhajan',
      streamUrl: 'http://2bhanuman.out.airtime.pro:8000/2bhanuman_a',
      backupStreamUrl: 'https://stream.zeno.fm/epylmeu4zf7vv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#F97316',
      accentTo: '#B45309',
    },

    // 5. GHAZAL (Soulful Hindi & Urdu Ghazals)
    {
      id: 'in-radio-ghazal',
      name: 'Radio Ghazal Classic',
      frequency: '99.1 FM',
      category: 'Ghazal',
      language: 'Hindi · Urdu',
      tagline: 'Jagjit Singh, Mehdi Hassan & Pankaj Udhas 24/7',
      streamUrl: 'https://radioghazal.com/live.mp3',
      backupStreamUrl: 'https://stream.zeno.fm/btrks671ynhvv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#7C3AED',
      accentTo: '#4F46E5',
    },
    {
      id: 'in-60s-ghazal-forever',
      name: 'Mehfil-e-Ghazal & Classics',
      frequency: '97.4 FM',
      category: 'Ghazal',
      language: 'Hindi · Urdu',
      tagline: 'Timeless Evening Ghazals & Poetic Melodies',
      streamUrl: 'https://stream.zeno.fm/btrks671ynhvv',
      backupStreamUrl: 'https://radioghazal.com/live.mp3',
      bitrate: 128,
      country: 'India',
      accentFrom: '#6D28D9',
      accentTo: '#DB2777',
    },

    // 6. NEWS & SPORTS (Live Hindi/India News & Sports Talk)
    {
      id: 'in-news-hindi',
      name: 'News Radio Hindi 24×7',
      frequency: '100.7 FM',
      category: 'News & Sports',
      language: 'Hindi',
      tagline: 'Live Breaking News, India & Cricket Updates',
      streamUrl: 'https://a1.asurahosting.com/listen/news_radio_hindi/radio.mp3',
      backupStreamUrl: 'https://a2.asurahosting.com:8160/radio.mp3',
      bitrate: 128,
      country: 'India',
      accentFrom: '#DC2626',
      accentTo: '#1D4ED8',
    },
    {
      id: 'in-news-india',
      name: 'News Radio India Live',
      frequency: '102.0 FM',
      category: 'News & Sports',
      language: 'Hindi · English',
      tagline: 'National Headlines, Sports & Market Briefings',
      streamUrl: 'https://a2.asurahosting.com:8160/radio.mp3',
      backupStreamUrl: 'https://a1.asurahosting.com/listen/news_radio_hindi/radio.mp3',
      bitrate: 128,
      country: 'India',
      accentFrom: '#1E40AF',
      accentTo: '#0EA5E9',
    },
    {
      id: 'in-bbc-world',
      name: 'BBC World News & Sports',
      frequency: '103.2 FM',
      category: 'News & Sports',
      language: 'English',
      tagline: 'Global News, Cricket & Live Sports Radio',
      streamUrl: 'https://stream.live.vc.bbcmedia.co.uk/bbc_world_service',
      backupStreamUrl: 'https://a2.asurahosting.com:8160/radio.mp3',
      bitrate: 128,
      country: 'International',
      accentFrom: '#B91C1C',
      accentTo: '#0F172A',
    },

    // 7. BHOJPURI (Regional Priority #1 — as requested!)
    {
      id: 'in-bhojpuri-hits',
      name: 'Bhojpuri Superhits FM',
      frequency: '92.8 FM',
      category: 'Bhojpuri',
      language: 'Bhojpuri',
      tagline: 'Non-Stop Bhojpuri Hits, Folk & DJ Beats',
      streamUrl: 'https://stream.zeno.fm/yz0ncx9gha0uv',
      backupStreamUrl: 'https://stream.zeno.fm/zqyhigwwo5mvv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#F59E0B',
      accentTo: '#EF4444',
    },
    {
      id: 'in-sneh-bhojpuri',
      name: 'Sneh Bhojpuri Radio',
      frequency: '94.6 FM',
      category: 'Bhojpuri',
      language: 'Bhojpuri',
      tagline: 'Purvanchal & Bihar Sweet Bhojpuri Melodies',
      streamUrl: 'https://stream.zeno.fm/zqyhigwwo5mvv',
      backupStreamUrl: 'https://stream.zeno.fm/yz0ncx9gha0uv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#EA580C',
      accentTo: '#EC4899',
    },
    {
      id: 'in-bhojpuriya-fm',
      name: 'Bhojpuriya FM 92.8',
      frequency: '92.8 FM',
      category: 'Bhojpuri',
      language: 'Bhojpuri',
      tagline: '24/7 Bhojpuri Lokgeet & Trending Chartbusters',
      streamUrl: 'https://www.hamropatro.com/api/radio/stream/64',
      backupStreamUrl: 'https://stream.zeno.fm/yz0ncx9gha0uv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#D97706',
      accentTo: '#E11D48',
    },

    // 8. HARYANVI (Regional Priority #2 — Hindi-adjacent first!)
    {
      id: 'in-radio-haryanvi',
      name: 'Radio Haryanvi Desi FM',
      frequency: '94.3 FM',
      category: 'Haryanvi',
      language: 'Haryanvi',
      tagline: 'Desi Haryanvi Beats, Ragni & Superhit Songs',
      streamUrl: 'http://weareharyanvi.com:8000/listen',
      backupStreamUrl: 'https://stream.zeno.fm/t2ekq8zsgtzuv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#16A34A',
      accentTo: '#0EA5E9',
    },
    {
      id: 'in-haryanvi-north-dj',
      name: 'North India Haryanvi & Desi DJ',
      frequency: '96.1 FM',
      category: 'Haryanvi',
      language: 'Haryanvi · Hindi',
      tagline: 'High-Bass Haryanvi & North Desi Party Mix',
      streamUrl: 'https://stream.zeno.fm/84h97t3ewg0uv',
      backupStreamUrl: 'http://weareharyanvi.com:8000/listen',
      bitrate: 128,
      country: 'India',
      accentFrom: '#059669',
      accentTo: '#2563EB',
    },

    // 9. REGIONAL (Punjabi, Rajasthani, Marathi, Bengali, Tamil, Telugu)
    {
      id: 'in-punjabi-mohabbat',
      name: 'Mohabbat Radio Punjabi',
      frequency: '91.1 FM',
      category: 'Regional',
      language: 'Punjabi',
      tagline: 'Latest Punjabi Hits, Bhangra & Romantic Beats',
      streamUrl: 'https://stream.zeno.fm/t2ekq8zsgtzuv',
      backupStreamUrl: 'https://stream.zeno.fm/4pd041xv1a0uv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#F59E0B',
      accentTo: '#10B981',
    },
    {
      id: 'in-punjabi-risham',
      name: 'Radio Risham Punjabi',
      frequency: '95.8 FM',
      category: 'Regional',
      language: 'Punjabi',
      tagline: '24/7 Punjabi Virsa & Diljit / Karan Hits',
      streamUrl: 'https://stream.zeno.fm/4pd041xv1a0uv',
      backupStreamUrl: 'https://bolpunjabi-ekamsoftware.radioca.st/stream',
      bitrate: 128,
      country: 'India',
      accentFrom: '#10B981',
      accentTo: '#0284C7',
    },
    {
      id: 'in-bol-punjabi',
      name: 'Bol Punjabi FM Live',
      frequency: '97.9 FM',
      category: 'Regional',
      language: 'Punjabi',
      tagline: 'Nonstop Punjabi Car Bass & Folk Hits',
      streamUrl: 'https://bolpunjabi-ekamsoftware.radioca.st/stream',
      backupStreamUrl: 'https://stream.zeno.fm/t2ekq8zsgtzuv',
      bitrate: 128,
      country: 'India',
      accentFrom: '#0EA5E9',
      accentTo: '#7C3AED',
    },

    // 10. ENGLISH (International Pop, Chill, Hits & Jazz)
    {
      id: 'en-groove-salad',
      name: 'SomaFM Groove Salad',
      frequency: '101.5 FM',
      category: 'English',
      language: 'English',
      tagline: 'Ambient Chillout & Downtempo Beats 24/7',
      streamUrl: 'https://ice1.somafm.com/groovesalad-128-mp3',
      backupStreamUrl: 'https://ice1.somafm.com/indiepop-128-mp3',
      bitrate: 128,
      country: 'Global',
      accentFrom: '#06B6D4',
      accentTo: '#6366F1',
    },
    {
      id: 'en-indie-pop',
      name: 'SomaFM Indie Pop Rocks',
      frequency: '103.7 FM',
      category: 'English',
      language: 'English',
      tagline: 'Global Indie Pop & Modern Hits Non-Stop',
      streamUrl: 'https://ice1.somafm.com/indiepop-128-mp3',
      backupStreamUrl: 'https://ice1.somafm.com/groovesalad-128-mp3',
      bitrate: 128,
      country: 'Global',
      accentFrom: '#EC4899',
      accentTo: '#6366F1',
    },
    {
      id: 'en-bbc-world-en',
      name: 'BBC World Service Live',
      frequency: '99.5 FM',
      category: 'English',
      language: 'English',
      tagline: 'International English Radio · News & Culture',
      streamUrl: 'https://stream.live.vc.bbcmedia.co.uk/bbc_world_service',
      backupStreamUrl: 'https://ice1.somafm.com/groovesalad-128-mp3',
      bitrate: 128,
      country: 'UK',
      accentFrom: '#2563EB',
      accentTo: '#0F172A',
    },
  ];

  const radioDirectoryCache = new Map<string, CacheEntry<RadioStationPayload[]>>();

  function classifyLiveRadioCategory(name: string, tags: string, language: string): string {
    const text = `${name} ${tags} ${language}`.toLowerCase();
    if (/bhojpuri|bihari|purvanchal/.test(text)) return 'Bhojpuri';
    if (/haryanvi|haryana|ragni/.test(text)) return 'Haryanvi';
    if (/bhakti|bhajan|devotional|hanuman|krishna|shiv|durga|gurbani|kirtan|spiritual/.test(text))
      return 'Bhakti';
    if (/ghazal|gazal|sufi|qawwali|mehfil/.test(text)) return 'Ghazal';
    if (/remix|club|dj|edm|mashup|party|dance/.test(text)) return 'Remix';
    if (/news|sport|cricket|akashvani|samachar|bbc|talk/.test(text)) return 'News & Sports';
    if (/punjabi|marathi|gujarati|bengali|tamil|telugu|kannada|malayalam|rajasthani/.test(text))
      return 'Regional';
    if (/english|pop|rock|jazz|chill|lofi|global/.test(text) && !/hindi|bollywood/.test(text))
      return 'English';
    if (/\bfm\b|mirchi|red fm|big|fever|city|hungama/.test(text)) return 'Music FM';
    return 'Hindi Music';
  }

  function isPrivateOrLocalIp(ip: string): boolean {
    if (net.isIPv4(ip)) {
      const parts = ip.split('.').map(Number);
      if (parts.length !== 4) return true;
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a >= 224) return true;
      return false;
    }
    if (net.isIPv6(ip)) {
      const lower = ip.toLowerCase();
      if (
        lower === '::1' ||
        lower === '::' ||
        lower.startsWith('fc') ||
        lower.startsWith('fd') ||
        lower.startsWith('fe80') ||
        lower.startsWith('::ffff:127.') ||
        lower.startsWith('::ffff:10.') ||
        lower.startsWith('::ffff:192.168.') ||
        lower.startsWith('::ffff:169.254.')
      ) {
        return true;
      }
      return false;
    }
    return true;
  }

  app.get('/api/radio/stations', async (req, res) => {
    const category =
      typeof req.query.category === 'string' && req.query.category.trim()
        ? req.query.category.trim()
        : 'Hindi Music';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const cacheKey = `radio_v1:${category.toLowerCase()}:${q.toLowerCase()}`;

    const cached = radioDirectoryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ category, items: cached.data });
      return;
    }

    const curatedMatches = CURATED_INDIAN_RADIO_STATIONS.filter((st) => {
      if (q) {
        const needle = q.toLowerCase();
        return (
          st.name.toLowerCase().includes(needle) ||
          st.category.toLowerCase().includes(needle) ||
          st.language.toLowerCase().includes(needle) ||
          st.tagline.toLowerCase().includes(needle)
        );
      }
      if (category === 'All') return true;
      return st.category.toLowerCase() === category.toLowerCase();
    });

    // Supplement with live healthy MP3/AAC stations from Radio-Browser API
    const liveExtras: RadioStationPayload[] = [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      let apiUrl =
        'https://de1.api.radio-browser.info/json/stations/bycountrycodeexact/IN?limit=35&order=clickcount&reverse=true&hidebroken=true';
      if (q) {
        apiUrl = `https://de1.api.radio-browser.info/json/stations/search?name=${encodeURIComponent(q)}&limit=25&order=clickcount&reverse=true&hidebroken=true`;
      } else if (category === 'Bhojpuri') {
        apiUrl =
          'https://de1.api.radio-browser.info/json/stations/search?name=bhojpuri&limit=15&order=clickcount&reverse=true&hidebroken=true';
      } else if (category === 'Haryanvi') {
        apiUrl =
          'https://de1.api.radio-browser.info/json/stations/search?name=haryanvi&limit=15&order=clickcount&reverse=true&hidebroken=true';
      } else if (category === 'Bhakti') {
        apiUrl =
          'https://de1.api.radio-browser.info/json/stations/search?name=bhakti&limit=20&order=clickcount&reverse=true&hidebroken=true';
      } else if (category === 'Ghazal') {
        apiUrl =
          'https://de1.api.radio-browser.info/json/stations/search?name=ghazal&limit=15&order=clickcount&reverse=true&hidebroken=true';
      } else if (category === 'Remix') {
        apiUrl =
          'https://de1.api.radio-browser.info/json/stations/search?countrycode=IN&tag=remix&limit=15&order=clickcount&reverse=true&hidebroken=true';
      } else if (category === 'News & Sports') {
        apiUrl =
          'https://de1.api.radio-browser.info/json/stations/search?countrycode=IN&tag=news&limit=15&order=clickcount&reverse=true&hidebroken=true';
      } else if (category === 'Regional') {
        apiUrl =
          'https://de1.api.radio-browser.info/json/stations/search?name=punjabi&limit=20&order=clickcount&reverse=true&hidebroken=true';
      } else if (category === 'English') {
        apiUrl =
          'https://de1.api.radio-browser.info/json/stations/search?language=english&tag=pop&limit=18&order=clickcount&reverse=true&hidebroken=true';
      }

      const rbRes = await fetch(apiUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'PremiumPlusRadio/1.0' },
      });
      if (rbRes.ok) {
        const rows = (await rbRes.json()) as Array<{
          stationuuid?: string;
          name?: string;
          url_resolved?: string;
          favicon?: string;
          tags?: string;
          language?: string;
          country?: string;
          bitrate?: number;
          hls?: number;
          lastcheckok?: number;
        }>;
        const accents: Array<[string, string]> = [
          ['#06B6D4', '#3B82F6'],
          ['#F59E0B', '#EC4899'],
          ['#8B5CF6', '#EC4899'],
          ['#10B981', '#0EA5E9'],
          ['#EF4444', '#F97316'],
        ];
        let idx = 0;
        for (const row of rows) {
          const url = (row.url_resolved || '').trim();
          const name = (row.name || '').trim();
          if (!url || !name || row.hls === 1 || /\.m3u8(\?|$)/i.test(url)) continue;
          if (!/^https?:\/\//i.test(url)) continue;
          const inferredCat = q
            ? classifyLiveRadioCategory(name, row.tags || '', row.language || '')
            : category === 'All'
              ? classifyLiveRadioCategory(name, row.tags || '', row.language || '')
              : category;
          const freq = (88.3 + ((idx * 1.4 + name.length * 0.3) % 19.5)).toFixed(1);
          const [accentFrom, accentTo] = accents[idx % accents.length];
          idx++;
          liveExtras.push({
            id: `rb-${row.stationuuid || idx}`,
            name: name.slice(0, 48),
            frequency: `${freq} FM`,
            category: inferredCat,
            language: (row.language || 'Hindi').split(',')[0]?.trim() || 'Hindi',
            tagline: (row.tags || `${inferredCat} Live Stream`)
              .split(',')
              .slice(0, 3)
              .map((t) => t.trim())
              .filter(Boolean)
              .join(' · '),
            streamUrl: url,
            backupStreamUrl: 'https://azuracast.vibesounds.in:8010/radio.mp3',
            favicon: row.favicon && /^https:\/\//i.test(row.favicon) ? row.favicon : undefined,
            bitrate: row.bitrate || 128,
            country: row.country || 'India',
            accentFrom,
            accentTo,
          });
        }
      }
    } catch {
      // Curated verified streams remain instantly available
    } finally {
      clearTimeout(timer);
    }

    // Deduplicate by normalized URL and station name
    const seenUrl = new Set<string>();
    const seenName = new Set<string>();
    const merged: RadioStationPayload[] = [];
    for (const st of [...curatedMatches, ...liveExtras]) {
      const normUrl = st.streamUrl.split('?')[0].toLowerCase();
      const normName = st.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (seenUrl.has(normUrl) || seenName.has(normName)) continue;
      seenUrl.add(normUrl);
      seenName.add(normName);
      merged.push(st);
      if (merged.length >= 36) break;
    }

    radioDirectoryCache.set(cacheKey, {
      expiresAt: Date.now() + 5 * 60 * 1000,
      data: merged,
    });

    res.json({ category, items: merged });
  });

  // 7C. SSRF-Safe Instant Radio Audio Stream Proxy (Solves HTTP-on-HTTPS & CORS for Live Web Audio EQ!)
  app.get('/api/radio/stream', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 600) {
      res.status(400).json({ error: 'Stream URL required' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid stream URL' });
      return;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      res.status(400).json({ error: 'Unsupported protocol' });
      return;
    }

    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      res.status(403).json({ error: 'Blocked host' });
      return;
    }

    try {
      const records = await dns.promises.lookup(hostname, { all: true });
      if (!records.length || records.some((r) => isPrivateOrLocalIp(r.address))) {
        res.status(403).json({ error: 'Blocked destination IP' });
        return;
      }
    } catch {
      res.status(502).json({ error: 'Unable to resolve stream host' });
      return;
    }

    const controller = new AbortController();
    const connectTimer = setTimeout(() => controller.abort(), 9000);
    req.on('close', () => {
      clearTimeout(connectTimer);
      controller.abort();
    });

    try {
      const upstream = await fetch(parsed.toString(), {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'PremiumPlusRadio/1.0 (Mozilla/5.0)',
          Accept: 'audio/mpeg, audio/aac, audio/ogg, audio/*, */*;q=0.5',
          'Icy-MetaData': '0',
        },
      });
      clearTimeout(connectTimer);

      if (!upstream.ok || !upstream.body) {
        res.status(502).json({ error: 'Upstream radio stream unavailable' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      if (/text\/html/i.test(contentType)) {
        res.status(502).json({ error: 'Not a valid audio stream' });
        return;
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as import('stream/web').ReadableStream
      );
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch {
      clearTimeout(connectTimer);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Radio stream connection failed' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // 8. Live YouTube Music Search (Fast Parallel Songs + Reliable Audio Stream)
  app.get('/api/ytmusic/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const page = parsePageParam(req.query.page);
    const bypassCache = req.query.refresh === '1';
    if (!q || q.length > 160) {
      res.status(400).json({ error: 'Search query is required', items: [] });
      return;
    }

    const cacheKey = `ytm_search_v5:${q.toLowerCase()}:p${page}`;
    const cached = bypassCache ? null : getCached(cacheKey);
    if (cached && cached.length > 0) {
      res.json({ query: q, page, hasMore: true, items: cached });
      return;
    }

    const merged: MediaItemPayload[] = [];
    const seen = new Set<string>();
    const appendUnique = (list: MediaItemPayload[]) => {
      for (const item of list) {
        if (item.id && !seen.has(item.id)) {
          seen.add(item.id);
          merged.push({ ...item, kind: 'music' });
        }
      }
    };

    const mod1 = page === 0 ? '' : PAGE_QUERY_MODIFIERS[(page * 2) % PAGE_QUERY_MODIFIERS.length];
    const mod2 = PAGE_QUERY_MODIFIERS[(page * 2 + 1) % PAGE_QUERY_MODIFIERS.length];
    const q1 = mod1 ? `${q} ${mod1}` : q;
    const q2 = mod2 ? `${q} ${mod2}` : `${q} full song`;

    const [ytmSongs, ytSongsPrimary, ytSongsExtra] = await Promise.all([
      fetchYouTubeMusicSearch(q1, q, true),
      fetchLiveYouTubeVideos(`${q1} song`, q, 22, false),
      page > 0 ? fetchLiveYouTubeVideos(`${q2} audio`, q, 16, false) : Promise.resolve([]),
    ]);
    appendUnique(ytmSongs);
    appendUnique(ytSongsPrimary);
    appendUnique(ytSongsExtra);

    const finalItems = merged.slice(0, 32);
    if (finalItems.length > 0) {
      setCached(cacheKey, finalItems);
    }
    res.json({ query: q, page, hasMore: true, items: finalItems });
  });

  // 9. Lookup title & channel for any pasted YouTube / YouTube Music URL via oEmbed
  app.get('/api/youtube/oembed', async (req, res) => {
    const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(id)) {
      res.status(400).json({ error: 'Invalid YouTube video ID' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const target = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`;
      const response = await fetch(target, { signal: controller.signal });
      if (!response.ok) {
        res.status(404).json({ error: 'Video metadata not found' });
        return;
      }
      const data = (await response.json()) as { title?: string; author_name?: string };
      res.json({
        id,
        title: data.title || 'YouTube Video',
        channel: data.author_name || 'YouTube Creator',
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      });
    } catch {
      res.json({
        id,
        title: `YouTube Video (${id})`,
        channel: 'YouTube',
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use((req, res, next) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      if (req.path === '/' || req.path === '/index.html') {
        vite.moduleGraph.invalidateAll();
      }
      next();
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
