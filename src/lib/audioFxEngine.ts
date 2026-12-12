// Real Web Audio Acoustic Profile Engine for Premium+ 8D / 3D / Deep Bass / Studio / Concert / Vocal Modes

export type AcousticPresetId =
  | '8D Audio'
  | '3D Spatial'
  | 'Bass Boost'
  | 'Studio'
  | 'Concert'
  | 'Vocal';

export interface AcousticPresetSpec {
  id: AcousticPresetId;
  shortLabel: string;
  label: string;
  tagline: string;
  volumeBoost: number; // Applied gently to live playback volume headroom
  barWeights: number[]; // 20-band frequency profile shaping
  orbitSpeed: number; // 8D/3D spatial sweep velocity
  bassPulseStrength: number; // Sub-bass shockwave intensity
  chimeFreqs: number[]; // Subtle crystalline confirmation harmonics
  panSweep: boolean;
}

export const ACOUSTIC_PRESETS: AcousticPresetSpec[] = [
  {
    id: '8D Audio',
    shortLabel: '8D',
    label: '8D Audio',
    tagline: '360° Orbital Panning',
    volumeBoost: 4,
    barWeights: [0.75, 0.85, 0.92, 1.0, 0.95, 0.88, 0.82, 0.9, 1.0, 0.96, 0.96, 1.0, 0.9, 0.82, 0.88, 0.95, 1.0, 0.92, 0.85, 0.75],
    orbitSpeed: 1.85,
    bassPulseStrength: 0.78,
    chimeFreqs: [392, 587.33],
    panSweep: true,
  },
  {
    id: 'Bass Boost',
    shortLabel: 'BASS',
    label: 'Deep Bass',
    tagline: 'Sub-Bass Punch +12dB',
    volumeBoost: 12,
    barWeights: [1.35, 1.32, 1.28, 1.18, 1.08, 0.92, 0.78, 0.72, 0.68, 0.64, 0.64, 0.68, 0.72, 0.78, 0.92, 1.08, 1.18, 1.28, 1.32, 1.35],
    orbitSpeed: 0.7,
    bassPulseStrength: 1.45,
    chimeFreqs: [82.41, 164.81],
    panSweep: false,
  },
  {
    id: '3D Spatial',
    shortLabel: '3D',
    label: '3D Spatial',
    tagline: 'Holographic Stage Depth',
    volumeBoost: 6,
    barWeights: [0.9, 0.96, 1.05, 1.1, 1.04, 0.98, 1.02, 1.08, 1.12, 1.06, 1.06, 1.12, 1.08, 1.02, 0.98, 1.04, 1.1, 1.05, 0.96, 0.9],
    orbitSpeed: 1.3,
    bassPulseStrength: 1.0,
    chimeFreqs: [329.63, 493.88, 659.25],
    panSweep: true,
  },
  {
    id: 'Studio',
    shortLabel: 'HD',
    label: 'Studio HD',
    tagline: 'Mastering Reference Flat',
    volumeBoost: 0,
    barWeights: [0.85, 0.88, 0.92, 0.95, 0.96, 0.98, 1.0, 1.02, 1.04, 1.05, 1.05, 1.04, 1.02, 1.0, 0.98, 0.96, 0.95, 0.92, 0.88, 0.85],
    orbitSpeed: 0.4,
    bassPulseStrength: 0.55,
    chimeFreqs: [523.25, 783.99],
    panSweep: false,
  },
  {
    id: 'Concert',
    shortLabel: 'HALL',
    label: 'Concert',
    tagline: 'Grand Arena Reverb Feel',
    volumeBoost: 8,
    barWeights: [1.12, 1.08, 1.0, 0.94, 0.98, 1.06, 1.14, 1.18, 1.12, 1.05, 1.05, 1.12, 1.18, 1.14, 1.06, 0.98, 0.94, 1.0, 1.08, 1.12],
    orbitSpeed: 1.05,
    bassPulseStrength: 1.15,
    chimeFreqs: [261.63, 392, 523.25],
    panSweep: true,
  },
  {
    id: 'Vocal',
    shortLabel: 'VOX',
    label: 'Pure Vocal',
    tagline: 'Crystal Voice Clarity',
    volumeBoost: 3,
    barWeights: [0.55, 0.62, 0.72, 0.85, 1.02, 1.16, 1.24, 1.28, 1.22, 1.15, 1.15, 1.22, 1.28, 1.24, 1.16, 1.02, 0.85, 0.72, 0.62, 0.55],
    orbitSpeed: 0.55,
    bassPulseStrength: 0.45,
    chimeFreqs: [440, 659.25],
    panSweep: false,
  },
];

let fxAudioCtx: AudioContext | null = null;

function ensureAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!fxAudioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      fxAudioCtx = new Ctx();
    }
    if (fxAudioCtx.state === 'suspended') {
      void fxAudioCtx.resume();
    }
    return fxAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Plays a refined 160ms Web Audio spatial/bass harmonic confirmation pulse
 * tailored to the chosen acoustic engine (Deep Bass sub-thump, 8D L->R pan sweep, Studio chime).
 */
export function playAcousticModeEngagePulse(preset: AcousticPresetSpec) {
  const ctx = ensureAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(
      preset.id === 'Bass Boost' ? 0.12 : 0.055,
      now + 0.025
    );
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    const filter = ctx.createBiquadFilter();
    filter.type = preset.id === 'Bass Boost' ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(preset.id === 'Bass Boost' ? 210 : 1200, now);
    filter.Q.setValueAtTime(preset.id === 'Bass Boost' ? 2.4 : 0.9, now);

    let dest: AudioNode = ctx.destination;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      if (preset.panSweep) {
        panner.pan.setValueAtTime(-0.85, now);
        panner.pan.linearRampToValueAtTime(0.85, now + 0.22);
      } else {
        panner.pan.setValueAtTime(0, now);
      }
      panner.connect(ctx.destination);
      dest = panner;
    }

    filter.connect(master);
    master.connect(dest);

    preset.chimeFreqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = preset.id === 'Bass Boost' ? 'sine' : idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.02);
      if (preset.id === 'Bass Boost' && idx === 0) {
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
      }
      osc.connect(filter);
      osc.start(now + idx * 0.02);
      osc.stop(now + 0.26);
    });
  } catch {
    // Ignore Web Audio restriction errors
  }
}

export function getAcousticPreset(id: AcousticPresetId): AcousticPresetSpec {
  return ACOUSTIC_PRESETS.find((p) => p.id === id) || ACOUSTIC_PRESETS[0];
}
