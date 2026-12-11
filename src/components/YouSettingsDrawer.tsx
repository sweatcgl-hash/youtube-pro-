import { useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  GlobeLock,
  History,
  LogIn,
  LogOut,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { PRIVATE_DNS_PRESETS } from '../data/presets';
import type { VideoItem } from '../data/videos';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { AspectMode } from './MxVideoPlayer';

export interface UserAccount {
  name: string;
  email: string;
}

export interface MediaPrefs {
  playbackSpeed: number;
  brightness: number;
  volume: number;
  aspectMode: AspectMode;
  preferredQuality: 'hd2160' | 'hd1440' | 'hd1080';
  autoplayNext: boolean;
  backgroundAudio: boolean;
  sponsorBlock: boolean;
}

export interface WatchProgressEntry {
  currentTime: number;
  duration: number;
  updatedAt: number;
}

interface YouSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  account: UserAccount | null;
  onSaveAccount: (account: UserAccount | null) => void;
  prefs: MediaPrefs;
  onChangePrefs: (updater: (prev: MediaPrefs) => MediaPrefs) => void;
  onResetPrefs: () => void;
  watchHistory: VideoItem[];
  watchProgress: Record<string, WatchProgressEntry>;
  onSelectHistoryVideo: (video: VideoItem) => void;
  onClearHistory: () => void;
}

type HubTab = 'account' | 'history' | 'dns';

export function YouSettingsDrawer({
  open,
  onClose,
  account,
  onSaveAccount,
  prefs,
  onChangePrefs,
  onResetPrefs,
  watchHistory,
  watchProgress,
  onSelectHistoryVideo,
  onClearHistory,
}: YouSettingsDrawerProps) {
  const [tab, setTab] = useState<HubTab>('account');
  const [nameInput, setNameInput] = useState(account?.name ?? '');
  const [emailInput, setEmailInput] = useState(account?.email ?? '');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  if (!open) return null;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore
    }
  };

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = nameInput.trim();
    const cleanEmail = emailInput.trim();
    if (!cleanName || !cleanEmail) return;
    onSaveAccount({ name: cleanName, email: cleanEmail });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-5">
      <div
        className="fixed inset-0 bg-sky-950/15 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Full Crystal Glass U Hub Modal */}
      <aside className="relative z-10 w-full max-w-2xl max-h-[86vh] crystal-glass-strong rounded-3xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-white/60 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/premium-icon-128.png"
              alt="Premium"
              className="w-10 h-10 rounded-2xl border border-white/85 shadow-sm shrink-0 object-cover"
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#0F172A] truncate">
                {account ? account.name : 'Premium · Control Hub'}
              </h2>
              <p className="text-xs text-slate-700 truncate">
                {account ? account.email : 'Install App · Player Engine · History · Private DNS'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full crystal-orb text-[#0F172A] flex items-center justify-center shrink-0 hover:scale-105 transition-transform"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Clean 3-Tab Crystal Switcher (Account & Settings · History · Private DNS) */}
        <div className="px-5 sm:px-6 py-3 border-b border-white/50 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            { id: 'account' as const, label: 'Settings & App', icon: SlidersHorizontal },
            { id: 'history' as const, label: `History (${watchHistory.length})`, icon: History },
            { id: 'dns' as const, label: 'Private DNS', icon: GlobeLock },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[38px] px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                  active
                    ? 'crystal-orb-active text-amber-800'
                    : 'crystal-glass text-[#0F172A] hover:bg-white/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {tab === 'account' && (
            <>
              {/* Standalone Mobile App Install (PWA) Card — Hides button automatically once installed */}
              {!isInstalled && (
                <section className="crystal-glass rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src="/premium-icon-128.png"
                        alt="Premium App Icon"
                        className="w-12 h-12 rounded-2xl border border-white/90 shadow-sm shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0F172A] flex items-center gap-1.5">
                          <Smartphone className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>Install Premium on Phone</span>
                        </div>
                        <p className="text-xs text-slate-700 mt-0.5">
                          Full-screen standalone mobile app with luxury icon &amp; offline engine.
                        </p>
                      </div>
                    </div>

                    {isInstallable ? (
                      <button
                        type="button"
                        onClick={() => {
                          install();
                        }}
                        className="min-h-[40px] px-4 rounded-full crystal-orb-active text-amber-800 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 hover:scale-[1.02] transition-transform"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Install App</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowInstallGuide((v) => !v)}
                        className="min-h-[40px] px-4 rounded-full crystal-orb-active text-amber-800 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isIOS ? 'Install on iOS' : 'How to Install'}</span>
                      </button>
                    )}
                  </div>

                  {showInstallGuide && (
                    <div className="rounded-xl bg-white/30 border border-white/60 p-3 text-xs text-slate-800 leading-relaxed space-y-1">
                      {isIOS ? (
                        <>
                          <div>
                            1. Safari toolbar mein <strong>Share</strong> icon par tap karein.
                          </div>
                          <div>
                            2. Neeche scroll karke <strong>Add to Home Screen</strong> select karein.
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            1. Mobile Chrome mein is app ka link open karein → top-right{' '}
                            <strong>⋮ Menu</strong> par tap karein.
                          </div>
                          <div>
                            2. <strong>Install app / Add to Home screen</strong> tap karein — Luxury
                            crystal icon ke saath full-screen app install ho jayega!
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Account Sign In Section */}
              <section className="crystal-glass rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                    <User className="w-4 h-4 text-amber-600" />
                    <span>Account &amp; Profile</span>
                  </div>
                  {account && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveAccount(null);
                        setNameInput('');
                        setEmailInput('');
                      }}
                      className="px-3.5 py-1.5 rounded-full crystal-orb text-xs font-semibold text-amber-800 inline-flex items-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  )}
                </div>

                {account ? (
                  <div className="text-sm text-slate-700">
                    Signed in as <strong className="text-[#0F172A]">{account.name}</strong> (
                    {account.email}). Your 4K MX Player, SponsorBlock, Watch History, and YT Music
                    preferences stay saved on this device.
                  </div>
                ) : (
                  <form onSubmit={handleSignIn} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                        placeholder="Your name"
                        required
                        className="h-10 px-3.5 rounded-xl bg-white/40 border border-white/75 text-sm text-[#0F172A] placeholder:text-slate-600 focus:outline-none focus:bg-white/70"
                      />
                      <input
                        type="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="you@gmail.com"
                        required
                        className="h-10 px-3.5 rounded-xl bg-white/40 border border-white/75 text-sm text-[#0F172A] placeholder:text-slate-600 focus:outline-none focus:bg-white/70"
                      />
                    </div>
                    <button
                      type="submit"
                      className="min-h-[42px] px-5 rounded-full crystal-orb-active text-amber-800 text-xs font-bold inline-flex items-center gap-2 hover:scale-[1.01] transition-transform"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>Sign In</span>
                    </button>
                  </form>
                )}
              </section>

              {/* Full YouTube & MX Player Pro Settings */}
              <section className="crystal-glass rounded-2xl p-4 sm:p-5 space-y-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    YouTube &amp; MX Player Pro Settings
                  </h3>
                  <button
                    type="button"
                    onClick={onResetPrefs}
                    className="text-xs font-semibold text-slate-700 hover:text-[#0F172A] inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                </div>

                {/* Preferred 4K Quality */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Preferred Video Resolution
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'hd2160' as const, label: '4K UHD (2160p)' },
                      { id: 'hd1440' as const, label: '2K QHD (1440p)' },
                      { id: 'hd1080' as const, label: 'Full HD (1080p)' },
                    ].map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => onChangePrefs((p) => ({ ...p, preferredQuality: q.id }))}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold transition-all ${
                          prefs.preferredQuality === q.id
                            ? 'crystal-orb-active text-amber-800'
                            : 'crystal-glass text-[#0F172A]'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Aspect Ratio */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    MX Player Default Screen Ratio
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['fit', 'fill', 'stretch'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChangePrefs((p) => ({ ...p, aspectMode: mode }))}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold capitalize transition-all ${
                          prefs.aspectMode === mode
                            ? 'crystal-orb-active text-amber-800'
                            : 'crystal-glass text-[#0F172A]'
                        }`}
                      >
                        {mode === 'fill' ? 'Zoom Fill' : mode}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Speed, Brightness, Volume */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  <label className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium text-slate-700">
                      <span>Speed</span>
                      <span className="font-mono tabular-nums text-[#0F172A]">
                        {prefs.playbackSpeed}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2}
                      step={0.25}
                      value={prefs.playbackSpeed}
                      onChange={(e) =>
                        onChangePrefs((p) => ({ ...p, playbackSpeed: Number(e.target.value) }))
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium text-slate-700">
                      <span>Brightness</span>
                      <span className="font-mono tabular-nums text-[#0F172A]">
                        {prefs.brightness}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={150}
                      value={prefs.brightness}
                      onChange={(e) =>
                        onChangePrefs((p) => ({ ...p, brightness: Number(e.target.value) }))
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium text-slate-700">
                      <span>Volume</span>
                      <span className="font-mono tabular-nums text-[#0F172A]">
                        {prefs.volume}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={prefs.volume}
                      onChange={(e) =>
                        onChangePrefs((p) => ({ ...p, volume: Number(e.target.value) }))
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </label>
                </div>

                {/* Pro Feature Toggles */}
                <div className="divide-y divide-white/50 pt-2 border-t border-white/50">
                  <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <div className="text-sm font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-700" />
                        <span>SponsorBlock Auto-Skip</span>
                      </div>
                      <div className="text-xs text-slate-600">
                        Automatically skip in-video sponsors, intros, outros, and self-promos.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.sponsorBlock}
                      onChange={(e) =>
                        onChangePrefs((p) => ({ ...p, sponsorBlock: e.target.checked }))
                      }
                      className="w-4 h-4 accent-amber-500"
                    />
                  </label>

                  <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <div className="text-sm font-semibold text-[#0F172A]">Autoplay Next Video</div>
                      <div className="text-xs text-slate-600">
                        Automatically start the next video in queue when playback ends.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.autoplayNext}
                      onChange={(e) =>
                        onChangePrefs((p) => ({ ...p, autoplayNext: e.target.checked }))
                      }
                      className="w-4 h-4 accent-amber-500"
                    />
                  </label>

                  <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <div className="text-sm font-semibold text-[#0F172A]">
                        Background Music Playback
                      </div>
                      <div className="text-xs text-slate-600">
                        Keep YouTube Music audio playing while browsing Home &amp; Lock Screen.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.backgroundAudio}
                      onChange={(e) =>
                        onChangePrefs((p) => ({ ...p, backgroundAudio: e.target.checked }))
                      }
                      className="w-4 h-4 accent-amber-500"
                    />
                  </label>
                </div>
              </section>
            </>
          )}

          {tab === 'history' && (
            <section className="crystal-glass rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                  <Clock className="w-4 h-4 text-amber-700" />
                  <span>Watch History &amp; Continue Watching</span>
                </div>
                {watchHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearHistory}
                    className="px-3 py-1.5 rounded-full crystal-orb text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All</span>
                  </button>
                )}
              </div>

              {watchHistory.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-600">
                  No watch history yet. Videos you watch will appear here with automatic timestamp
                  resume.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {watchHistory.map((item) => {
                    const prog = watchProgress[item.id];
                    const pct =
                      prog && prog.duration > 0
                        ? Math.min(100, Math.round((prog.currentTime / prog.duration) * 100))
                        : 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectHistoryVideo(item);
                        }}
                        className="w-full text-left p-2 rounded-2xl bg-white/25 hover:bg-white/45 border border-white/60 flex items-center gap-3 transition-colors"
                      >
                        <div className="relative w-28 aspect-video rounded-xl overflow-hidden shrink-0 border border-white/75">
                          <img
                            src={item.thumbnail}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/10">
                            <Play className="w-4 h-4 text-white fill-current mx-icon-shadow" />
                          </div>
                          {pct > 2 && (
                            <div className="absolute inset-x-0 bottom-0 h-1 bg-white/35">
                              <div className="h-full neon-progress-fill" style={{ width: `${pct}%` }} />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[#0F172A] line-clamp-2">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-slate-700 truncate mt-0.5">
                            {item.channel}
                            {pct > 2 ? ` · ${pct}% watched` : ''}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {tab === 'dns' && (
            <section className="crystal-glass rounded-2xl p-4 sm:p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Android Settings → <strong>Network &amp; Internet</strong> →{' '}
                <strong>Private DNS</strong> → <strong>Private DNS provider hostname</strong> mein
                neeche diya gaya hostname paste karein (zero battery drain, full internet speed):
              </p>

              <div className="divide-y divide-white/50 rounded-xl overflow-hidden border border-white/65">
                {PRIVATE_DNS_PRESETS.map((preset) => (
                  <div
                    key={preset.id}
                    className="p-4 bg-white/20 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A]">{preset.provider}</div>
                      <div className="text-xs font-mono text-amber-800 mt-0.5">{preset.hostname}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{preset.bestFor}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(preset.hostname, preset.hostname)}
                      className="min-h-[38px] px-4 rounded-full crystal-orb text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5"
                    >
                      {copiedKey === preset.hostname ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
