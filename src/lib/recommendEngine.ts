import type { VideoItem } from '../data/videos';

export interface UserInterestProfile {
  /** Weighted subject/keyword affinity map (higher = user watches this subject most) */
  topicWeights: Record<string, number>;
  /** Weighted favorite channel affinity map */
  channelWeights: Record<string, number>;
  /** User-pinned preferred subjects */
  pinnedTopics: string[];
  /** Permanently blocked channels ("Not Interested") so zero junk from them appears */
  blockedChannels: string[];
  /** Permanently hidden individual video IDs */
  hiddenVideoIds: string[];
}

export const DEFAULT_INTEREST_PROFILE: UserInterestProfile = {
  topicWeights: {},
  channelWeights: {},
  pinnedTopics: [],
  blockedChannels: [],
  hiddenVideoIds: [],
};

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'your', 'about', 'what', 'when',
  'where', 'which', 'their', 'there', 'have', 'been', 'will', 'into', 'more', 'most',
  'very', 'just', 'like', 'best', 'official', 'video', 'full', 'song', 'songs', 'new',
  'latest', '2024', '2025', '2026', '2027', 'live', 'hindi', 'india', 'indian', 'hd',
  'uhd', '4k', '1080p', '60fps', 'hdr', 'audio', 'lyrics', 'trailer', 'episode', 'part',
  'watch', 'youtube', 'channel', 'feat', 'ft', 'vs', 'by', 'in', 'on', 'of', 'to', 'at',
  'ka', 'ki', 'ke', 'ko', 'se', 'me', 'mein', 'hai', 'hain', 'aur', 'par', 'kya', 'kaise',
]);

/** Extracts clean meaningful subject keywords from a video title or search query */
export function extractSubjectKeywords(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));

  return Array.from(new Set(cleaned)).slice(0, 6);
}

/** Records user watch or search interaction into their personal YouTube-style affinity profile */
export function recordInterestSignal(
  profile: UserInterestProfile,
  signal: {
    title?: string;
    channel?: string;
    category?: string;
    query?: string;
    weight?: number;
  }
): UserInterestProfile {
  const weight = signal.weight ?? 3;
  const nextTopics = { ...profile.topicWeights };
  const nextChannels = { ...profile.channelWeights };

  // Boost exact search query as a strong intent phrase
  if (signal.query) {
    const cleanQ = signal.query.trim().toLowerCase().slice(0, 48);
    if (cleanQ.length >= 2) {
      nextTopics[cleanQ] = (nextTopics[cleanQ] ?? 0) + weight * 2;
    }
    for (const kw of extractSubjectKeywords(cleanQ)) {
      nextTopics[kw] = (nextTopics[kw] ?? 0) + weight;
    }
  }

  // Boost subject keywords from watched video title
  if (signal.title) {
    for (const kw of extractSubjectKeywords(signal.title)) {
      nextTopics[kw] = (nextTopics[kw] ?? 0) + weight;
    }
  }

  // Boost category (except generic 'For You' / 'All')
  if (
    signal.category &&
    !['for you', 'all', 'live', 'fallback', 'youtube'].includes(signal.category.toLowerCase())
  ) {
    const catKey = signal.category.trim().toLowerCase();
    nextTopics[catKey] = (nextTopics[catKey] ?? 0) + Math.max(1, Math.round(weight * 0.8));
  }

  // Boost favorite creator / channel
  if (signal.channel && signal.channel.trim().length > 1) {
    const ch = signal.channel.trim();
    nextChannels[ch] = (nextChannels[ch] ?? 0) + weight * 1.5;
  }

  // Keep profile lean: top 40 topics & top 30 channels
  const trimmedTopics = Object.fromEntries(
    Object.entries(nextTopics)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
  );
  const trimmedChannels = Object.fromEntries(
    Object.entries(nextChannels)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
  );

  return {
    ...profile,
    topicWeights: trimmedTopics,
    channelWeights: trimmedChannels,
  };
}

/** Returns top user subjects to query YouTube specifically for what they actually watch */
export function getTopAffinityQueries(profile: UserInterestProfile, maxQueries = 4): string[] {
  const queries: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (q: string) => {
    const norm = q.trim().toLowerCase();
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    queries.push(q.trim());
  };

  // 1. User-pinned favorite subjects always get top priority
  for (const pinned of profile.pinnedTopics) {
    pushUnique(pinned);
    if (queries.length >= maxQueries) return queries;
  }

  // 2. Top watched channels
  const topChannels = Object.entries(profile.channelWeights)
    .filter(([ch]) => !profile.blockedChannels.includes(ch.toLowerCase()))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);
  for (const [ch] of topChannels) {
    pushUnique(ch);
    if (queries.length >= maxQueries) return queries;
  }

  // 3. Top watched subject topics
  const topTopics = Object.entries(profile.topicWeights)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  for (const [topic] of topTopics) {
    pushUnique(topic);
    if (queries.length >= maxQueries) return queries;
  }

  return queries;
}

/** Filters out blocked channels / hidden videos and ranks items strictly by user's watched subject affinity */
export function rankAndFilterVideos(
  items: VideoItem[],
  profile: UserInterestProfile
): VideoItem[] {
  const blockedSet = new Set(profile.blockedChannels.map((c) => c.toLowerCase()));
  const hiddenSet = new Set(profile.hiddenVideoIds);

  const filtered = items.filter(
    (v) => !hiddenSet.has(v.id) && !blockedSet.has(v.channel.toLowerCase())
  );

  const hasSignals =
    profile.pinnedTopics.length > 0 ||
    Object.keys(profile.topicWeights).length > 0 ||
    Object.keys(profile.channelWeights).length > 0;

  if (!hasSignals) return filtered;

  return [...filtered].sort((a, b) => {
    const scoreOf = (v: VideoItem) => {
      let score = 0;
      const lowerTitle = v.title.toLowerCase();
      const lowerChan = v.channel.toLowerCase();

      for (const pinned of profile.pinnedTopics) {
        if (lowerTitle.includes(pinned.toLowerCase()) || lowerChan.includes(pinned.toLowerCase())) {
          score += 25;
        }
      }

      for (const [ch, w] of Object.entries(profile.channelWeights)) {
        if (lowerChan === ch.toLowerCase()) score += w * 3;
      }

      for (const [topic, w] of Object.entries(profile.topicWeights)) {
        if (lowerTitle.includes(topic)) score += w * 2;
      }

      return score;
    };

    return scoreOf(b) - scoreOf(a);
  });
}
