import { useEffect, useState } from 'react';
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
  const [imgSrc, setImgSrc] = useState(video.thumbnail);
  const [menuOpen, setMenuOpen] = useState(false);
  const isLive = Boolean(video.isLive || video.duration === 'LIVE');

  useEffect(() => {
    setImgSrc(video.thumbnail);
  }, [video.thumbnail]);

  const handleImageError = () => {
    if (imgSrc !== video.fallbackThumbnail) {
      setImgSrc(video.fallbackThumbnail);
    }
  };

  if (compact) {
    return (
      <div className="relative group flex gap-2.5 p-1.5 rounded-2xl crystal-sheer hover:bg-white/12 transition-all duration-150">
        <button
          type="button"
          onClick={() => onSelect(video)}
          className="flex gap-2.5 flex-1 min-w-0 text-left"
        >
          <div className="relative w-36 aspect-video rounded-xl overflow-hidden border border-white/55 shrink-0 bg-transparent">
            <img
              src={imgSrc}
              alt={video.title}
              referrerPolicy="no-referrer"
              onError={handleImageError}
              className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-200"
            />
            <div className="absolute inset-0 crystal-sheen pointer-events-none" />
            <span
              className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums font-bold inline-flex items-center gap-1 ${
                isLive
                  ? 'bg-rose-600/90 backdrop-blur-md text-white'
                  : 'bg-slate-950/65 backdrop-blur-sm text-white'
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
            <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-700 truncate">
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
            className="self-start p-1.5 rounded-full text-slate-700 hover:bg-white/25 shrink-0"
            aria-label="Video options"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        )}

        {menuOpen && (
          <>
            <div
              className="fixed inset-0 z-20"
              onClick={() => setMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="absolute right-2 top-9 z-30 w-52 crystal-glass-strong rounded-2xl p-1.5 space-y-0.5 text-xs">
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
    <article className="relative group flex flex-col overflow-visible transition-transform duration-200 sm:hover:-translate-y-0.5">
      {/* NATIVE YOUTUBE REVANCED FULL-BLEED CINEMA THUMBNAIL (Edge-to-Edge on Mobile, Sleek Rounded Glass Frame on Tablet & Desktop) */}
      <div className="relative -mx-3 sm:mx-0 aspect-video sm:rounded-2xl overflow-hidden sm:border sm:border-white/55 bg-transparent shadow-[0_12px_26px_-18px_rgba(15,23,42,0.32)]">
        <button
          type="button"
          onClick={() => onSelect(video)}
          className="relative w-full h-full text-left block"
        >
          <img
            src={imgSrc}
            alt={video.title}
            referrerPolicy="no-referrer"
            onError={handleImageError}
            className="w-full h-full object-cover opacity-96 group-hover:opacity-100 group-hover:scale-[1.03] transition-all duration-300"
          />

          {/* Subtle optical crystal reflection */}
          <div className="absolute inset-0 crystal-sheen pointer-events-none" />

          {/* Hover Floating Crystal Play Emblem */}
          <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
            <span className="w-12 h-12 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center">
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </span>
          </div>

          {/* Crisp Native Duration or Pulsing LIVE Stamp */}
          <span
            className={`absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-bold inline-flex items-center gap-1 ${
              isLive
                ? 'bg-rose-600/92 backdrop-blur-md text-white shadow-sm'
                : 'bg-slate-950/68 backdrop-blur-md text-white'
            }`}
          >
            {isLive && <Radio className="w-3 h-3 animate-pulse" />}
            <span>{video.duration}</span>
          </span>

          {/* Smart Resume Vivid Neon Bar */}
          {resumePercent > 2 && !isLive && (
            <div className="absolute inset-x-0 bottom-0 h-[3.5px] bg-white/25">
              <div
                className="h-full neon-progress-fill"
                style={{ width: `${Math.min(100, resumePercent)}%` }}
              />
            </div>
          )}
        </button>

        {/* Tablet/Desktop Quick Floating Action Orbs on Hover (Listen in Background + Add to Queue) */}
        {(onListenAudio || onToggleQueue) && (
          <div className="hidden sm:flex items-center gap-1.5 absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
            {onListenAudio && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onListenAudio(video);
                }}
                className="w-8 h-8 rounded-full bg-slate-950/55 hover:bg-slate-950/75 backdrop-blur-md text-white border border-white/40 flex items-center justify-center transition-colors"
                title="Listen as Background Audio (YT Music)"
                aria-label="Listen as Audio"
              >
                <Headphones className="w-3.5 h-3.5" />
              </button>
            )}
            {onToggleQueue && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleQueue(video);
                }}
                className={`w-8 h-8 rounded-full backdrop-blur-md border border-white/40 flex items-center justify-center transition-colors ${
                  inQueue
                    ? 'bg-amber-500/90 text-white'
                    : 'bg-slate-950/55 hover:bg-slate-950/75 text-white'
                }`}
                title={inQueue ? 'Saved in Queue' : 'Save to Queue'}
                aria-label={inQueue ? 'Saved in Queue' : 'Save to Queue'}
              >
                {inQueue ? <Check className="w-3.5 h-3.5" /> : <ListPlus className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        )}
      </div>

      {/* FRAMELESS NATIVE METADATA ROW (Zero clunky box around text — breathes directly on the crystal canvas!) */}
      <div className="pt-2.5 pb-1 px-0.5 flex gap-3 items-start w-full">
        <button
          type="button"
          onClick={() => onSelect(video)}
          className="shrink-0 mt-0.5"
          aria-label={video.channel}
        >
          <ChannelPlayerLogo
            channel={video.channel}
            avatarUrl={video.channelAvatar}
            accent={video.channelAccent}
            isLive={isLive}
          />
        </button>

        <button
          type="button"
          onClick={() => onSelect(video)}
          className="min-w-0 flex-1 text-left"
        >
          <h3 className="text-[14.5px] sm:text-[14px] font-bold text-[#0F172A] leading-[1.32] line-clamp-2 tracking-[-0.01em]">
            {video.title}
          </h3>
          <div className="mt-1 text-[12px] font-medium text-slate-700 truncate">
            <span>{video.channel}</span>
            <span className="mx-1.5 text-slate-500" aria-hidden="true">·</span>
            <span className="tabular-nums text-slate-600">{video.views}</span>
            {video.publishedAt && video.publishedAt !== 'LIVE' && (
              <>
                <span className="mx-1.5 text-slate-500" aria-hidden="true">·</span>
                <span className="text-slate-600">{video.publishedAt}</span>
              </>
            )}
          </div>
        </button>

        {(onListenAudio || onToggleQueue || onNotInterested || onBlockChannel) && (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((v) => !v);
              }}
              className="p-2 -mr-2 rounded-full text-slate-700 hover:bg-white/25 transition-colors"
              aria-label="More options"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setMenuOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 top-9 z-30 w-56 crystal-glass-strong rounded-2xl p-1.5 space-y-0.5 text-xs">
                  {onListenAudio && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onListenAudio(video);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/40 text-left font-semibold text-[#0F172A] flex items-center gap-2.5"
                    >
                      <Headphones className="w-4 h-4 text-amber-700 shrink-0" />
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
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/40 text-left font-semibold text-[#0F172A] flex items-center gap-2.5"
                    >
                      {inQueue ? (
                        <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                      ) : (
                        <ListPlus className="w-4 h-4 text-sky-700 shrink-0" />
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
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/40 text-left font-semibold text-[#0F172A] flex items-center gap-2.5"
                    >
                      <EyeOff className="w-4 h-4 text-slate-700 shrink-0" />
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
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/40 text-left font-semibold text-rose-700 flex items-center gap-2.5"
                    >
                      <Ban className="w-4 h-4 shrink-0" />
                      <span className="truncate">Don&apos;t recommend channel</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
