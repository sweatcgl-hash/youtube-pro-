import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  EyeOff,
  Headphones,
  ListPlus,
  MoreVertical,
  Play,
  Radio,
} from 'lucide-react';
import type { VideoItem } from '../data/videos';
import { ChannelPlayerLogo } from './ChannelPlayerLogo';

interface VideoCardProps {
  video: VideoItem;
  onSelect: (video: VideoItem) => void;
  onListenAudio?: (video: VideoItem) => void;
  onToggleQueue?: (video: VideoItem) => void;
  inQueue?: boolean;
  onNotInterested?: (video: VideoItem) => void;
  onBlockChannel?: (channel: string) => void;
  compact?: boolean;
  resumePercent?: number;
}

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Builds an HD-first thumbnail fallback waterfall:
 * 1) True 16:9 1280x720 HD (maxresdefault.jpg)
 * 2) Original API thumbnail (hq720.jpg or similar)
 * 3) Clean 640x480 / 480x360 fallback (cropped cleanly to 16:9 with zero black bars)
 */
function buildHdThumbCandidates(video: VideoItem): string[] {
  const candidates: string[] = [];
  if (YT_ID_RE.test(video.id)) {
    candidates.push(`https://i.ytimg.com/vi/${video.id}/maxresdefault.jpg`);
  }
  if (video.thumbnail && !candidates.includes(video.thumbnail)) {
    candidates.push(video.thumbnail);
  }
  if (YT_ID_RE.test(video.id)) {
    const sd = `https://i.ytimg.com/vi/${video.id}/sddefault.jpg`;
    const hq = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
    if (!candidates.includes(sd)) candidates.push(sd);
    if (!candidates.includes(hq)) candidates.push(hq);
  } else if (video.fallbackThumbnail && !candidates.includes(video.fallbackThumbnail)) {
    candidates.push(video.fallbackThumbnail);
  }
  return candidates;
}

export function VideoCard({
  video,
  onSelect,
  onListenAudio,
  onToggleQueue,
  inQueue = false,
  onNotInterested,
  onBlockChannel,
  compact = false,
  resumePercent = 0,
}: VideoCardProps) {
  const candidates = useMemo(
    () => buildHdThumbCandidates(video),
    [video.id, video.thumbnail, video.fallbackThumbnail]
  );
  const [thumbIdx, setThumbIdx] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const isLive = Boolean(video.isLive || video.duration === 'LIVE');

  useEffect(() => {
    setThumbIdx(0);
  }, [video.id, video.thumbnail]);

  const imgSrc = candidates[thumbIdx] ?? video.thumbnail;
  // Crop out YouTube's top/bottom black bars if falling back to 4:3 sddefault/hqdefault
  const needsLetterboxCrop =
    imgSrc.includes('/hqdefault.jpg') || imgSrc.includes('/sddefault.jpg');

  const advanceThumb = () => {
    setThumbIdx((prev) => (prev + 1 < candidates.length ? prev + 1 : prev));
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    // YouTube returns a 120x90 gray placeholder when maxresdefault/sddefault does not exist
    if (e.currentTarget.naturalWidth <= 120 && thumbIdx + 1 < candidates.length) {
      advanceThumb();
    }
  };

  if (compact) {
    return (
      <div className="relative group flex gap-2.5 p-2 rounded-2xl card-3d-hd">
        <button
          type="button"
          onClick={() => onSelect(video)}
          className="flex gap-2.5 flex-1 min-w-0 text-left"
        >
          <div className="relative w-36 aspect-video rounded-xl overflow-hidden border border-white/75 shrink-0 bg-slate-900/15 video-3d-frame">
            <img
              src={imgSrc}
              alt={video.title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={handleImageLoad}
              onError={advanceThumb}
              className={`w-full h-full object-cover contrast-[1.04] saturate-[1.1] transition-transform duration-200 ${
                needsLetterboxCrop ? 'scale-[1.16] group-hover:scale-[1.21]' : 'group-hover:scale-[1.05]'
              }`}
            />
            <div className="absolute inset-0 crystal-sheen pointer-events-none" />
            <span
              className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums font-bold inline-flex items-center gap-1 ${
                isLive
                  ? 'bg-rose-600/92 backdrop-blur-md text-white border border-white/50'
                  : 'bg-slate-950/68 backdrop-blur-md text-white border border-white/30'
              }`}
            >
              {isLive && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
              <span>{video.duration}</span>
            </span>
            {resumePercent > 2 && !isLive && (
              <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
                <div
                  className="h-full neon-progress-fill"
                  style={{ width: `${Math.min(100, resumePercent)}%` }}
                />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 py-0.5">
            <h4 className="text-[13px] font-bold text-[#0F172A] leading-snug line-clamp-2">
              {video.title}
            </h4>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-700 truncate">
              <span className="truncate">{video.channel}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
              <span>{video.views}</span>
              <span className="mx-1" aria-hidden="true">·</span>
              <span>{video.publishedAt}</span>
            </div>
          </div>
        </button>

        {(onListenAudio || onToggleQueue || onNotInterested || onBlockChannel) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            className="self-start w-9 h-9 rounded-full crystal-orb text-slate-800 flex items-center justify-center shrink-0"
            aria-label="Video options"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
        )}

        {menuOpen && (
          <>
            <div
              className="fixed inset-0 z-20"
              onClick={() => setMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="absolute right-2 top-10 z-30 w-52 crystal-glass-strong rounded-2xl p-1.5 space-y-0.5 text-xs">
              {onListenAudio && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onListenAudio(video);
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-white/35 text-left font-semibold text-[#0F172A] flex items-center gap-2"
                >
                  <Headphones className="w-3.5 h-3.5 text-amber-700" />
                  <span>Play as Audio (YT Music)</span>
                </button>
              )}
              {onToggleQueue && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleQueue(video);
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-white/35 text-left font-semibold text-[#0F172A] flex items-center gap-2"
                >
                  {inQueue ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <ListPlus className="w-3.5 h-3.5 text-sky-700" />
                  )}
                  <span>{inQueue ? 'Saved in Queue' : 'Save to Queue'}</span>
                </button>
              )}
              {onNotInterested && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onNotInterested(video);
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-white/35 text-left font-semibold text-[#0F172A] flex items-center gap-2"
                >
                  <EyeOff className="w-3.5 h-3.5 text-slate-700" />
                  <span>Not interested</span>
                </button>
              )}
              {onBlockChannel && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onBlockChannel(video.channel);
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-white/35 text-left font-semibold text-rose-700 flex items-center gap-2"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span className="truncate">Hide channel</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <article className="relative group flex flex-col rounded-[1.1rem] sm:rounded-[1.35rem] p-1.5 sm:p-2 card-3d-hd overflow-visible">
      {/* TRUE 3D FLOATING HD CRYSTAL THUMBNAIL STAGE (Crisp 2-up Portrait & 4-up Landscape!) */}
      <div className="relative aspect-video rounded-[0.8rem] sm:rounded-[1rem] overflow-hidden bg-slate-900/15 video-3d-frame">
        <button
          type="button"
          onClick={() => onSelect(video)}
          className="relative w-full h-full text-left block"
        >
          <img
            src={imgSrc}
            alt={video.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={handleImageLoad}
            onError={advanceThumb}
            className={`w-full h-full object-cover contrast-[1.05] saturate-[1.10] transition-transform duration-300 ${
              needsLetterboxCrop ? 'scale-[1.16] group-hover:scale-[1.21]' : 'group-hover:scale-[1.05]'
            }`}
          />

          {/* Top Diamond Specular Glass Reflection + Subtle Cinema Contrast Edge */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(255,255,255,0.18) 0%, transparent 28%, transparent 58%, rgba(15,23,42,0.48) 100%)',
            }}
          />

          {/* Faceted Optical Inner Glass Bevel */}
          <div className="absolute inset-0 rounded-[0.8rem] sm:rounded-[1rem] ring-1 ring-inset ring-white/65 pointer-events-none" />

          {/* Floating Vision Glass Play Orb on Hover */}
          <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
            <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-full vision-glass-orb text-white flex items-center justify-center shadow-xl">
              <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current ml-0.5 mx-icon-shadow" />
            </span>
          </div>

          {/* Crisp Floating Duration or Pulsing LIVE Stamp */}
          <span
            className={`absolute bottom-1.5 right-1.5 px-1.5 sm:px-2 py-0.5 rounded-full text-[9.5px] sm:text-[10.5px] font-mono tabular-nums font-extrabold inline-flex items-center gap-1 border ${
              isLive
                ? 'bg-rose-600/94 text-white border-white/75 shadow-[0_4px_12px_rgba(225,29,72,0.55)]'
                : 'bg-slate-950/75 text-white border-white/40 shadow-[0_4px_12px_rgba(15,23,42,0.45)]'
            }`}
          >
            {isLive && <Radio className="w-2.5 h-2.5 animate-pulse" />}
            <span>{video.duration}</span>
          </span>

          {/* Smart Resume Vivid Neon Bar */}
          {resumePercent > 2 && !isLive && (
            <div className="absolute inset-x-0 bottom-0 h-[3.5px] bg-white/30">
              <div
                className="h-full neon-progress-fill"
                style={{ width: `${Math.min(100, resumePercent)}%` }}
              />
            </div>
          )}
        </button>

        {/* Top-Right Compact Transparent Actions: Hover Audio/Queue + Always-Accessible 3-Dot Menu */}
        {(onListenAudio || onToggleQueue || onNotInterested || onBlockChannel) && (
          <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
            {onListenAudio && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onListenAudio(video);
                }}
                className="hidden sm:flex opacity-0 group-hover:opacity-100 transition-opacity w-7 h-7 rounded-full vision-3d-orb text-white items-center justify-center"
                title="Listen as Background Audio (YT Music)"
                aria-label="Listen as Audio"
              >
                <Headphones className="w-3 h-3 mx-icon-shadow" />
              </button>
            )}
            {onToggleQueue && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleQueue(video);
                }}
                className={`hidden sm:flex opacity-0 group-hover:opacity-100 transition-opacity w-7 h-7 rounded-full items-center justify-center ${
                  inQueue
                    ? 'vision-3d-orb-active text-white'
                    : 'vision-3d-orb text-white'
                }`}
                title={inQueue ? 'Saved in Queue' : 'Save to Queue'}
                aria-label={inQueue ? 'Saved in Queue' : 'Save to Queue'}
              >
                {inQueue ? (
                  <Check className="w-3 h-3 mx-icon-shadow" />
                ) : (
                  <ListPlus className="w-3 h-3 mx-icon-shadow" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((v) => !v);
              }}
              className="w-6 h-6 sm:w-7 sm:h-7 rounded-full vision-3d-orb text-white flex items-center justify-center shrink-0"
              aria-label="More options"
            >
              <MoreVertical className="w-3 h-3 sm:w-3.5 sm:h-3.5 mx-icon-shadow" />
            </button>
          </div>
        )}
      </div>

      {/* Floating Options Popover */}
      {menuOpen && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute right-2 top-10 z-30 w-52 crystal-glass-strong rounded-2xl p-1.5 space-y-0.5 text-xs">
            {onListenAudio && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onListenAudio(video);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-white/40 text-left font-semibold text-[#0F172A] flex items-center gap-2"
              >
                <Headphones className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Play as Audio (YT Music)</span>
              </button>
            )}
            {onToggleQueue && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleQueue(video);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-white/40 text-left font-semibold text-[#0F172A] flex items-center gap-2"
              >
                {inQueue ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                ) : (
                  <ListPlus className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                )}
                <span>{inQueue ? 'Remove from Queue' : 'Save to Queue'}</span>
              </button>
            )}
            {onNotInterested && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onNotInterested(video);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-white/40 text-left font-semibold text-[#0F172A] flex items-center gap-2"
              >
                <EyeOff className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                <span>Not interested</span>
              </button>
            )}
            {onBlockChannel && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onBlockChannel(video.channel);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-white/40 text-left font-semibold text-rose-700 flex items-center gap-2"
              >
                <Ban className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Don&apos;t recommend channel</span>
              </button>
            )}
          </div>
        </>
      )}

      {/* FULL-WIDTH UNCLIPPED METADATA FOOTER — 100% READABLE IN 2-UP PORTRAIT & 4-UP LANDSCAPE */}
      <button
        type="button"
        onClick={() => onSelect(video)}
        className="pt-2 pb-1 px-1 flex flex-col gap-1 text-left w-full min-w-0"
      >
        <h3 className="w-full text-[12px] sm:text-[13.5px] font-bold text-[#0F172A] leading-[1.32] line-clamp-2 break-words tracking-[-0.01em]">
          {video.title}
        </h3>

        <div className="flex items-center gap-1.5 min-w-0 w-full">
          <span className="shrink-0 scale-[0.78] origin-left -mr-1">
            <ChannelPlayerLogo
              channel={video.channel}
              avatarUrl={video.channelAvatar}
              accent={video.channelAccent}
              size="sm"
              isLive={isLive}
            />
          </span>
          <span className="text-[10.5px] sm:text-[11.5px] font-semibold text-slate-700 truncate flex-1 min-w-0">
            {video.channel}
          </span>
        </div>

        <div className="text-[10px] sm:text-[11px] font-medium text-slate-600 leading-tight tabular-nums flex flex-wrap items-center gap-x-1">
          <span>{video.views}</span>
          {video.publishedAt && video.publishedAt !== 'LIVE' && (
            <>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span>{video.publishedAt}</span>
            </>
          )}
        </div>
      </button>
    </article>
  );
}
