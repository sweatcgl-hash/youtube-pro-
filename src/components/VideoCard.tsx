import { useState } from 'react';
import { Play, Radio } from 'lucide-react';
import type { VideoItem } from '../data/videos';

interface VideoCardProps {
  video: VideoItem;
  onSelect: (video: VideoItem) => void;
  compact?: boolean;
  resumePercent?: number;
}

export function VideoCard({
  video,
  onSelect,
  compact = false,
  resumePercent = 0,
}: VideoCardProps) {
  const [imgSrc, setImgSrc] = useState(video.thumbnail);
  const isLive = Boolean(video.isLive || video.duration === 'LIVE');

  const handleImageError = () => {
    if (imgSrc !== video.fallbackThumbnail) {
      setImgSrc(video.fallbackThumbnail);
    }
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => onSelect(video)}
        className="w-full text-left group flex gap-3 p-2.5 rounded-2xl crystal-glass hover:scale-[1.01] transition-all duration-150"
      >
        <div className="relative w-36 aspect-video rounded-xl overflow-hidden border border-white/80 shrink-0 shadow-xs">
          <img
            src={imgSrc}
            alt={video.title}
            referrerPolicy="no-referrer"
            onError={handleImageError}
            className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-200"
          />
          <div className="absolute inset-0 crystal-sheen pointer-events-none" />
          <span
            className={`absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums font-bold inline-flex items-center gap-1 ${
              isLive
                ? 'bg-rose-600/90 backdrop-blur-md text-white border border-white/60'
                : 'crystal-hud text-[#0F172A]'
            }`}
          >
            {isLive && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
            <span>{video.duration}</span>
          </span>
          {resumePercent > 2 && !isLive && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-white/30">
              <div
                className="h-full neon-progress-fill"
                style={{ width: `${Math.min(100, resumePercent)}%` }}
              />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 py-0.5">
          <h4 className="text-sm font-semibold text-[#0F172A] leading-snug line-clamp-2">
            {video.title}
          </h4>
          <div className="mt-1 text-xs text-slate-700 truncate">{video.channel}</div>
          <div className="mt-0.5 text-xs text-slate-600 tabular-nums">
            <span>{video.views}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{video.publishedAt}</span>
          </div>
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(video)}
      className="group text-left flex flex-col rounded-3xl p-2.5 sm:p-3 crystal-glass hover:-translate-y-1 transition-all duration-200"
    >
      {/* Crystal-Framed Glossy Thumbnail */}
      <div className="relative aspect-video w-full rounded-2xl overflow-hidden border border-white/85 shadow-[inset_0_1px_2px_rgba(255,255,255,0.92),0_10px_24px_-10px_rgba(14,116,144,0.20)]">
        <img
          src={imgSrc}
          alt={video.title}
          referrerPolicy="no-referrer"
          onError={handleImageError}
          className="w-full h-full object-cover opacity-95 group-hover:opacity-100 group-hover:scale-[1.04] transition-all duration-300"
        />

        {/* Real optical glass reflection across thumbnail */}
        <div className="absolute inset-0 crystal-sheen pointer-events-none" />

        {/* Center translucent crystal play orb on hover */}
        <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <span className="w-12 h-12 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center">
            <Play className="w-5 h-5 fill-current ml-0.5" />
          </span>
        </div>

        {/* Crystal Glass Duration or Pulsing LIVE Channel Chip */}
        <span
          className={`absolute bottom-2 right-2 px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-bold inline-flex items-center gap-1.5 ${
            isLive
              ? 'bg-rose-600/90 backdrop-blur-md text-white border border-white/60 shadow-sm'
              : 'crystal-hud text-[#0F172A]'
          }`}
        >
          {isLive && <Radio className="w-3 h-3 animate-pulse" />}
          <span>{video.duration}</span>
        </span>

        {/* Smart Resume Neon Progress Bar */}
        {resumePercent > 2 && !isLive && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/30">
            <div
              className="h-full neon-progress-fill"
              style={{ width: `${Math.min(100, resumePercent)}%` }}
            />
          </div>
        )}
      </div>

      {/* Crystal Card Metadata */}
      <div className="mt-3 px-0.5 flex gap-3 items-start w-full">
        <span
          className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-xs font-bold text-white border border-white/85 shadow-xs"
          style={{ backgroundColor: video.channelAccent }}
          aria-hidden="true"
        >
          {video.channelInitials}
        </span>

        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-[#0F172A] leading-snug line-clamp-2">
            {video.title}
          </h3>
          <div className="mt-1 text-xs font-medium text-slate-700 truncate">{video.channel}</div>
          <div className="mt-0.5 text-xs text-slate-600 tabular-nums">
            <span>{video.views}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{video.publishedAt}</span>
          </div>
        </div>
      </div>
    </button>
  );
}
