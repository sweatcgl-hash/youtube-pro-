import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { MediaPrefs, WatchProgressEntry } from '../components/YouSettingsDrawer';
import { makeChannelAccent, makeChannelInitials, type VideoItem } from '../data/videos';
import { OperationType, db, handleFirestoreError } from './firebase';
import type { UserInterestProfile } from './recommendEngine';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;

function cleanStr(value: unknown, maxLen: number, fallback = ''): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return (trimmed || fallback).slice(0, maxLen);
}

function readTimestampMs(value: unknown): number {
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return Number((value as { toMillis: () => number }).toMillis()) || 0;
  }
  return 0;
}

function cleanStringArray(arr: unknown, maxItems: number, maxItemLen = 150): string[] {
  if (!Array.isArray(arr)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxItemLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function cleanWeightMap(map: unknown, maxKeys = 80): Record<string, number> {
  if (!map || typeof map !== 'object') return {};
  const entries = Object.entries(map as Record<string, unknown>)
    .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, maxKeys);
  const out: Record<string, number> = {};
  for (const [k, v] of entries) {
    const cleanKey = k.trim().slice(0, 80);
    if (cleanKey) out[cleanKey] = Number(v);
  }
  return out;
}

function sanitizePrefs(prefs: MediaPrefs): MediaPrefs {
  const aspectMode =
    prefs.aspectMode === 'fill' || prefs.aspectMode === 'stretch' ? prefs.aspectMode : 'fit';
  const preferredQuality =
    prefs.preferredQuality === 'hd1440' || prefs.preferredQuality === 'hd1080'
      ? prefs.preferredQuality
      : 'hd2160';

  return {
    playbackSpeed: Math.max(0.25, Math.min(4, Number(prefs.playbackSpeed) || 1)),
    brightness: Math.max(20, Math.min(200, Math.round(Number(prefs.brightness) || 100))),
    volume: Math.max(0, Math.min(100, Math.round(Number(prefs.volume) || 85))),
    aspectMode,
    preferredQuality,
    autoplayNext: Boolean(prefs.autoplayNext),
    backgroundAudio: Boolean(prefs.backgroundAudio),
    sponsorBlock: Boolean(prefs.sponsorBlock),
  };
}

export interface HydratedCloudState {
  prefs: MediaPrefs;
  interestProfile: UserInterestProfile;
  recentSearches: string[];
  watchHistory: VideoItem[];
  watchProgress: Record<string, WatchProgressEntry>;
  savedQueue: VideoItem[];
}

export async function ensureAndLoadUserCloudState(
  user: User,
  localState: {
    prefs: MediaPrefs;
    interestProfile: UserInterestProfile;
    recentSearches: string[];
    watchHistory: VideoItem[];
    watchProgress: Record<string, WatchProgressEntry>;
    savedQueue: VideoItem[];
  }
): Promise<HydratedCloudState> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let profileSnap;
  try {
    profileSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let mergedPrefs = sanitizePrefs(localState.prefs);
  let mergedInterests: UserInterestProfile = {
    pinnedTopics: cleanStringArray(localState.interestProfile.pinnedTopics, 8),
    blockedChannels: cleanStringArray(localState.interestProfile.blockedChannels, 50),
    hiddenVideoIds: cleanStringArray(localState.interestProfile.hiddenVideoIds, 150),
    topicWeights: cleanWeightMap(localState.interestProfile.topicWeights, 80),
    channelWeights: cleanWeightMap(localState.interestProfile.channelWeights, 80),
  };
  let mergedSearches = cleanStringArray(localState.recentSearches, 12);

  if (!profileSnap.exists()) {
    try {
      await setDoc(userRef, {
        uid,
        displayName: cleanStr(user.displayName, 120, 'Premium User'),
        email: cleanStr(user.email, 200, ''),
        photoURL: cleanStr(user.photoURL, 600, ''),
        prefs: mergedPrefs,
        pinnedTopics: mergedInterests.pinnedTopics,
        blockedChannels: mergedInterests.blockedChannels,
        hiddenVideoIds: mergedInterests.hiddenVideoIds,
        recentSearches: mergedSearches,
        topicWeights: mergedInterests.topicWeights,
        channelWeights: mergedInterests.channelWeights,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }

    // Migrate up to 12 local guest history items & 12 local queue items seamlessly (non-blocking per item)
    for (const item of localState.watchHistory.slice(0, 12)) {
      const prog = localState.watchProgress[item.id];
      try {
        await syncHistoryItemToCloud(uid, item, prog?.currentTime ?? 0, prog?.duration ?? 0);
      } catch {
        // Skip malformed legacy guest entry without failing sign-in
      }
    }
    for (const item of localState.savedQueue.slice(0, 12)) {
      try {
        await addQueueItemToCloud(uid, item);
      } catch {
        // Skip malformed legacy guest entry without failing sign-in
      }
    }
  } else {
    const data = profileSnap.data();
    if (data.prefs && typeof data.prefs === 'object') {
      mergedPrefs = sanitizePrefs({ ...mergedPrefs, ...(data.prefs as Partial<MediaPrefs>) });
    }
    mergedInterests = {
      pinnedTopics: cleanStringArray(
        [...(Array.isArray(data.pinnedTopics) ? data.pinnedTopics : []), ...mergedInterests.pinnedTopics],
        8
      ),
      blockedChannels: cleanStringArray(
        [
          ...(Array.isArray(data.blockedChannels) ? data.blockedChannels : []),
          ...mergedInterests.blockedChannels,
        ],
        50
      ),
      hiddenVideoIds: cleanStringArray(
        [
          ...(Array.isArray(data.hiddenVideoIds) ? data.hiddenVideoIds : []),
          ...mergedInterests.hiddenVideoIds,
        ],
        150
      ),
      topicWeights: cleanWeightMap({
        ...mergedInterests.topicWeights,
        ...(data.topicWeights && typeof data.topicWeights === 'object'
          ? (data.topicWeights as Record<string, number>)
          : {}),
      }),
      channelWeights: cleanWeightMap({
        ...mergedInterests.channelWeights,
        ...(data.channelWeights && typeof data.channelWeights === 'object'
          ? (data.channelWeights as Record<string, number>)
          : {}),
      }),
    };
    mergedSearches = cleanStringArray(
      [...(Array.isArray(data.recentSearches) ? data.recentSearches : []), ...mergedSearches],
      12
    );

    try {
      await updateDoc(userRef, {
        displayName: cleanStr(user.displayName, 120, cleanStr(data.displayName, 120, 'Premium User')),
        email: cleanStr(user.email, 200, cleanStr(data.email, 200, '')),
        photoURL: cleanStr(user.photoURL, 600, cleanStr(data.photoURL, 600, '')),
        prefs: mergedPrefs,
        pinnedTopics: mergedInterests.pinnedTopics,
        blockedChannels: mergedInterests.blockedChannels,
        hiddenVideoIds: mergedInterests.hiddenVideoIds,
        recentSearches: mergedSearches,
        topicWeights: mergedInterests.topicWeights,
        channelWeights: mergedInterests.channelWeights,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }

  // Load bounded watch history subcollection (index-free owner query, sorted client-side)
  const historyPath = `users/${uid}/history`;
  const cloudHistoryRows: Array<{ item: VideoItem; updatedMs: number }> = [];
  const cloudProgress: Record<string, WatchProgressEntry> = { ...localState.watchProgress };
  try {
    const hq = query(
      collection(db, 'users', uid, 'history'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const hSnap = await getDocs(hq);
    for (const d of hSnap.docs) {
      const row = d.data();
      const vid = cleanStr(row.videoId, 32, d.id);
      const channel = cleanStr(row.channel, 140, 'Creator');
      const item: VideoItem = {
        id: vid,
        title: cleanStr(row.title, 240, 'YouTube Video'),
        channel,
        channelInitials: makeChannelInitials(channel),
        channelAccent: makeChannelAccent(channel),
        channelAvatar: cleanStr(row.channelAvatar, 500) || undefined,
        views: cleanStr(row.views, 64, 'YouTube'),
        publishedAt: cleanStr(row.publishedAt, 64, 'Recent'),
        duration: cleanStr(row.duration, 32, 'HD'),
        category: cleanStr(row.category, 64, 'For You'),
        thumbnail: cleanStr(row.thumbnail, 500, `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`),
        fallbackThumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        description: cleanStr(row.title, 240, ''),
        kind: row.kind === 'music' ? 'music' : 'video',
        isLive: Boolean(row.isLive),
      };
      const updatedMs = readTimestampMs(row.updatedAt);
      cloudHistoryRows.push({ item, updatedMs });
      const ct = Number(row.currentTime) || 0;
      const dur = Number(row.durationSec) || 0;
      if (ct > 0 && dur > 0) {
        cloudProgress[vid] = { currentTime: ct, duration: dur, updatedAt: updatedMs || Date.now() };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, historyPath);
  }
  cloudHistoryRows.sort((a, b) => b.updatedMs - a.updatedMs);
  const cloudHistory = cloudHistoryRows.map((r) => r.item);

  // Load bounded saved queue subcollection (index-free owner query, sorted client-side)
  const queuePath = `users/${uid}/queue`;
  const cloudQueueRows: Array<{ item: VideoItem; updatedMs: number }> = [];
  try {
    const qq = query(
      collection(db, 'users', uid, 'queue'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const qSnap = await getDocs(qq);
    for (const d of qSnap.docs) {
      const row = d.data();
      const vid = cleanStr(row.videoId, 32, d.id);
      const channel = cleanStr(row.channel, 140, 'Creator');
      cloudQueueRows.push({
        updatedMs: readTimestampMs(row.updatedAt),
        item: {
          id: vid,
          title: cleanStr(row.title, 240, 'YouTube Video'),
          channel,
          channelInitials: makeChannelInitials(channel),
          channelAccent: makeChannelAccent(channel),
          channelAvatar: cleanStr(row.channelAvatar, 500) || undefined,
          views: cleanStr(row.views, 64, 'YouTube'),
          publishedAt: cleanStr(row.publishedAt, 64, 'Recent'),
          duration: cleanStr(row.duration, 32, 'HD'),
          category: cleanStr(row.category, 64, 'For You'),
          thumbnail: cleanStr(row.thumbnail, 500, `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`),
          fallbackThumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          description: cleanStr(row.title, 240, ''),
          kind: row.kind === 'music' ? 'music' : 'video',
          isLive: Boolean(row.isLive),
        },
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, queuePath);
  }
  cloudQueueRows.sort((a, b) => b.updatedMs - a.updatedMs);
  const cloudQueue = cloudQueueRows.map((r) => r.item);

  const dedupHistory = [...cloudHistory];
  const seenH = new Set(dedupHistory.map((v) => v.id));
  for (const item of localState.watchHistory) {
    if (!seenH.has(item.id)) {
      seenH.add(item.id);
      dedupHistory.push(item);
    }
  }

  const dedupQueue = [...cloudQueue];
  const seenQ = new Set(dedupQueue.map((v) => v.id));
  for (const item of localState.savedQueue) {
    if (!seenQ.has(item.id)) {
      seenQ.add(item.id);
      dedupQueue.push(item);
    }
  }

  return {
    prefs: mergedPrefs,
    interestProfile: mergedInterests,
    recentSearches: mergedSearches,
    watchHistory: dedupHistory.slice(0, 40),
    watchProgress: cloudProgress,
    savedQueue: dedupQueue.slice(0, 50),
  };
}

export async function syncProfileStateToCloud(
  uid: string,
  payload: {
    prefs: MediaPrefs;
    interestProfile: UserInterestProfile;
    recentSearches: string[];
  }
) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      prefs: sanitizePrefs(payload.prefs),
      pinnedTopics: cleanStringArray(payload.interestProfile.pinnedTopics, 8),
      blockedChannels: cleanStringArray(payload.interestProfile.blockedChannels, 50),
      hiddenVideoIds: cleanStringArray(payload.interestProfile.hiddenVideoIds, 150),
      recentSearches: cleanStringArray(payload.recentSearches, 12),
      topicWeights: cleanWeightMap(payload.interestProfile.topicWeights, 80),
      channelWeights: cleanWeightMap(payload.interestProfile.channelWeights, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncHistoryItemToCloud(
  uid: string,
  video: VideoItem,
  currentTime = 0,
  durationSec = 0
) {
  if (!VALID_ID_RE.test(video.id)) return;
  const path = `users/${uid}/history/${video.id}`;
  const ref = doc(db, 'users', uid, 'history', video.id);
  const safeCurrent = Math.max(0, Math.min(86400, Number(currentTime) || 0));
  const safeDuration = Math.max(0, Math.min(86400, Number(durationSec) || 0));

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: cleanStr(video.title, 240, 'YouTube Video'),
        channel: cleanStr(video.channel, 140, 'Creator'),
        channelAvatar: cleanStr(video.channelAvatar, 500, ''),
        views: cleanStr(video.views, 64, 'YouTube'),
        publishedAt: cleanStr(video.publishedAt, 64, 'Recent'),
        duration: cleanStr(video.duration, 32, 'HD'),
        category: cleanStr(video.category, 64, 'For You'),
        thumbnail: cleanStr(video.thumbnail, 500, `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`),
        kind: video.kind === 'music' ? 'music' : 'video',
        isLive: Boolean(video.isLive),
        currentTime: safeCurrent,
        durationSec: safeDuration,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        videoId: video.id,
        title: cleanStr(video.title, 240, 'YouTube Video'),
        channel: cleanStr(video.channel, 140, 'Creator'),
        channelAvatar: cleanStr(video.channelAvatar, 500, ''),
        views: cleanStr(video.views, 64, 'YouTube'),
        publishedAt: cleanStr(video.publishedAt, 64, 'Recent'),
        duration: cleanStr(video.duration, 32, 'HD'),
        category: cleanStr(video.category, 64, 'For You'),
        thumbnail: cleanStr(video.thumbnail, 500, `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`),
        kind: video.kind === 'music' ? 'music' : 'video',
        isLive: Boolean(video.isLive),
        currentTime: safeCurrent,
        durationSec: safeDuration,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateHistoryProgressInCloud(
  uid: string,
  videoId: string,
  currentTime: number,
  durationSec: number
) {
  if (!VALID_ID_RE.test(videoId)) return;
  const path = `users/${uid}/history/${videoId}`;
  const ref = doc(db, 'users', uid, 'history', videoId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      currentTime: Math.max(0, Math.min(86400, Number(currentTime) || 0)),
      durationSec: Math.max(0, Math.min(86400, Number(durationSec) || 0)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearHistoryInCloud(uid: string) {
  const path = `users/${uid}/history`;
  try {
    const q = query(collection(db, 'users', uid, 'history'), where('ownerId', '==', uid), limit(60));
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addQueueItemToCloud(uid: string, video: VideoItem) {
  if (!VALID_ID_RE.test(video.id)) return;
  const path = `users/${uid}/queue/${video.id}`;
  const ref = doc(db, 'users', uid, 'queue', video.id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: cleanStr(video.title, 240, 'YouTube Video'),
        channel: cleanStr(video.channel, 140, 'Creator'),
        channelAvatar: cleanStr(video.channelAvatar, 500, ''),
        views: cleanStr(video.views, 64, 'YouTube'),
        publishedAt: cleanStr(video.publishedAt, 64, 'Recent'),
        duration: cleanStr(video.duration, 32, 'HD'),
        category: cleanStr(video.category, 64, 'For You'),
        thumbnail: cleanStr(video.thumbnail, 500, `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`),
        kind: video.kind === 'music' ? 'music' : 'video',
        isLive: Boolean(video.isLive),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        videoId: video.id,
        title: cleanStr(video.title, 240, 'YouTube Video'),
        channel: cleanStr(video.channel, 140, 'Creator'),
        channelAvatar: cleanStr(video.channelAvatar, 500, ''),
        views: cleanStr(video.views, 64, 'YouTube'),
        publishedAt: cleanStr(video.publishedAt, 64, 'Recent'),
        duration: cleanStr(video.duration, 32, 'HD'),
        category: cleanStr(video.category, 64, 'For You'),
        thumbnail: cleanStr(video.thumbnail, 500, `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`),
        kind: video.kind === 'music' ? 'music' : 'video',
        isLive: Boolean(video.isLive),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeQueueItemFromCloud(uid: string, videoId: string) {
  if (!VALID_ID_RE.test(videoId)) return;
  const path = `users/${uid}/queue/${videoId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'queue', videoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearQueueInCloud(uid: string) {
  const path = `users/${uid}/queue`;
  try {
    const q = query(collection(db, 'users', uid, 'queue'), where('ownerId', '==', uid), limit(60));
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
