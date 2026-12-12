interface BrandLogoProps {
  compact?: boolean;
}

/**
 * Flagship YouTube × MX Player hybrid emblem + "Premium" wordmark with gleaming "+" icon right over the final "m".
 */
export function BrandLogo({ compact = false }: BrandLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      {/* YouTube × MX Player Luxury Crystal App Icon */}
      <img
        src="/premium-icon-128.png"
        alt="Premium Plus"
        className={`${compact ? 'w-8 h-8 rounded-[10px]' : 'w-9 h-9 rounded-[12px]'} object-cover border border-white/80 shadow-[0_6px_16px_-4px_rgba(37,99,235,0.42)] shrink-0`}
      />

      {/* Wordmark: "Premium" with metallic "+" icon positioned right over the final "m" */}
      {!compact && (
        <span className="relative inline-flex items-baseline font-display text-[20px] sm:text-[21px] font-extrabold tracking-[-0.03em] leading-none text-[#0F172A] pr-3">
          <span>Premiu</span>
          <span className="relative inline-block">
            <span>m</span>
            <span
              className="absolute -top-2.5 -right-2.5 w-[17px] h-[17px] rounded-full flex items-center justify-center border border-white/95 shadow-[0_3px_10px_rgba(234,88,12,0.45)]"
              style={{
                background: 'linear-gradient(135deg, #FDE047 0%, #F59E0B 55%, #EA580C 100%)',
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
