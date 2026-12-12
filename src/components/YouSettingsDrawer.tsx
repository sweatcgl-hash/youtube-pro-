import { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Clock,
  Copy,
  Download,
  GlobeLock,
  History,
  ListVideo,
  LogIn,
  LogOut,
  Music,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { PRIVATE_DNS_PRESETS } from '../data/presets';
import { QUICK_INTEREST_TOPICS, type VideoItem } from '../data/videos';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { UserInterestProfile } from '../lib/recommendEngine';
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
  interestProfile: UserInterestProfile;
  onTogglePinnedTopic: (topic: string) => void;
  onAddCustomTopic: (topic: string) => void;
  onUnblockChannel: (channel: string) => void;
  onResetAlgorithm: () => void;
  savedQueue: VideoItem[];
  onPlayQueueItem: (item: VideoItem) => void;
  onRemoveQueueItem: (id: string) => void;
  onClearQueue: () => void;
  initialTab?: HubTab;
}

export type HubTab = 'account' | 'queue' | 'algorithm' | 'history' | 'dns';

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
  interestProfile,
  onTogglePinnedTopic,
  onAddCustomTopic,
  onUnblockChannel,
  onResetAlgorithm,
  savedQueue,
  onPlayQueueItem,
  onRemoveQueueItem,
  onClearQueue,
  initialTab = 'account',
}: YouSettingsDrawerProps) {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [nameInput, setNameInput] = useState(account?.name ?? '');
  const [emailInput, setEmailInput] = useState(account?.email ?? '');
  const [customTopicInput, setCustomTopicInput] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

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

  const learnedTopics = Object.entries(interestProfile.topicWeights)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  const favoriteChannels = Object.entries(interestProfile.channelWeights)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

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
        <div className="px-5 sm:px-6 py-4 border-b border-white/55 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/premium-icon-128.png"
              alt="Premium"
              className="w-10 h-10 rounded-2xl border border-white/85 shadow-sm shrink-0 object-cover"
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#0F172A] truncate">
                {account ? account.name : 'Premium Plus · Control Hub'}
              </h2>
              <p className="text-xs text-slate-700 truncate">
                {account ? account.email : 'Install App · Queue · My Algorithm · History · DNS'}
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

        {/* Clean 5-Tab Crystal Switcher */}
        <div className="px-5 sm:px-6 py-3 border-b border-white/45 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            { id: 'account' as const, label: 'Settings & App', icon: SlidersHorizontal },
            { id: 'queue' as const, label: `Queue (${savedQueue.length})`, icon: ListVideo },
            { id: 'algorithm' as const, label: 'My Algorithm', icon: Sparkles },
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
                    : 'crystal-glass text-[#0F172A] hover:bg-white/35'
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
              {/* Standalone Mobile App Install (PWA) Card */}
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
                          <span>Install Premium Plus (Phone &amp; Tablet)</span>
                        </div>
                        <p className="text-xs text-slate-700 mt-0.5">
                          Auto-fits any phone or tablet screen with full-screen standalone app mode.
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
                    {account.email}). Your personalized YouTube algorithm, 4K MX Player, and YT
                    Music preferences stay saved on this device.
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
                    ReVanced &amp; MX Player Settings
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

          {tab === 'algorithm' && (
            <section className="crystal-glass rounded-2xl p-4 sm:p-5 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[#0F172A] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-amber-600" />
                    <span>Personal YouTube Algorithm</span>
                  </div>
                  <p className="text-xs text-slate-700 mt-0.5">
                    Jo subject aap zyada dekhte hain wahi <strong>For You</strong> mein aata hai —
                    zero faltu recommendations.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onResetAlgorithm}
                  className="px-3 py-1.5 rounded-full crystal-orb text-xs font-semibold text-rose-700 inline-flex items-center gap-1 shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              {/* Add Custom Subject */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = customTopicInput.trim();
                  if (!clean) return;
                  onAddCustomTopic(clean);
                  setCustomTopicInput('');
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={customTopicInput}
                  onChange={(e) => setCustomTopicInput(e.target.value)}
                  placeholder="Add favorite subject (e.g. Arijit Singh, Cricket, UPSC, Cars)..."
                  className="flex-1 h-10 px-3.5 rounded-xl bg-white/40 border border-white/75 text-xs text-[#0F172A] placeholder:text-slate-600 focus:outline-none focus:bg-white/70"
                />
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl crystal-orb-active text-amber-800 text-xs font-bold inline-flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>

              {/* Pinned Favorite Subjects */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Favorite Subjects (Tap to Pin / Unpin)
                </div>
                <div className="flex flex-wrap gap-2">
                  {Array.from(new Set([...interestProfile.pinnedTopics, ...QUICK_INTEREST_TOPICS])).map(
                    (topic) => {
                      const pinned = interestProfile.pinnedTopics.includes(topic);
                      return (
                        <button
                          key={topic}
                          type="button"
                          onClick={() => onTogglePinnedTopic(topic)}
                          className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                            pinned
                              ? 'crystal-orb-active text-amber-800'
                              : 'crystal-glass text-[#0F172A]'
                          }`}
                        >
                          {pinned && <Check className="w-3.5 h-3.5" />}
                          <span>{topic}</span>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Automatically Learned Subjects & Channels */}
              {(learnedTopics.length > 0 || favoriteChannels.length > 0) && (
                <div className="pt-3 border-t border-white/45 space-y-3">
                  {learnedTopics.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-slate-800">
                        Auto-Learned From Your Watches
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {learnedTopics.map(([topic, score]) => (
                          <span
                            key={topic}
                            className="px-3 py-1 rounded-full crystal-glass text-[11px] font-semibold text-[#0F172A]"
                          >
                            {topic} <span className="text-amber-800 font-mono">· {Math.round(score)}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {favoriteChannels.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-slate-800">Top Watched Channels</div>
                      <div className="flex flex-wrap gap-1.5">
                        {favoriteChannels.map(([ch]) => (
                          <span
                            key={ch}
                            className="px-3 py-1 rounded-full crystal-orb-active text-[11px] font-bold text-amber-900"
                          >
                            {ch}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Hidden / Blocked Channels */}
              {interestProfile.blockedChannels.length > 0 && (
                <div className="pt-3 border-t border-white/45 space-y-2">
                  <div className="text-xs font-bold text-rose-800 inline-flex items-center gap-1.5">
                    <Ban className="w-3.5 h-3.5" />
                    <span>Hidden Channels (Never Recommended)</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {interestProfile.blockedChannels.map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => onUnblockChannel(ch)}
                        className="px-3 py-1 rounded-full bg-rose-500/15 border border-rose-300/60 text-xs font-semibold text-rose-900 inline-flex items-center gap-1.5"
                        title="Tap to unhide channel"
                      >
                        <span>{ch}</span>
                        <X className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {tab === 'queue' && (
            <section className="crystal-glass rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                  <ListVideo className="w-4 h-4 text-amber-700" />
                  <span>Saved Queue &amp; Watch Later</span>
                </div>
                {savedQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    className="px-3 py-1.5 rounded-full crystal-orb text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Queue</span>
                  </button>
                )}
              </div>

              {savedQueue.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-700">
                  Your Queue is empty. Tap <strong>⋮ → Save to Queue</strong> on any video or the{' '}
                  <strong>+ Queue</strong> icon on any song to save it here.
                </div>
              ) : (
                <div className="divide-y divide-white/35">
                  {savedQueue.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          onPlayQueueItem(item);
                          onClose();
                        }}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left group"
                      >
                        <div className="relative w-24 aspect-video rounded-xl overflow-hidden border border-white/60 shrink-0">
                          <img
                            src={item.thumbnail}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-slate-950/15 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                            {item.kind === 'music' ? (
                              <Music className="w-4 h-4 text-white" />
                            ) : (
                              <Play className="w-4 h-4 text-white fill-current" />
                            )}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[#0F172A] line-clamp-2">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-slate-600 truncate mt-0.5">
                            {item.channel} · {item.kind === 'music' ? 'YT Music' : item.duration}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveQueueItem(item.id)}
                        className="p-2 rounded-full hover:bg-white/30 text-slate-600 hover:text-rose-700 shrink-0"
                        aria-label="Remove from queue"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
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
                        className="w-full text-left p-2 rounded-2xl bg-white/20 hover:bg-white/40 border border-white/55 flex items-center gap-3 transition-colors"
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
                    className="p-4 bg-white/15 flex flex-wrap items-center justify-between gap-3"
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
