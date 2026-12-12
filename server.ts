import express from 'express';
import path from 'path';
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
  const timer = setTimeout(() => controller.abort(), 8000);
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
  const timer = setTimeout(() => controller.abort(), 8000);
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
    const parsed = parseYouTubeMusicData(data, category, 30);
    if (parsed.length === 0 && songsOnly) {
      return fetchYouTubeMusicSearch(query, category, false);
    }
    return parsed;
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

const YOUTUBE_CATEGORY_QUERIES: Record<string, { query: string; liveOnly?: boolean }> = {
  'For You': { query: 'trending top quality videos india 4k' },
  '4K Cinema': { query: '4k 60fps hdr ultra hd cinematic video' },
  Live: { query: 'live tv news music sports india 24/7', liveOnly: true },
  'Movies & Trailers': { query: 'official movie trailer 4k india' },
  'Cricket & Sports': { query: 'cricket highlights match latest' },
  Gaming: { query: 'pc gaming gameplay 4k 60fps' },
  'Tech & Mobile': { query: 'latest smartphone tech review india' },
  Podcasts: { query: 'hindi podcast latest episode full' },
  Coding: { query: 'programming coding tutorial full' },
  'Science & Space': { query: 'space science documentary 4k hindi english' },
};

const LIVE_TOPIC_QUERIES: Record<string, string> = {
  'All Live': 'live news music sports india 24/7',
  'News India': 'india hindi news live channel tv',
  '24/7 Music': 'hindi bollywood lofi music radio 24/7 live',
  'Sports & Cricket': 'cricket football sports live match stream',
  '4K Space & Earth': 'earth from space nasa 4k nature live cam',
  'Gaming Live': 'bgmi gta valorant gaming live stream india',
};

const YTMUSIC_MOOD_QUERIES: Record<string, string> = {
  Bollywood: 'latest bollywood hit songs',
  Punjabi: 'latest punjabi hit songs',
  Romance: 'hindi romantic songs arijit singh',
  Party: 'bollywood party dance hits',
  'Lo-Fi': 'lofi hindi chill beats',
  Workout: 'high energy workout gym songs',
  English: 'top english pop hits',
  Indie: 'indian indie acoustic songs',
};

async function startServer() {
  const app = express();
  app.use(express.json());

  // 0. Personalized YouTube-Style Algorithm Feed (strictly based on user's top watched subjects & channels)
  app.get('/api/youtube/recommended', async (req, res) => {
    const rawQueries = typeof req.query.queries === 'string' ? req.query.queries.trim() : '';
    const topicList = rawQueries
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .slice(0, 4);

    if (topicList.length === 0) {
      const fallbackKey = 'yt_feed:for you:';
      const cached = getCached(fallbackKey);
      if (cached) {
        res.json({ personalized: false, items: cached });
        return;
      }
      const items = await fetchLiveYouTubeVideos(YOUTUBE_CATEGORY_QUERIES['For You'].query, 'For You', 24);
      setCached(fallbackKey, items);
      res.json({ personalized: false, items });
      return;
    }

    const cacheKey = `yt_rec:${topicList.map((t) => t.toLowerCase()).join('|')}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ personalized: true, topics: topicList, items: cached });
      return;
    }

    const perTopicLimit = Math.max(8, Math.ceil(28 / topicList.length));
    const batches = await Promise.all(
      topicList.map((topic) => fetchLiveYouTubeVideos(topic, topic, perTopicLimit, false))
    );

    // Interleave results round-robin across user's top watched subjects (real YouTube Home mix style)
    const merged: MediaItemPayload[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(...batches.map((b) => b.length), 0);
    for (let i = 0; i < maxLen && merged.length < 28; i++) {
      for (const batch of batches) {
        const item = batch[i];
        if (item && !seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
          if (merged.length >= 28) break;
        }
      }
    }

    setCached(cacheKey, merged);
    res.json({ personalized: true, topics: topicList, items: merged });
  });

  // 1. Live YouTube Home, 4K Cinema & Real LIVE Channels Feed (zero Shorts, zero ads)
  app.get('/api/youtube/feed', async (req, res) => {
    const category =
      typeof req.query.category === 'string' && req.query.category.trim()
        ? req.query.category.trim()
        : 'For You';
    const liveTopic =
      typeof req.query.liveTopic === 'string' && req.query.liveTopic.trim()
        ? req.query.liveTopic.trim()
        : 'All Live';

    const cacheKey = `yt_feed:${category.toLowerCase()}:${category === 'Live' ? liveTopic.toLowerCase() : ''}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ category, items: cached });
      return;
    }

    if (category === 'Live') {
      const q = LIVE_TOPIC_QUERIES[liveTopic] || `${liveTopic} live stream`;
      const items = await fetchLiveYouTubeVideos(q, `Live · ${liveTopic}`, 24, true);
      setCached(cacheKey, items);
      res.json({ category, liveTopic, items });
      return;
    }

    const config = YOUTUBE_CATEGORY_QUERIES[category] || { query: `${category} latest video` };
    const items = await fetchLiveYouTubeVideos(
      config.query,
      category,
      24,
      Boolean(config.liveOnly)
    );
    setCached(cacheKey, items);
    res.json({ category, items });
  });

  // 2. Live YouTube Search Proxy
  app.get('/api/youtube/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const liveOnly = req.query.live === '1';
    if (!q || q.length > 160) {
      res.status(400).json({ error: 'Search query is required', items: [] });
      return;
    }

    const cacheKey = `yt_search:${q.toLowerCase()}:${liveOnly ? 'live' : 'all'}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ query: q, items: cached });
      return;
    }

    const items = await fetchLiveYouTubeVideos(q, q, 24, liveOnly);
    setCached(cacheKey, items);
    res.json({ query: q, items });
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
        JSON.stringify(['sponsor', 'selfpromo', 'intro', 'outro', 'interaction'])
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

  // 6. Auto-Fallback for label-restricted embeds (Error 101 / 150)
  app.get('/api/youtube/playable-fallback', async (req, res) => {
    const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
    const excludeId = typeof req.query.excludeId === 'string' ? req.query.excludeId.trim() : '';
    if (!title) {
      res.json({ id: null });
      return;
    }
    const cleanTitle = title.replace(/\(Official.*?\)|\[.*?\]|\|.*/gi, '').trim().slice(0, 80);
    const candidates = await fetchLiveYouTubeVideos(`${cleanTitle} lyrics audio`, 'Fallback', 10);
    const match = candidates.find((c) => c.id !== excludeId);
    res.json({ id: match?.id ?? null });
  });

  // 7. Live YouTube Music Home & Moods (Real music.youtube.com Innertube API)
  app.get('/api/ytmusic/home', async (req, res) => {
    const mood =
      typeof req.query.mood === 'string' && req.query.mood.trim()
        ? req.query.mood.trim()
        : 'All';
    const cacheKey = `ytm_home:${mood.toLowerCase()}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ mood, items: cached });
      return;
    }

    let items: MediaItemPayload[] = [];
    if (mood === 'All') {
      const [homeItems, chartItems] = await Promise.all([
        fetchYouTubeMusicBrowse('FEmusic_home', 'Quick Picks'),
        fetchYouTubeMusicSearch('top trending songs india', 'Top Charts', true),
      ]);
      const seen = new Set<string>();
      for (const item of [...homeItems, ...chartItems]) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          items.push(item);
        }
      }
    } else {
      const query = YTMUSIC_MOOD_QUERIES[mood] || `${mood} songs`;
      items = await fetchYouTubeMusicSearch(query, mood, true);
    }

    setCached(cacheKey, items);
    res.json({ mood, items });
  });

  // 8. Live YouTube Music Search (Real music.youtube.com Innertube API + 100% reliable YouTube audio fallback)
  app.get('/api/ytmusic/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 160) {
      res.status(400).json({ error: 'Search query is required', items: [] });
      return;
    }

    const cacheKey = `ytm_search_v2:${q.toLowerCase()}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ query: q, items: cached });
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

    const primarySongs = await fetchYouTubeMusicSearch(q, q, true);
    appendUnique(primarySongs);

    // If strict songs-only filter returned few results (e.g. regional bhajans, remix, Devanagari queries), broaden cleanly
    if (merged.length < 8) {
      const [broadYtm, ytAudioFallback] = await Promise.all([
        fetchYouTubeMusicSearch(q, q, false),
        fetchLiveYouTubeVideos(`${q} song audio`, q, 18, false),
      ]);
      appendUnique(broadYtm);
      appendUnique(ytAudioFallback);
    }

    const finalItems = merged.slice(0, 30);
    setCached(cacheKey, finalItems);
    res.json({ query: q, items: finalItems });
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
