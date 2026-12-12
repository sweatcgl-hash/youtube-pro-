import { useState } from 'react';

interface ChannelPlayerLogoProps {
  channel: string;
  avatarUrl?: string;
  accent: string;
  size?: 'sm' | 'md';
  isLive?: boolean;
}

/**
 * Luxury Player-Style Channel Logo Emblem:
 * Translucent optical crystal media-player disc ring with real channel photo (when available)
 * or a glossy metallic prism Play-Button core + glowing micro player triangle badge.
 */
export function ChannelPlayerLogo({
  channel,
  avatarUrl,
  accent,
  size = 'md',
  isLive = false,
}: ChannelPlayerLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showPhoto = Boolean(avatarUrl && !imgFailed);
  const dim = size === 'sm' ? 'w-8 h-8' : 'w-10 h-10';

  return (
    <span
      className={`relative ${dim} rounded-full shrink-0 p-[2px] flex items-center justify-center ${
        isLive
          ? 'bg-gradient-to-tr from-rose-500 via-amber-400 to-cyan-400 shadow-[0_0_12px_rgba(244,63,94,0.45)]'
          : 'bg-gradient-to-tr from-cyan-400/90 via-white/95 to-amber-400/90 shadow-[0_4px_12px_-3px_rgba(14,116,144,0.32)]'
      }`}
      aria-label={channel}
    >
      {/* Inner Player Disc Core */}
      <span
        className="relative w-full h-full rounded-full overflow-hidden flex items-center justify-center border border-white/80"
        style={{
          background: showPhoto
            ? undefined
            : `radial-gradient(circle at 28% 24%, rgba(255,255,255,0.65) 0%, ${accent} 58%, rgba(15,23,42,0.45) 100%)`,
        }}
      >
        {showPhoto ? (
          <img
            src={avatarUrl}
            alt={channel}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          /* Sleek Crystal Media-Player Play-Prism Emblem */
          <svg
            viewBox="0 0 24 24"
            className={size === 'sm' ? 'w-3.5 h-3.5 ml-0.5' : 'w-4 h-4 ml-0.5'}
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M7 5.5L19 12L7 18.5V5.5Z"
              fill="#FFFFFF"
              fillOpacity="0.96"
              stroke="#E0F2FE"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        )}
        <span className="absolute inset-0 crystal-sheen pointer-events-none" />
      </span>

      {/* Signature Corner Mini Media-Player Emblem Badge */}
      <span
        className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center border border-white shadow-xs ${
          isLive
            ? 'bg-rose-600'
            : 'bg-gradient-to-br from-sky-500 via-cyan-500 to-amber-500'
        }`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 12 12" className="w-2 h-2 ml-[0.5px]" fill="none">
          <path d="M3 2.2L9.8 6L3 9.8V2.2Z" fill="#FFFFFF" />
        </svg>
      </span>
    </span>
  );
}
