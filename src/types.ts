export type NavSection =
  | 'browser'
  | 'engine'
  | 'source'
  | 'build'
  | 'private-dns';

export type UpstreamDnsId = 'adguard' | 'cloudflare' | 'quad9' | 'mullvad';

export type ToolbarStyle = 'bottom-compact' | 'bottom-split' | 'top-classic';

export type BrowserThemeMode = 'dark' | 'light' | 'system';

export interface FilterListOption {
  id: string;
  name: string;
  category: 'Ads' | 'Trackers' | 'Mobile Apps' | 'Annoyances' | 'Malware';
  description: string;
  domainCount: number;
  estimatedRamKb: number;
  sampleDomains: string[];
}

export interface UpstreamDnsOption {
  id: UpstreamDnsId;
  name: string;
  primaryIp: string;
  secondaryIp: string;
  dohEndpoint: string;
  dotHostname: string;
  latencyNote: string;
  summary: string;
}

export interface ProjectConfig {
  appName: string;
  packageName: string;
  homeUrl: string;
  toolbarStyle: ToolbarStyle;
  themeMode: BrowserThemeMode;
  enableWebViewAdBlock: boolean;
  enableCosmeticFilter: boolean;
  enableLocalDnsVpn: boolean;
  dnsOnlyRouting: boolean;
  upstreamDns: UpstreamDnsId;
  enableDohFallback: boolean;
  enablePiP: boolean;
  enableCustomMediaControls: boolean;
  defaultSubtitleSizePx: number;
  defaultPlaybackSpeed: number;
  enableGestureControls: boolean;
  enableDataSaver: boolean;
  enableBiometricLock: boolean;
  enableBackgroundAudioFix: boolean;
  selectedFilterLists: string[];
  customBlacklist: string[];
  customWhitelist: string[];
}

export interface GeneratedFile {
  path: string;
  language: 'kotlin' | 'xml' | 'gradle' | 'markdown' | 'text' | 'properties';
  category: 'Gradle' | 'Manifest & Res' | 'Browser & UI' | 'VPN & DNS' | 'Docs';
  summary: string;
  content: string;
}

export interface RuleTestResult {
  rawInput: string;
  normalizedDomain: string;
  decision: 'blocked' | 'allowed';
  matchedBy: string;
  layer: 'Whitelist' | 'Custom Blacklist' | 'WebView + Local DNS' | 'Direct Pass-through';
  lookupTimeMs: number;
  note: string;
}
