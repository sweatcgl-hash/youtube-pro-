import { useEffect, useRef } from 'react';
import { Disc3 } from 'lucide-react';
import type { AcousticPresetSpec } from '../lib/audioFxEngine';

export interface CosmicTheme {
  id: string;
  name: string;
  deckBg: string;
  nebulaA: string;
  nebulaB: string;
  starTint: string;
  barTop: string;
  barMid: string;
  barBottom: string;
  wingGradient: string;
  wingGlow: string;
  ringGlow: string;
}

export const COSMIC_THEMES: CosmicTheme[] = [
  {
    id: 'nebula-aurora',
    name: 'Nebula Aurora',
    deckBg:
      'radial-gradient(circle at 50% 28%, rgba(56,189,248,0.28) 0%, rgba(15,23,42,0.88) 54%, rgba(15,23,42,0.96) 100%)',
    nebulaA: 'rgba(34, 211, 238, 0.42)',
    nebulaB: 'rgba(139, 92, 246, 0.36)',
    starTint: '#e0f2fe',
    barTop: '#fde047',
    barMid: '#22d3ee',
    barBottom: '#6366f1',
    wingGradient: 'linear-gradient(155deg, rgba(224,242,254,0.82) 0%, rgba(56,189,248,0.44) 48%, rgba(99,102,241,0.52) 100%)',
    wingGlow: '0 0 26px rgba(34,211,238,0.65), inset 0 2px 3px rgba(255,255,255,0.95)',
    ringGlow: '0 0 38px rgba(34,211,238,0.55), 0 0 70px rgba(139,92,246,0.32)',
  },
  {
    id: 'solar-supernova',
    name: 'Solar Supernova',
    deckBg:
      'radial-gradient(circle at 50% 28%, rgba(251,191,36,0.30) 0%, rgba(30,17,36,0.88) 55%, rgba(15,10,24,0.96) 100%)',
    nebulaA: 'rgba(251, 191, 36, 0.44)',
    nebulaB: 'rgba(244, 63, 94, 0.36)',
    starTint: '#fef3c7',
    barTop: '#ffffff',
    barMid: '#fbbf24',
    barBottom: '#f43f5e',
    wingGradient: 'linear-gradient(155deg, rgba(254,243,199,0.84) 0%, rgba(251,191,36,0.46) 48%, rgba(244,63,94,0.52) 100%)',
    wingGlow: '0 0 26px rgba(251,191,36,0.65), inset 0 2px 3px rgba(255,255,255,0.95)',
    ringGlow: '0 0 38px rgba(251,191,36,0.55), 0 0 70px rgba(244,63,94,0.35)',
  },
  {
    id: 'emerald-galaxy',
    name: 'Emerald Galaxy',
    deckBg:
      'radial-gradient(circle at 50% 28%, rgba(16,185,129,0.28) 0%, rgba(6,28,36,0.89) 55%, rgba(4,16,24,0.96) 100%)',
    nebulaA: 'rgba(52, 211, 153, 0.42)',
    nebulaB: 'rgba(6, 182, 212, 0.36)',
    starTint: '#d1fae5',
    barTop: '#a7f3d0',
    barMid: '#10b981',
    barBottom: '#0284c7',
    wingGradient: 'linear-gradient(155deg, rgba(209,250,229,0.84) 0%, rgba(52,211,153,0.46) 48%, rgba(6,182,212,0.52) 100%)',
    wingGlow: '0 0 26px rgba(52,211,153,0.65), inset 0 2px 3px rgba(255,255,255,0.95)',
    ringGlow: '0 0 38px rgba(52,211,153,0.55), 0 0 70px rgba(6,182,212,0.34)',
  },
  {
    id: 'amethyst-cosmos',
    name: 'Amethyst Cosmos',
    deckBg:
      'radial-gradient(circle at 50% 28%, rgba(192,132,252,0.30) 0%, rgba(26,12,48,0.89) 55%, rgba(12,7,26,0.96) 100%)',
    nebulaA: 'rgba(192, 132, 252, 0.44)',
    nebulaB: 'rgba(236, 72, 153, 0.38)',
    starTint: '#f3e8ff',
    barTop: '#fbcfe8',
    barMid: '#c084fc',
    barBottom: '#ec4899',
    wingGradient: 'linear-gradient(155deg, rgba(243,232,255,0.84) 0%, rgba(192,132,252,0.46) 48%, rgba(236,72,153,0.52) 100%)',
    wingGlow: '0 0 26px rgba(192,132,252,0.68), inset 0 2px 3px rgba(255,255,255,0.95)',
    ringGlow: '0 0 38px rgba(192,132,252,0.58), 0 0 70px rgba(236,72,153,0.34)',
  },
  {
    id: 'sapphire-quasar',
    name: 'Sapphire Quasar',
    deckBg:
      'radial-gradient(circle at 50% 28%, rgba(96,165,250,0.30) 0%, rgba(10,20,48,0.90) 55%, rgba(6,12,28,0.96) 100%)',
    nebulaA: 'rgba(96, 165, 250, 0.44)',
    nebulaB: 'rgba(34, 211, 238, 0.36)',
    starTint: '#dbeafe',
    barTop: '#ffffff',
    barMid: '#60a5fa',
    barBottom: '#06b6d4',
    wingGradient: 'linear-gradient(155deg, rgba(219,234,254,0.86) 0%, rgba(96,165,250,0.48) 48%, rgba(34,211,238,0.52) 100%)',
    wingGlow: '0 0 26px rgba(96,165,250,0.68), inset 0 2px 3px rgba(255,255,255,0.95)',
    ringGlow: '0 0 38px rgba(96,165,250,0.58), 0 0 70px rgba(34,211,238,0.34)',
  },
  {
    id: 'crimson-eclipse',
    name: 'Crimson Eclipse',
    deckBg:
      'radial-gradient(circle at 50% 28%, rgba(251,113,133,0.28) 0%, rgba(36,12,28,0.90) 55%, rgba(18,7,18,0.96) 100%)',
    nebulaA: 'rgba(251, 113, 133, 0.44)',
    nebulaB: 'rgba(245, 158, 11, 0.34)',
    starTint: '#ffe4e6',
    barTop: '#fde68a',
    barMid: '#fb7185',
    barBottom: '#9333ea',
    wingGradient: 'linear-gradient(155deg, rgba(255,228,230,0.84) 0%, rgba(251,113,133,0.48) 48%, rgba(245,158,11,0.50) 100%)',
    wingGlow: '0 0 26px rgba(251,113,133,0.68), inset 0 2px 3px rgba(255,255,255,0.95)',
    ringGlow: '0 0 38px rgba(251,113,133,0.58), 0 0 70px rgba(245,158,11,0.34)',
  },
];

// 5 Auto-Morphing Sculpted Side Headphone / Butterfly Wing Styles (changes smoothly every ~4s!)
interface WingStyleSpec {
  leftOuter: string;
  leftMid: string;
  leftInner: string;
  rightInner: string;
  rightMid: string;
  rightOuter: string;
}

const WING_MORPH_STYLES: WingStyleSpec[] = [
  // 0. Sculpted 3D Headphone Studio Cups
  {
    leftOuter: 'w-4 h-16 sm:w-5 sm:h-20 rounded-l-[2rem] rounded-r-md -mr-2',
    leftMid: 'w-6 h-28 sm:w-7 sm:h-32 rounded-l-[2.5rem] rounded-r-lg -mr-2.5',
    leftInner: 'w-9 h-36 sm:w-10 sm:h-40 rounded-l-[3rem] rounded-r-xl',
    rightInner: 'w-9 h-36 sm:w-10 sm:h-40 rounded-r-[3rem] rounded-l-xl',
    rightMid: 'w-6 h-28 sm:w-7 sm:h-32 rounded-r-[2.5rem] rounded-l-lg -ml-2.5',
    rightOuter: 'w-4 h-16 sm:w-5 sm:h-20 rounded-r-[2rem] rounded-l-md -ml-2',
  },
  // 1. Cosmic Butterfly Spread Petals
  {
    leftOuter: 'w-6 h-24 sm:w-7 sm:h-28 rounded-tl-[3rem] rounded-bl-[2rem] rounded-r-2xl -mr-2.5 -translate-y-1',
    leftMid: 'w-8 h-34 sm:w-9 sm:h-38 rounded-tl-[3.5rem] rounded-bl-[2.5rem] rounded-r-2xl -mr-3',
    leftInner: 'w-10 h-42 sm:w-11 sm:h-46 rounded-l-[3.5rem] rounded-r-2xl',
    rightInner: 'w-10 h-42 sm:w-11 sm:h-46 rounded-r-[3.5rem] rounded-l-2xl',
    rightMid: 'w-8 h-34 sm:w-9 sm:h-38 rounded-tr-[3.5rem] rounded-br-[2.5rem] rounded-l-2xl -ml-3',
    rightOuter: 'w-6 h-24 sm:w-7 sm:h-28 rounded-tr-[3rem] rounded-br-[2rem] rounded-l-2xl -ml-2.5 -translate-y-1',
  },
  // 2. Tiered 3D Soundwave Acoustic Fins
  {
    leftOuter: 'w-3.5 h-20 sm:w-4 sm:h-24 rounded-full -mr-1',
    leftMid: 'w-4.5 h-32 sm:w-5 sm:h-36 rounded-full -mr-1.5',
    leftInner: 'w-6 h-44 sm:w-7 sm:h-48 rounded-full',
    rightInner: 'w-6 h-44 sm:w-7 sm:h-48 rounded-full',
    rightMid: 'w-4.5 h-32 sm:w-5 sm:h-36 rounded-full -ml-1.5',
    rightOuter: 'w-3.5 h-20 sm:w-4 sm:h-24 rounded-full -ml-1',
  },
  // 3. Celestial Crescent Headphone Halos
  {
    leftOuter: 'w-5 h-14 sm:w-6 sm:h-16 rounded-full -mr-2 opacity-75',
    leftMid: 'w-7 h-24 sm:w-8 sm:h-28 rounded-l-full rounded-r-2xl -mr-3',
    leftInner: 'w-9 h-38 sm:w-10 sm:h-42 rounded-l-full rounded-r-3xl',
    rightInner: 'w-9 h-38 sm:w-10 sm:h-42 rounded-r-full rounded-l-3xl',
    rightMid: 'w-7 h-24 sm:w-8 sm:h-28 rounded-r-full rounded-l-2xl -ml-3',
    rightOuter: 'w-5 h-14 sm:w-6 sm:h-16 rounded-full -ml-2 opacity-75',
  },
  // 4. Diamond Prism Speaker Wings
  {
    leftOuter: 'w-5 h-22 sm:w-6 sm:h-26 rounded-2xl -mr-2 rotate-[-8deg]',
    leftMid: 'w-7 h-32 sm:w-8 sm:h-36 rounded-3xl -mr-2.5 rotate-[-4deg]',
    leftInner: 'w-9 h-40 sm:w-10 sm:h-44 rounded-l-[2.5rem] rounded-r-xl',
    rightInner: 'w-9 h-40 sm:w-10 sm:h-44 rounded-r-[2.5rem] rounded-l-xl',
    rightMid: 'w-7 h-32 sm:w-8 sm:h-36 rounded-3xl -ml-2.5 rotate-[4deg]',
    rightOuter: 'w-5 h-22 sm:w-6 sm:h-26 rounded-2xl -ml-2 rotate-[8deg]',
  },
];

interface StarParticle {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  alpha: number;
  twinklePhase: number;
  streak: boolean;
}

interface CosmicMusicStageProps {
  artworkUrl?: string;
  fallbackArtworkUrl?: string;
  title?: string;
  isPlaying: boolean;
  preset: AcousticPresetSpec;
  theme: CosmicTheme;
  wingStyleIndex: number;
  compact?: boolean;
  onImageError?: () => void;
}

export function CosmicMusicStage({
  artworkUrl,
  fallbackArtworkUrl,
  title,
  isPlaying,
  preset,
  theme,
  wingStyleIndex,
  compact = false,
  onImageError,
}: CosmicMusicStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ isPlaying, preset, theme });
  propsRef.current = { isPlaying, preset, theme };

  // GPU-Friendly 60fps Cosmic Universe Starfield + Emerging Shooting Stars + Up/Down Music-Reactive Spectrum
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 420;
    const height = 270;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = width / 2;
    const cy = height / 2;

    // Seed 68 cosmic stars that emerge outward from behind the stationary music jewel + twinkling deep space stars
    const stars: StarParticle[] = Array.from({ length: 68 }, (_, i) => ({
      angle: Math.random() * Math.PI * 2,
      radius: 18 + Math.random() * 210,
      speed: i % 5 === 0 ? 1.15 + Math.random() * 1.4 : 0.25 + Math.random() * 0.55,
      size: i % 5 === 0 ? 1.8 + Math.random() * 1.4 : 0.7 + Math.random() * 1.5,
      alpha: 0.35 + Math.random() * 0.65,
      twinklePhase: Math.random() * Math.PI * 2,
      streak: i % 5 === 0,
    }));

    let rafId = 0;
    let phase = 0;

    const render = () => {
      const { isPlaying: playing, preset: activePreset, theme: activeTheme } = propsRef.current;
      phase += playing ? 0.055 * (0.85 + activePreset.orbitSpeed * 0.28) : 0.014;

      ctx.clearRect(0, 0, width, height);

      // 1. Shifting Cosmic Nebula Clouds behind the logo
      const orbitX = Math.cos(phase * 0.65) * 46;
      const orbitY = Math.sin(phase * 0.5) * 20;

      const neb1 = ctx.createRadialGradient(cx + orbitX, cy + orbitY, 10, cx + orbitX, cy + orbitY, 155);
      neb1.addColorStop(0, activeTheme.nebulaA);
      neb1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = neb1;
      ctx.fillRect(0, 0, width, height);

      const neb2 = ctx.createRadialGradient(cx - orbitX, cy - orbitY, 10, cx - orbitX, cy - orbitY, 155);
      neb2.addColorStop(0, activeTheme.nebulaB);
      neb2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, width, height);

      // 2. Pulsing Bass / 3D Spatial Shockwave Rings radiating from behind center logo
      if (playing) {
        const pulseCount = activePreset.id === '3D Spatial' || activePreset.id === 'Bass Boost' ? 3 : 2;
        for (let r = 0; r < pulseCount; r++) {
          const progress = ((phase * 0.42 + r / pulseCount) % 1);
          const ringR = 54 + progress * 125 * Math.min(1.25, activePreset.bassPulseStrength);
          const ringAlpha = (1 - progress) * (activePreset.id === 'Bass Boost' ? 0.48 : 0.3);
          ctx.beginPath();
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = activeTheme.barMid;
          ctx.globalAlpha = Math.max(0, ringAlpha);
          ctx.lineWidth = activePreset.id === 'Bass Boost' ? 2.2 : 1.3;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // 3. Stars & Shooting Star Streaks emerging outward from behind the central Music Logo
      for (const s of stars) {
        s.radius += s.speed * (playing ? 1.35 : 0.35);
        if (s.radius > 225) {
          s.radius = 24 + Math.random() * 28;
          s.angle = Math.random() * Math.PI * 2;
        }
        const sx = cx + Math.cos(s.angle) * s.radius;
        const sy = cy + Math.sin(s.angle) * (s.radius * 0.72);
        const twinkle = 0.55 + 0.45 * Math.sin(phase * 2.2 + s.twinklePhase);
        const edgeFade = Math.min(1, (s.radius - 22) / 36) * Math.min(1, (225 - s.radius) / 48);
        const alpha = Math.max(0, s.alpha * twinkle * edgeFade);

        if (s.streak && playing) {
          const tailLen = 10 + s.speed * 7;
          const tx = sx - Math.cos(s.angle) * tailLen;
          const ty = sy - Math.sin(s.angle) * (tailLen * 0.72);
          const grad = ctx.createLinearGradient(sx, sy, tx, ty);
          grad.addColorStop(0, activeTheme.starTint);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(tx, ty);
          ctx.strokeStyle = grad;
          ctx.globalAlpha = alpha * 0.9;
          ctx.lineWidth = s.size * 0.85;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
        ctx.fillStyle = activeTheme.starTint;
        ctx.globalAlpha = alpha;
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 4. Live Up-and-Down Music-Reactive Spectrum Bars behind Left & Right of the Music Logo
      const barCount = activePreset.barWeights.length; // 20 symmetrical bars
      const totalSpan = 356;
      const startX = (width - totalSpan) / 2;
      const step = totalSpan / barCount;
      const panCenter = activePreset.panSweep
        ? ((Math.sin(phase * activePreset.orbitSpeed) + 1) / 2) * (barCount - 1)
        : (barCount - 1) / 2;

      for (let i = 0; i < barCount; i++) {
        const weight = activePreset.barWeights[i] ?? 1;
        const distFromPan = Math.abs(i - panCenter);
        const panBoost = activePreset.panSweep ? Math.max(0.55, 1.38 - distFromPan * 0.12) : 1;

        const waveA = Math.sin(phase * 2.1 + i * 0.62);
        const waveB = Math.cos(phase * 3.4 - i * 0.44);
        const waveC = Math.sin(phase * 1.3 + i * 1.15);
        const dynamicEnergy = playing
          ? 0.24 + Math.abs(waveA * 0.45 + waveB * 0.35 + waveC * 0.2) * 0.78
          : 0.16 + Math.abs(waveA) * 0.14;

        const halfBarH = Math.min(
          104,
          Math.max(10, dynamicEnergy * 82 * weight * panBoost)
        );
        const x = startX + i * step + step * 0.24;
        const barW = Math.max(4, step * 0.46);

        const barGrad = ctx.createLinearGradient(x, cy - halfBarH, x, cy + halfBarH);
        barGrad.addColorStop(0, activeTheme.barTop);
        barGrad.addColorStop(0.5, activeTheme.barMid);
        barGrad.addColorStop(1, activeTheme.barBottom);

        ctx.fillStyle = barGrad;
        ctx.globalAlpha = playing ? 0.78 : 0.38;
        ctx.beginPath();
        ctx.roundRect(x, cy - halfBarH, barW, halfBarH * 2, 999);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const wingSpec = WING_MORPH_STYLES[wingStyleIndex % WING_MORPH_STYLES.length];
  const centerSize = compact ? 'w-28 h-28 sm:w-32 sm:h-32' : 'w-40 h-40 sm:w-48 sm:h-48';

  return (
    <div className="relative py-4 sm:py-5 flex items-center justify-center overflow-hidden rounded-[1.75rem]">
      {/* LIVE COSMIC UNIVERSE + SHOOTING STARS + UP-DOWN MUSIC SPECTRUM CANVAS */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        aria-hidden="true"
      />

      {/* SYMMETRICAL AUTO-MORPHING SIDE HEADPHONE / BUTTERFLY CRYSTAL WINGS + STATIONARY CENTER JEWEL */}
      <div className="relative z-10 flex items-center justify-center">
        {/* LEFT AUTO-MORPHING WING / HEADPHONE SCULPTURE (Morphs shape & cosmic color every 4s!) */}
        <div
          className={`flex items-center -mr-4 sm:-mr-5 pointer-events-none transition-all duration-1000 ${
            isPlaying ? 'wing-eq-bounce' : ''
          }`}
          aria-hidden="true"
        >
          <span
            className={`transition-all duration-1000 ease-out border border-white/80 backdrop-blur-md ${wingSpec.leftOuter}`}
            style={{
              background: theme.wingGradient,
              boxShadow: theme.wingGlow,
              opacity: 0.68,
            }}
          />
          <span
            className={`transition-all duration-1000 ease-out border border-white/85 backdrop-blur-md ${wingSpec.leftMid}`}
            style={{
              background: theme.wingGradient,
              boxShadow: theme.wingGlow,
              opacity: 0.84,
            }}
          />
          <span
            className={`transition-all duration-1000 ease-out border border-white/95 backdrop-blur-md ${wingSpec.leftInner}`}
            style={{
              background: theme.wingGradient,
              boxShadow: theme.wingGlow,
            }}
          />
        </div>

        {/* CONSTANT STATIONARY CENTRAL CIRCULAR MUSIC JEWEL (NEVER ROTATES!) */}
        <div
          className={`relative z-20 ${centerSize} rounded-full p-2.5 flex items-center justify-center transition-all duration-1000`}
          style={{
            background:
              'radial-gradient(circle at 28% 22%, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.28) 46%, rgba(15,23,42,0.34) 100%)',
            border: '2px solid rgba(255,255,255,0.94)',
            boxShadow: theme.ringGlow,
          }}
        >
          <div className="relative w-full h-full rounded-full overflow-hidden border-2 border-white/95 bg-slate-950/60 flex items-center justify-center">
            {artworkUrl ? (
              <img
                src={artworkUrl}
                alt={title || 'Now Playing'}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  if (fallbackArtworkUrl && e.currentTarget.src !== fallbackArtworkUrl) {
                    e.currentTarget.src = fallbackArtworkUrl;
                  }
                  onImageError?.();
                }}
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3 className="w-12 h-12 text-amber-200 drop-shadow-[0_0_12px_rgba(251,191,36,0.9)]" />
            )}
            <div className="absolute inset-0 crystal-sheen pointer-events-none" />
          </div>
        </div>

        {/* RIGHT AUTO-MORPHING WING / HEADPHONE SCULPTURE (Morphs shape & cosmic color every 4s!) */}
        <div
          className={`flex items-center -ml-4 sm:-ml-5 pointer-events-none transition-all duration-1000 ${
            isPlaying ? 'wing-eq-bounce-alt' : ''
          }`}
          aria-hidden="true"
        >
          <span
            className={`transition-all duration-1000 ease-out border border-white/95 backdrop-blur-md ${wingSpec.rightInner}`}
            style={{
              background: theme.wingGradient,
              boxShadow: theme.wingGlow,
            }}
          />
          <span
            className={`transition-all duration-1000 ease-out border border-white/85 backdrop-blur-md ${wingSpec.rightMid}`}
            style={{
              background: theme.wingGradient,
              boxShadow: theme.wingGlow,
              opacity: 0.84,
            }}
          />
          <span
            className={`transition-all duration-1000 ease-out border border-white/80 backdrop-blur-md ${wingSpec.rightOuter}`}
            style={{
              background: theme.wingGradient,
              boxShadow: theme.wingGlow,
              opacity: 0.68,
            }}
          />
        </div>
      </div>
    </div>
  );
}
