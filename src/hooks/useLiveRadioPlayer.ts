import { useCallback, useEffect, useRef, useState } from 'react';
import type { RadioStation } from '../data/musicHubs';
import {
  getAcousticPreset,
  playAcousticModeEngagePulse,
  type AcousticPresetId,
} from '../lib/audioFxEngine';

export interface LiveRadioController {
  activeStation: RadioStation | null;
  isPlaying: boolean;
  isBuffering: boolean;
  statusMessage: string | null;
  eqPresetId: AcousticPresetId;
  playStation: (station: RadioStation, stationList?: RadioStation[]) => void;
  togglePlay: () => void;
  stop: () => void;
  selectEqPreset: (id: AcousticPresetId) => void;
}

export function useLiveRadioPlayer(volume: number): LiveRadioController {
  const [activeStation, setActiveStation] = useState<RadioStation | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [eqPresetId, setEqPresetId] = useState<AcousticPresetId>('8D Audio');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeStationRef = useRef<RadioStation | null>(null);
  const stationListRef = useRef<RadioStation[]>([]);
  const playTokenRef = useRef(0);
  const stallTimerRef = useRef<number | null>(null);
  const triedBackupRef = useRef(false);
  const triedDirectRef = useRef(false);
  const volumeRef = useRef(volume);
  const eqPresetRef = useRef<AcousticPresetId>(eqPresetId);

  // Real Web Audio API live EQ + 8D Stereo Panner chain attached to <audio>
  const audioCtxRef = useRef<AudioContext | null>(null);
  const bassFilterRef = useRef<BiquadFilterNode | null>(null);
  const midFilterRef = useRef<BiquadFilterNode | null>(null);
  const trebleFilterRef = useRef<BiquadFilterNode | null>(null);
  const pannerRef = useRef<StereoPannerNode | null>(null);
  const panRafRef = useRef<number | null>(null);
  const webAudioConnectedRef = useRef(false);

  activeStationRef.current = activeStation;
  volumeRef.current = volume;
  eqPresetRef.current = eqPresetId;

  const clearStallTimer = () => {
    if (stallTimerRef.current) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  };

  const applyEqToGraph = useCallback((presetId: AcousticPresetId) => {
    const bass = bassFilterRef.current;
    const mid = midFilterRef.current;
    const treble = trebleFilterRef.current;
    const panner = pannerRef.current;
    const ctx = audioCtxRef.current;
    if (!ctx || !bass || !mid || !treble || !panner) return;

    const now = ctx.currentTime;
    switch (presetId) {
      case 'Bass Boost':
        bass.gain.setTargetAtTime(11, now, 0.08);
        mid.gain.setTargetAtTime(-1.5, now, 0.08);
        treble.gain.setTargetAtTime(2.5, now, 0.08);
        panner.pan.setTargetAtTime(0, now, 0.12);
        break;
      case '3D Spatial':
        bass.gain.setTargetAtTime(5.5, now, 0.08);
        mid.gain.setTargetAtTime(2.5, now, 0.08);
        treble.gain.setTargetAtTime(6, now, 0.08);
        break;
      case 'Studio':
        bass.gain.setTargetAtTime(1.5, now, 0.08);
        mid.gain.setTargetAtTime(1.5, now, 0.08);
        treble.gain.setTargetAtTime(4.5, now, 0.08);
        panner.pan.setTargetAtTime(0, now, 0.12);
        break;
      case 'Concert':
        bass.gain.setTargetAtTime(6.5, now, 0.08);
        mid.gain.setTargetAtTime(-1, now, 0.08);
        treble.gain.setTargetAtTime(7.5, now, 0.08);
        break;
      case 'Vocal':
        bass.gain.setTargetAtTime(-2.5, now, 0.08);
        mid.gain.setTargetAtTime(7.5, now, 0.08);
        treble.gain.setTargetAtTime(3.5, now, 0.08);
        panner.pan.setTargetAtTime(0, now, 0.12);
        break;
      case '8D Audio':
      default:
        bass.gain.setTargetAtTime(5, now, 0.08);
        mid.gain.setTargetAtTime(1, now, 0.08);
        treble.gain.setTargetAtTime(5, now, 0.08);
        break;
    }
  }, []);

  const ensureWebAudioGraph = useCallback(
    (audioEl: HTMLAudioElement) => {
      if (webAudioConnectedRef.current) {
        if (audioCtxRef.current?.state === 'suspended') {
          void audioCtxRef.current.resume().catch(() => undefined);
        }
        return;
      }
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        const source = ctx.createMediaElementSource(audioEl);
        const bass = ctx.createBiquadFilter();
        bass.type = 'lowshelf';
        bass.frequency.value = 115;

        const mid = ctx.createBiquadFilter();
        mid.type = 'peaking';
        mid.frequency.value = 1400;
        mid.Q.value = 1.1;

        const treble = ctx.createBiquadFilter();
        treble.type = 'highshelf';
        treble.frequency.value = 4800;

        const panner = ctx.createStereoPanner();
        panner.pan.value = 0;

        source.connect(bass);
        bass.connect(mid);
        mid.connect(treble);
        treble.connect(panner);
        panner.connect(ctx.destination);

        audioCtxRef.current = ctx;
        bassFilterRef.current = bass;
        midFilterRef.current = mid;
        trebleFilterRef.current = treble;
        pannerRef.current = panner;
        webAudioConnectedRef.current = true;

        applyEqToGraph(eqPresetRef.current);
      } catch {
        // Fallback cleanly to native <audio> output
      }
    },
    [applyEqToGraph]
  );

  // Smooth 8D / 3D / Concert live orbital stereo panning when playing
  useEffect(() => {
    if (!isPlaying) {
      if (panRafRef.current) {
        window.cancelAnimationFrame(panRafRef.current);
        panRafRef.current = null;
      }
      return;
    }

    const startTime = performance.now();
    const tick = (now: number) => {
      const panner = pannerRef.current;
      const preset = eqPresetRef.current;
      if (panner && audioCtxRef.current) {
        const elapsed = (now - startTime) / 1000;
        if (preset === '8D Audio') {
          panner.pan.setTargetAtTime(Math.sin(elapsed * 0.85) * 0.72, audioCtxRef.current.currentTime, 0.05);
        } else if (preset === '3D Spatial') {
          panner.pan.setTargetAtTime(Math.sin(elapsed * 0.45) * 0.42, audioCtxRef.current.currentTime, 0.06);
        } else if (preset === 'Concert') {
          panner.pan.setTargetAtTime(Math.sin(elapsed * 0.28) * 0.25, audioCtxRef.current.currentTime, 0.08);
        }
      }
      panRafRef.current = window.requestAnimationFrame(tick);
    };

    panRafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (panRafRef.current) {
        window.cancelAnimationFrame(panRafRef.current);
        panRafRef.current = null;
      }
    };
  }, [isPlaying]);

  const stop = useCallback(() => {
    playTokenRef.current += 1;
    clearStallTimer();
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        // Ignore
      }
    }
    setIsPlaying(false);
    setIsBuffering(false);
    setStatusMessage(null);
  }, []);

  const loadAndStartUrl = useCallback(
    (url: string, token: number, useProxy: boolean) => {
      let audio = audioRef.current;
      if (!audio) {
        audio = new Audio();
        audio.preload = 'none';
        audio.crossOrigin = 'anonymous';
        audioRef.current = audio;
      }

      const finalUrl = useProxy ? `/api/radio/stream?url=${encodeURIComponent(url)}` : url;
      clearStallTimer();
      setIsBuffering(true);

      const handleFailover = () => {
        if (playTokenRef.current !== token) return;
        const st = activeStationRef.current;
        if (!st) return;

        // 1. Try backup mirror via proxy
        if (!triedBackupRef.current && st.backupStreamUrl && st.backupStreamUrl !== url) {
          triedBackupRef.current = true;
          setStatusMessage('Switching to fast mirror...');
          loadAndStartUrl(st.backupStreamUrl, token, true);
          return;
        }

        // 2. Try direct HTTPS stream if proxy hit an upstream block
        if (!triedDirectRef.current && /^https:\/\//i.test(st.streamUrl)) {
          triedDirectRef.current = true;
          setStatusMessage('Connecting direct HD stream...');
          loadAndStartUrl(st.streamUrl, token, false);
          return;
        }

        // 3. Auto-hop to the next working station in the active list so music never hangs!
        const list = stationListRef.current;
        if (list.length > 1) {
          const curIdx = list.findIndex((item) => item.id === st.id);
          const nextSt = list[(curIdx + 1 + list.length) % list.length];
          if (nextSt && nextSt.id !== st.id) {
            triedBackupRef.current = true;
            triedDirectRef.current = true;
            setActiveStation(nextSt);
            setStatusMessage(`Auto-tuned to ${nextSt.name}`);
            loadAndStartUrl(nextSt.streamUrl, token, true);
            return;
          }
        }

        setIsBuffering(false);
        setIsPlaying(false);
        setStatusMessage('Stream busy · Tap another station');
      };

      audio.onplaying = () => {
        if (playTokenRef.current !== token) return;
        clearStallTimer();
        setIsBuffering(false);
        setIsPlaying(true);
        setStatusMessage(null);
      };

      audio.oncanplay = () => {
        if (playTokenRef.current !== token) return;
        clearStallTimer();
        setIsBuffering(false);
      };

      audio.onwaiting = () => {
        if (playTokenRef.current !== token) return;
        setIsBuffering(true);
      };

      audio.onerror = () => {
        handleFailover();
      };

      // Instant failover guard: never sit buffering more than 5 seconds
      stallTimerRef.current = window.setTimeout(() => {
        if (playTokenRef.current !== token) return;
        if (audio && audio.readyState < 2) {
          handleFailover();
        }
      }, 5000);

      try {
        audio.pause();
        audio.crossOrigin = useProxy ? 'anonymous' : null;
        audio.volume = Math.max(0, Math.min(1, volumeRef.current / 100));
        audio.src = finalUrl;
        audio.load();
        if (useProxy) {
          ensureWebAudioGraph(audio);
        }
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            if (playTokenRef.current === token) {
              setIsBuffering(false);
              setIsPlaying(false);
            }
          });
        }
      } catch {
        handleFailover();
      }
    },
    [ensureWebAudioGraph]
  );

  const playStation = useCallback(
    (station: RadioStation, stationList?: RadioStation[]) => {
      if (stationList && stationList.length > 0) {
        stationListRef.current = stationList;
      }
      playTokenRef.current += 1;
      const token = playTokenRef.current;
      triedBackupRef.current = false;
      triedDirectRef.current = false;

      setActiveStation(station);
      setIsPlaying(true);
      setStatusMessage(`Tuning ${station.frequency}...`);
      loadAndStartUrl(station.streamUrl, token, true);
    },
    [loadAndStartUrl]
  );

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    const st = activeStationRef.current;
    if (!st) return;

    if (isPlaying && audio) {
      clearStallTimer();
      try {
        audio.pause();
      } catch {
        // Ignore
      }
      setIsPlaying(false);
      setIsBuffering(false);
    } else {
      playStation(st, stationListRef.current);
    }
  }, [isPlaying, playStation]);

  const selectEqPreset = useCallback(
    (id: AcousticPresetId) => {
      setEqPresetId(id);
      const preset = getAcousticPreset(id);
      playAcousticModeEngagePulse(preset);
      applyEqToGraph(id);
    },
    [applyEqToGraph]
  );

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.volume = Math.max(0, Math.min(1, volume / 100));
    }
  }, [volume]);

  useEffect(() => {
    return () => {
      clearStallTimer();
      if (panRafRef.current) window.cancelAnimationFrame(panRafRef.current);
      if (audioRef.current) {
        try {
          audioRef.current.pause();
          audioRef.current.removeAttribute('src');
        } catch {
          // Ignore
        }
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, []);

  return {
    activeStation,
    isPlaying,
    isBuffering,
    statusMessage,
    eqPresetId,
    playStation,
    togglePlay,
    stop,
    selectEqPreset,
  };
}
