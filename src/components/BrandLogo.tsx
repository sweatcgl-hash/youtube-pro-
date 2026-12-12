interface BrandLogoProps {
  compact?: boolean;
}

/**
 * 100% Round 3D Sculpted Liquid-Crystal Sphere Emblem + "Premium⁺" Wordmark.
 * Zero square corners — pure jewel-cut circular glass orb with luminous Play prism core.
 */
export function BrandLogo({ compact = false }: BrandLogoProps) {
  const sizeClass = compact ? 'w-9 h-9' : 'w-10 h-10 sm:w-11 sm:h-11';
  const playSize = compact ? 'w-4 h-4' : 'w-[18px] h-[18px] sm:w-5 sm:h-5';

  return (
    <span className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      {/* True 100% Round 3D Sculpted Crystal Jewel Play Emblem */}
      <span
        className={`relative ${sizeClass} rounded-full flex items-center justify-center shrink-0 border-[1.5px] border-white/95 overflow-hidden`}
        style={{
          background:
            'radial-gradient(circle at 30% 22%, #ffffff 0%, #fef08a 18%, #fb7185 48%, #0284c7 84%, #0f172a 100%)',
          boxShadow:
            '0 10px 22px -6px rgba(14, 116, 144, 0.50), 0 4px 10px -3px rgba(225, 29, 72, 0.34), inset 0 3px 4px rgba(255, 255, 255, 0.96), inset 0 -4px 7px rgba(15, 23, 42, 0.42)',
        }}
        aria-hidden="true"
      >
        {/* Top 3D Glass Dome Specular Arc */}
        <span
          className="absolute top-[2px] left-[16%] right-[16%] h-[36%] rounded-full pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(255, 255, 255, 0.92) 0%, rgba(255, 255, 255, 0) 100%)',
          }}
        />
        {/* Bottom Prismatic Caustic Glow */}
        <span
          className="absolute bottom-[2px] left-[22%] right-[22%] h-[22%] rounded-full pointer-events-none"
          style={{
            background:
              'linear-gradient(0deg, rgba(125, 211, 252, 0.72) 0%, rgba(125, 211, 252, 0) 100%)',
          }}
        />
        {/* Crisp White 3D Play Prism */}
        <svg
          viewBox="0 0 24 24"
          className={`relative z-10 ${playSize} ml-[2px] drop-shadow-[0_2px_4px_rgba(15,23,42,0.45)]`}
          fill="none"
        >
          <path
            d="M7.5 5.4C7.5 4.55 8.43 4.03 9.16 4.46L19.1 10.35C19.82 10.78 19.82 11.82 19.1 12.25L9.16 18.14C8.43 18.57 7.5 18.05 7.5 17.2V5.4Z"
            fill="#FFFFFF"
          />
        </svg>
      </span>

      {/* Wordmark: "Premium" with sculpted round golden "+" jewel right over the final "m" */}
      {!compact && (
        <span className="relative inline-flex items-baseline font-display text-[20px] sm:text-[22px] font-extrabold tracking-[-0.03em] leading-none text-[#0F172A] pr-3">
          <span>Premiu</span>
          <span className="relative inline-block">
            <span>m</span>
            <span
              className="absolute -top-2.5 -right-2.5 w-[17px] h-[17px] rounded-full flex items-center justify-center border border-white/95 shadow-[0_4px_10px_rgba(234,88,12,0.48),inset_0_1.5px_2px_rgba(255,255,255,0.95)]"
              style={{
                background:
                  'radial-gradient(circle at 30% 25%, #FEF9C3 0%, #F59E0B 55%, #EA580C 100%)',
              }}
              aria-label="Plus"
            >
              <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" fill="none" aria-hidden="true">
                <path
                  d="M6 2.2V9.8M2.2 6H9.8"
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </span>
        </span>
      )}
    </span>
  );
}
