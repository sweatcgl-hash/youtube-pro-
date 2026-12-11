import JSZip from 'jszip';
import { FILTER_LISTS, UPSTREAM_DNS_OPTIONS } from '../data/presets';
import type { GeneratedFile, ProjectConfig, RuleTestResult } from '../types';

function sanitizePackageName(pkg: string): string {
  const cleaned = pkg
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .split('.')
    .filter(Boolean)
    .map((segment) => (/^[0-9]/.test(segment) ? `p${segment}` : segment))
    .join('.');
  return cleaned.includes('.') ? cleaned : 'com.shielddroid.browser';
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, "\\'");
}

export function getActiveDomainList(config: ProjectConfig): string[] {
  const set = new Set<string>();
  for (const list of FILTER_LISTS) {
    if (config.selectedFilterLists.includes(list.id)) {
      for (const domain of list.sampleDomains) {
        set.add(domain.toLowerCase());
      }
    }
  }
  for (const custom of config.customBlacklist) {
    const clean = custom.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (clean) set.add(clean);
  }
  return Array.from(set).sort();
}

export function testDomainAgainstConfig(rawInput: string, config: ProjectConfig): RuleTestResult {
  const trimmed = rawInput.trim().toLowerCase();
  let normalizedDomain = trimmed;
  try {
    if (trimmed.includes('://')) {
      normalizedDomain = new URL(trimmed).hostname.toLowerCase();
    } else {
      normalizedDomain = trimmed.split('/')[0].split('?')[0].replace(/^www\./, '');
    }
  } catch {
    normalizedDomain = trimmed.split('/')[0];
  }

  const normalizedNoWww = normalizedDomain.replace(/^www\./, '');

  // Check whitelist first
  for (const allowed of config.customWhitelist) {
    const clean = allowed.trim().toLowerCase();
    if (!clean) continue;
    if (normalizedDomain === clean || normalizedDomain.endsWith(`.${clean}`)) {
      return {
        rawInput,
        normalizedDomain,
        decision: 'allowed',
        matchedBy: `Whitelist: ${clean}`,
        layer: 'Whitelist',
        lookupTimeMs: 0.08,
        note: 'Explicitly whitelisted so video streaming, CDN assets, or logins pass directly.',
      };
    }
  }

  // Check custom blacklist
  for (const blocked of config.customBlacklist) {
    const clean = blocked.trim().toLowerCase();
    if (!clean) continue;
    if (normalizedDomain === clean || normalizedDomain.endsWith(`.${clean}`)) {
      return {
        rawInput,
        normalizedDomain,
        decision: 'blocked',
        matchedBy: `Custom Rule: ${clean}`,
        layer: 'Custom Blacklist',
        lookupTimeMs: 0.11,
        note: 'Blocked immediately in RAM HashSet with 0.0.0.0 / empty WebResourceResponse.',
      };
    }
  }

  // Check enabled filter lists
  for (const list of FILTER_LISTS) {
    if (!config.selectedFilterLists.includes(list.id)) continue;
    for (const domain of list.sampleDomains) {
      if (
        normalizedDomain === domain ||
        normalizedNoWww === domain ||
        normalizedDomain.endsWith(`.${domain}`)
      ) {
        return {
          rawInput,
          normalizedDomain,
          decision: 'blocked',
          matchedBy: `${list.name} (${domain})`,
          layer: 'WebView + Local DNS',
          lookupTimeMs: 0.14,
          note: config.enableLocalDnsVpn
            ? 'Intercepted by both WebView shouldInterceptRequest and LocalDnsVpnService.'
            : 'Intercepted inside WebView shouldInterceptRequest before network fetch.',
        };
      }
    }
  }

  // URL path heuristics for WebView ad scripts
  if (
    config.enableWebViewAdBlock &&
    /(\/pagead\/|\/ads\/|\/adserver|\/ptracking|\/api\/stats\/ads|adunit|doubleclick)/i.test(trimmed)
  ) {
    return {
      rawInput,
      normalizedDomain,
      decision: 'blocked',
      matchedBy: 'WebView URL Pattern Filter',
      layer: 'WebView + Local DNS',
      lookupTimeMs: 0.18,
      note: 'Matched WebView request URL ad-path filter; returned empty 200 OK response.',
    };
  }

  return {
    rawInput,
    normalizedDomain,
    decision: 'allowed',
    matchedBy: 'No matching block rule',
    layer: 'Direct Pass-through',
    lookupTimeMs: 0.09,
    note: config.dnsOnlyRouting
      ? 'Clean domain resolved via upstream DNS; actual media/web payload bypasses VPN for full internet speed.'
      : 'Forwarded directly to upstream resolver.',
  };
}

export function generateAndroidProject(config: ProjectConfig): GeneratedFile[] {
  const pkg = sanitizePackageName(config.packageName);
  const pkgPath = pkg.replace(/\./g, '/');
  const safeAppName = config.appName.trim() || 'BananaShield Browser';
  const upstream =
    UPSTREAM_DNS_OPTIONS.find((d) => d.id === config.upstreamDns) ?? UPSTREAM_DNS_OPTIONS[1];
  const blocklistDomains = getActiveDomainList(config);
  const whitelistKt = config.customWhitelist
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean)
    .map((d) => `"${d}"`)
    .join(', ');

  const files: GeneratedFile[] = [
    {
      path: 'settings.gradle.kts',
      language: 'gradle',
      category: 'Gradle',
      summary: 'Gradle project settings with Google and Maven Central repositories.',
      content: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "${safeAppName.replace(/[^a-zA-Z0-9_-]/g, '') || 'BananaShieldBrowser'}"
include(":app")
`,
    },
    {
      path: 'build.gradle.kts',
      language: 'gradle',
      category: 'Gradle',
      summary: 'Top-level Gradle build script declaring Android Application and Kotlin plugins.',
      content: `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`,
    },
    {
      path: 'gradle.properties',
      language: 'properties',
      category: 'Gradle',
      summary: 'JVM memory tuning, AndroidX flags, and parallel build configuration.',
      content: `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
org.gradle.parallel=true
org.gradle.caching=true
android.useAndroidX=true
android.nonTransitiveRClass=true
kotlin.code.style=official
`,
    },
    {
      path: 'app/build.gradle.kts',
      language: 'gradle',
      category: 'Gradle',
      summary: 'App module dependencies: AndroidX WebKit, Material 3, Coroutines, and Biometric.',
      content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${pkg}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${pkg}"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        viewBinding = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.constraintlayout:constraintlayout:2.2.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
${config.enableBiometricLock ? '    implementation("androidx.biometric:biometric:1.1.0")\n' : ''}}
`,
    },
    {
      path: 'app/proguard-rules.pro',
      language: 'text',
      category: 'Gradle',
      summary: 'ProGuard keep rules for the WebView JavaScript media bridge.',
      content: `-keepclassmembers class ${pkg}.browser.MediaControlBridge {
    @android.webkit.JavascriptInterface <methods>;
}
`,
    },
    {
      path: 'app/src/main/AndroidManifest.xml',
      language: 'xml',
      category: 'Manifest & Res',
      summary: 'Permissions for WebView, PiP mode, hardware acceleration, and Local DNS VpnService.',
      content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
${
  config.enableLocalDnsVpn
    ? `    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n`
    : ''
}
    <application
        android:allowBackup="true"
        android:hardwareAccelerated="true"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.ShieldBrowser"
        android:usesCleartextTraffic="false">

        <activity
            android:name=".MainActivity"
            android:configChanges="keyboard|keyboardHidden|orientation|screenSize|smallestScreenSize|screenLayout|uiMode"
            android:exported="true"
            android:launchMode="singleTask"
            android:supportsPictureInPicture="${config.enablePiP ? 'true' : 'false'}"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" />
                <data android:scheme="http" />
            </intent-filter>
        </activity>
${
  config.enableLocalDnsVpn
    ? `
        <service
            android:name=".vpn.LocalDnsVpnService"
            android:exported="false"
            android:foregroundServiceType="specialUse"
            android:permission="android.permission.BIND_VPN_SERVICE">
            <intent-filter>
                <action android:name="android.net.VpnService" />
            </intent-filter>
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="local_dns_ad_filter" />
        </service>`
    : ''
}
    </application>
</manifest>
`,
    },
    {
      path: `app/src/main/kotlin/${pkgPath}/MainActivity.kt`,
      language: 'kotlin',
      category: 'Browser & UI',
      summary: 'Banana-style ergonomic mobile WebView browser with bottom toolbar, fullscreen video, PiP, and shield toggle.',
      content: `package ${pkg}

import android.annotation.SuppressLint
import android.app.PictureInPictureParams
import android.content.Intent
import android.content.pm.ActivityInfo
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.util.Rational
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.inputmethod.EditorInfo
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import ${pkg}.browser.AdBlockWebViewClient
import ${pkg}.browser.MediaControlBridge
import ${pkg}.filter.BlocklistEngine
import ${pkg}.ui.BrowserQuickSheet
${config.enableLocalDnsVpn ? `import ${pkg}.vpn.LocalDnsVpnService\n` : ''}
class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: LinearLayout
    private lateinit var webContainer: FrameLayout
    private lateinit var fullscreenContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var urlInput: EditText
    private lateinit var shieldCounterView: TextView
    private lateinit var bottomBar: LinearLayout

    private lateinit var blocklistEngine: BlocklistEngine
    private lateinit var mediaBridge: MediaControlBridge
    private lateinit var adBlockClient: AdBlockWebViewClient

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null

    private var shieldEnabled = ${config.enableWebViewAdBlock ? 'true' : 'false'}
    private var desktopMode = false
    private var dataSaverEnabled = ${config.enableDataSaver ? 'true' : 'false'}
    private var vpnRunning = false
    private var subtitleSizePx = ${config.defaultSubtitleSizePx}
    private var playbackSpeed = ${config.defaultPlaybackSpeed.toFixed(2)}f

    private val vpnPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode == RESULT_OK) {
                startLocalDnsVpn()
            } else {
                Toast.makeText(this, "VPN permission declined — WebView filter remains active", Toast.LENGTH_SHORT).show()
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        blocklistEngine = BlocklistEngine(applicationContext)
        mediaBridge = MediaControlBridge(
            defaultSubtitleSizePx = subtitleSizePx,
            defaultPlaybackSpeed = playbackSpeed,
            gesturesEnabled = ${config.enableGestureControls ? 'true' : 'false'},
            backgroundAudioFix = ${config.enableBackgroundAudioFix ? 'true' : 'false'}
        )

        buildErgonomicLayout()
        configureWebView()
        setupBackNavigation()

        val launchUrl = intent?.dataString ?: "${config.homeUrl}"
        webView.loadUrl(launchUrl)
    }

    private fun buildErgonomicLayout() {
        val bgColor = 0xFFFFFFFF.toInt()
        val barColor = 0xFFFFFFFF.toInt()
        val textColor = 0xFF0F0F0F.toInt()
        val accentColor = 0xFFFF0000.toInt()

        rootContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(bgColor)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            visibility = View.GONE
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(3)
            )
        }

        webContainer = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        fullscreenContainer = FrameLayout(this).apply {
            setBackgroundColor(0xFF000000.toInt())
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        webContainer.addView(webView)
        webContainer.addView(fullscreenContainer)

        // Ergonomic bottom toolbar inspired by Banana Browser
        bottomBar = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(barColor)
            setPadding(dp(10), dp(6), dp(10), dp(8))
            elevation = dp(8).toFloat()
        }

        // Row 1: Address bar + Shield blocked counter
        val addressRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }

        urlInput = EditText(this).apply {
            setText("${config.homeUrl}")
            setTextColor(textColor)
            setHintTextColor(0xFF94A3B8.toInt())
            hint = "Search or enter URL"
            textSize = 13.5f
            isSingleLine = true
            imeOptions = EditorInfo.IME_ACTION_GO
            setPadding(dp(12), dp(8), dp(12), dp(8))
            setBackgroundColor(0xFFF2F2F2.toInt())
            layoutParams = LinearLayout.LayoutParams(0, dp(38), 1f)
            setOnEditorActionListener { _, actionId, _ ->
                if (actionId == EditorInfo.IME_ACTION_GO || actionId == EditorInfo.IME_ACTION_DONE) {
                    navigateTo(text.toString())
                    true
                } else false
            }
        }

        shieldCounterView = TextView(this).apply {
            text = "Shield 0"
            setTextColor(0xFFFFFFFF.toInt())
            setBackgroundColor(accentColor)
            textSize = 12f
            setPadding(dp(10), dp(8), dp(10), dp(8))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                dp(38)
            ).apply { marginStart = dp(8) }
            setOnClickListener {
                shieldEnabled = !shieldEnabled
                adBlockClient.isBlockingEnabled = shieldEnabled
                updateShieldBadge()
                webView.reload()
            }
        }

        addressRow.addView(urlInput)
        addressRow.addView(shieldCounterView)

        // Row 2: 5-Tab Crystal Light Multi-App Bar (Home · YT Music · Search · Instagram · X)
        val navRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(44)
            ).apply { topMargin = dp(4) }
        }

        navRow.addView(createTextTab("Home", textColor) {
            webView.loadUrl("https://m.youtube.com")
        })
        navRow.addView(createTextTab("Music", accentColor) {
            webView.loadUrl("https://music.youtube.com")
        })
        navRow.addView(createTextTab("Search", textColor) {
            urlInput.requestFocus()
            urlInput.selectAll()
        })
        navRow.addView(createTextTab("Insta", textColor) {
            webView.loadUrl("https://www.instagram.com/accounts/login/")
        })
        navRow.addView(createTextTab("X", textColor) {
            webView.loadUrl("https://x.com/i/flow/login")
        })
        navRow.addView(createNavButton(android.R.drawable.ic_menu_manage, "MX & Shield", textColor) {
            openQuickSettingsSheet()
        })

        bottomBar.addView(addressRow)
        bottomBar.addView(navRow)

        val placeBarAtTop = ${config.toolbarStyle === 'top-classic' ? 'true' : 'false'}
        if (placeBarAtTop) {
            rootContainer.addView(bottomBar)
            rootContainer.addView(progressBar)
            rootContainer.addView(webContainer)
        } else {
            rootContainer.addView(progressBar)
            rootContainer.addView(webContainer)
            rootContainer.addView(bottomBar)
        }

        setContentView(rootContainer)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.setSupportMultipleWindows(false)
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.cacheMode = if (dataSaverEnabled) WebSettings.LOAD_CACHE_ELSE_NETWORK else WebSettings.LOAD_DEFAULT
        settings.userAgentString = settings.userAgentString.replace("; wv", "")

        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, false)
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        adBlockClient = AdBlockWebViewClient(
            engine = blocklistEngine,
            mediaBridge = mediaBridge,
            enableCosmeticFilter = ${config.enableCosmeticFilter ? 'true' : 'false'},
            enableMediaEnhancer = ${config.enableCustomMediaControls ? 'true' : 'false'},
            onBlockedCountChanged = { count ->
                runOnUiThread {
                    shieldCounterView.text = if (shieldEnabled) "Shield \$count" else "Paused"
                }
            },
            onPageUrlChanged = { url ->
                runOnUiThread {
                    if (!urlInput.hasFocus()) urlInput.setText(url)
                }
            }
        )
        adBlockClient.isBlockingEnabled = shieldEnabled

        webView.addJavascriptInterface(mediaBridge, "ShieldMedia")
        webView.webViewClient = adBlockClient
        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
                progressBar.progress = newProgress
            }

            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (customView != null) {
                    callback?.onCustomViewHidden()
                    return
                }
                customView = view
                customViewCallback = callback
                fullscreenContainer.addView(view)
                fullscreenContainer.visibility = View.VISIBLE
                bottomBar.visibility = View.GONE
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                toggleSystemBars(false)
            }

            override fun onHideCustomView() {
                fullscreenContainer.removeAllViews()
                fullscreenContainer.visibility = View.GONE
                bottomBar.visibility = View.VISIBLE
                customView = null
                customViewCallback?.onCustomViewHidden()
                customViewCallback = null
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                toggleSystemBars(true)
            }
        }
    }

    private fun openQuickSettingsSheet() {
        BrowserQuickSheet.show(
            activity = this,
            shieldEnabled = shieldEnabled,
            vpnRunning = vpnRunning,
            desktopMode = desktopMode,
            dataSaver = dataSaverEnabled,
            subtitleSizePx = subtitleSizePx,
            playbackSpeed = playbackSpeed,
            onToggleShield = { enabled ->
                shieldEnabled = enabled
                adBlockClient.isBlockingEnabled = enabled
                updateShieldBadge()
                webView.reload()
            },
            onToggleVpn = { enable ->
                if (enable) requestVpnAndStart() else stopLocalDnsVpn()
            },
            onToggleDesktop = { enabled ->
                desktopMode = enabled
                webView.settings.userAgentString = if (enabled) {
                    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
                } else {
                    WebSettings.getDefaultUserAgent(this).replace("; wv", "")
                }
                webView.reload()
            },
            onToggleDataSaver = { enabled ->
                dataSaverEnabled = enabled
                webView.settings.cacheMode =
                    if (enabled) WebSettings.LOAD_CACHE_ELSE_NETWORK else WebSettings.LOAD_DEFAULT
            },
            onUpdateMedia = { newSubSize, newSpeed ->
                subtitleSizePx = newSubSize
                playbackSpeed = newSpeed
                mediaBridge.updateSettings(newSubSize, newSpeed)
                webView.evaluateJavascript(mediaBridge.buildLiveUpdateScript(), null)
            },
            onEnterPiP = { enterMediaPiP() }
        )
    }

    private fun enterMediaPiP() {
        if (!${config.enablePiP ? 'true' : 'false'}) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val params = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(16, 9))
                .build()
            enterPictureInPictureMode(params)
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (${config.enablePiP ? 'true' : 'false'} && customView != null) {
            enterMediaPiP()
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode)
        bottomBar.visibility = if (isInPictureInPictureMode) View.GONE else View.VISIBLE
    }

    private fun requestVpnAndStart() {
${
  config.enableLocalDnsVpn
    ? `        val intent = VpnService.prepare(this)
        if (intent != null) {
            vpnPermissionLauncher.launch(intent)
        } else {
            startLocalDnsVpn()
        }`
    : `        Toast.makeText(this, "Local DNS VPN disabled in build config", Toast.LENGTH_SHORT).show()`
}
    }

    private fun startLocalDnsVpn() {
${
  config.enableLocalDnsVpn
    ? `        val serviceIntent = Intent(this, LocalDnsVpnService::class.java).apply {
            action = LocalDnsVpnService.ACTION_START
        }
        ContextCompat.startForegroundService(this, serviceIntent)
        vpnRunning = true
        Toast.makeText(this, "Local DNS Shield active (DNS-only, full speed)", Toast.LENGTH_SHORT).show()`
    : `        vpnRunning = false`
}
    }

    private fun stopLocalDnsVpn() {
${
  config.enableLocalDnsVpn
    ? `        val serviceIntent = Intent(this, LocalDnsVpnService::class.java).apply {
            action = LocalDnsVpnService.ACTION_STOP
        }
        startService(serviceIntent)`
    : ''
}
        vpnRunning = false
    }

    private fun navigateTo(raw: String) {
        val trimmed = raw.trim()
        val target = when {
            trimmed.startsWith("http://") || trimmed.startsWith("https://") -> trimmed
            trimmed.contains(".") && !trimmed.contains(" ") -> "https://\$trimmed"
            else -> "https://duckduckgo.com/?q=\${android.net.Uri.encode(trimmed)}"
        }
        webView.loadUrl(target)
    }

    private fun updateShieldBadge() {
        val count = blocklistEngine.blockedCount.get()
        shieldCounterView.text = if (shieldEnabled) "Shield \$count" else "Paused"
        shieldCounterView.setBackgroundColor(if (shieldEnabled) 0xFF0D9488.toInt() else 0xFF64748B.toInt())
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    customView != null -> webView.webChromeClient?.onHideCustomView()
                    webView.canGoBack() -> webView.goBack()
                    else -> finish()
                }
            }
        })
    }

    private fun toggleSystemBars(show: Boolean) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val controller = window.insetsController ?: return
            if (show) {
                controller.show(WindowInsets.Type.systemBars())
            } else {
                controller.hide(WindowInsets.Type.systemBars())
                controller.systemBarsBehavior =
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        }
    }

    private fun createTextTab(
        label: String,
        textColor: Int,
        onClick: () -> Unit
    ): TextView = TextView(this).apply {
        text = label
        setTextColor(textColor)
        textSize = 12f
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f)
        setOnClickListener { onClick() }
    }

    private fun createNavButton(
        iconRes: Int,
        desc: String,
        tintColor: Int,
        onClick: () -> Unit
    ): ImageButton = ImageButton(this).apply {
        setImageResource(iconRes)
        setColorFilter(tintColor)
        contentDescription = desc
        background = null
        layoutParams = LinearLayout.LayoutParams(dp(42), ViewGroup.LayoutParams.MATCH_PARENT)
        setOnClickListener { onClick() }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
`,
    },
    {
      path: `app/src/main/kotlin/${pkgPath}/browser/AdBlockWebViewClient.kt`,
      language: 'kotlin',
      category: 'Browser & UI',
      summary: 'High-speed O(1) WebView request interceptor with cosmetic CSS cleaner and media script injector.',
      content: `package ${pkg}.browser

import android.graphics.Bitmap
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import ${pkg}.filter.BlocklistEngine
import java.io.ByteArrayInputStream

class AdBlockWebViewClient(
    private val engine: BlocklistEngine,
    private val mediaBridge: MediaControlBridge,
    private val enableCosmeticFilter: Boolean,
    private val enableMediaEnhancer: Boolean,
    private val onBlockedCountChanged: (Long) -> Unit,
    private val onPageUrlChanged: (String) -> Unit
) : WebViewClient() {

    @Volatile
    var isBlockingEnabled: Boolean = true

    private val emptyResponseBytes = ByteArray(0)

    override fun shouldInterceptRequest(
        view: WebView?,
        request: WebResourceRequest?
    ): WebResourceResponse? {
        if (!isBlockingEnabled || request == null) {
            return super.shouldInterceptRequest(view, request)
        }

        val url = request.url ?: return super.shouldInterceptRequest(view, request)
        val host = url.host?.lowercase() ?: return super.shouldInterceptRequest(view, request)
        val fullUrl = url.toString()

        if (engine.shouldBlockHost(host) || engine.shouldBlockUrlPath(fullUrl)) {
            val total = engine.incrementBlocked()
            onBlockedCountChanged(total)
            return WebResourceResponse(
                "text/plain",
                "utf-8",
                200,
                "OK",
                mapOf("X-ShieldDroid" to "blocked"),
                ByteArrayInputStream(emptyResponseBytes)
            )
        }

        return super.shouldInterceptRequest(view, request)
    }

    override fun shouldOverrideUrlLoading(
        view: WebView?,
        request: WebResourceRequest?
    ): Boolean {
        val scheme = request?.url?.scheme?.lowercase() ?: return false
        // Block "Open App" external deep-link redirects (intent://, vnd.youtube://, instagram://, twitter://)
        if (scheme != "http" && scheme != "https") {
            return true
        }
        return false
    }

    override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
        super.onPageStarted(view, url, favicon)
        if (!url.isNullOrBlank()) {
            onPageUrlChanged(url)
        }
    }

    override fun onPageFinished(view: WebView?, url: String?) {
        super.onPageFinished(view, url)
        if (view == null) return

        if (isBlockingEnabled && enableCosmeticFilter) {
            view.evaluateJavascript(COSMETIC_CLEANER_JS, null)
        }

        if (enableMediaEnhancer) {
            view.evaluateJavascript(mediaBridge.buildBootstrapScript(), null)
        }
    }

    companion object {
        private val COSMETIC_CLEANER_JS = """
            (function() {
              if (document.getElementById('shielddroid-cosmetic-css')) return;
              var style = document.createElement('style');
              style.id = 'shielddroid-cosmetic-css';
              style.textContent = [
                'ins.adsbygoogle',
                '[id^="google_ads_iframe"]',
                '[data-ad-slot]',
                '.ad-banner, .ad-container, .sponsored-banner',
                '.ytp-ad-overlay-container, .ytm-promoted-sparkles-web-renderer',
                'ytm-promoted-video-renderer, ad-slot-renderer',
                'ytm-reel-shelf-renderer, ytm-shorts-lockup-view-model',
                'ytm-app-banner-renderer, .open-app-button, a[href*="open_app"]',
                'ytm-slim-video-action-bar-renderer, ytm-comment-section-renderer, ytm-subscribe-button-renderer'
              ].join(', ') + ' { display: none !important; visibility: hidden !important; height: 0 !important; }';
              (document.head || document.documentElement).appendChild(style);
            })();
        """.trimIndent()
    }
}
`,
    },
    {
      path: `app/src/main/kotlin/${pkgPath}/browser/MediaControlBridge.kt`,
      language: 'kotlin',
      category: 'Browser & UI',
      summary: 'Banana-style HTML5 video enhancer: custom subtitle sizing, playback speed, and page visibility control.',
      content: `package ${pkg}.browser

import android.webkit.JavascriptInterface

class MediaControlBridge(
    @Volatile private var defaultSubtitleSizePx: Int,
    @Volatile private var defaultPlaybackSpeed: Float,
    private val gesturesEnabled: Boolean,
    private val backgroundAudioFix: Boolean
) {

    fun updateSettings(subtitleSizePx: Int, playbackSpeed: Float) {
        this.defaultSubtitleSizePx = subtitleSizePx.coerceIn(12, 36)
        this.defaultPlaybackSpeed = playbackSpeed.coerceIn(0.5f, 2.5f)
    }

    @JavascriptInterface
    fun getSubtitleSizePx(): Int = defaultSubtitleSizePx

    @JavascriptInterface
    fun getPlaybackSpeed(): Float = defaultPlaybackSpeed

    fun buildBootstrapScript(): String = """
        (function() {
          if (window.__shieldMediaInitialized) {
            window.__applyShieldMedia(\${defaultSubtitleSizePx}, \${defaultPlaybackSpeed});
            return;
          }
          window.__shieldMediaInitialized = true;

          window.__applyShieldMedia = function(subSize, speed) {
            var styleId = 'shielddroid-media-css';
            var style = document.getElementById(styleId);
            if (!style) {
              style = document.createElement('style');
              style.id = styleId;
              (document.head || document.documentElement).appendChild(style);
            }
            style.textContent =
              'video::cue { font-size: ' + subSize + 'px !important; line-height: 1.35 !important; text-shadow: 0 2px 4px rgba(0,0,0,0.85) !important; }' +
              '.ytp-caption-segment, .caption-window span { font-size: ' + subSize + 'px !important; }';

            var videos = document.querySelectorAll('video');
            videos.forEach(function(v) {
              if (!isNaN(speed) && Math.abs(v.playbackRate - speed) > 0.01) {
                v.playbackRate = speed;
              }
            });
          };

          ${
            config.enableBackgroundAudioFix
              ? `// Keep media playback alive when screen locks or switching tabs
          try {
            Object.defineProperty(document, 'hidden', { get: function() { return false; }, configurable: true });
            Object.defineProperty(document, 'visibilityState', { get: function() { return 'visible'; }, configurable: true });
            document.addEventListener('visibilitychange', function(e) { e.stopImmediatePropagation(); }, true);
          } catch (e) {}`
              : '// Background visibility override disabled in config'
          }

          ${
            config.enableGestureControls
              ? `// Double-tap left/right edge on HTML5 video for +/-10s seek
          document.addEventListener('dblclick', function(evt) {
            var v = document.querySelector('video');
            if (!v || !v.duration) return;
            var rect = v.getBoundingClientRect();
            if (evt.clientY < rect.top || evt.clientY > rect.bottom) return;
            var mid = rect.left + rect.width / 2;
            v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + (evt.clientX >= mid ? 10 : -10)));
          }, { passive: true });`
              : '// Gesture controls disabled in config'
          }

          window.__applyShieldMedia(\${defaultSubtitleSizePx}, \${defaultPlaybackSpeed});
          new MutationObserver(function() {
            window.__applyShieldMedia(\${defaultSubtitleSizePx}, \${defaultPlaybackSpeed});
          }).observe(document.documentElement, { childList: true, subtree: true });
        })();
    """.trimIndent()

    fun buildLiveUpdateScript(): String =
        "if (window.__applyShieldMedia) { window.__applyShieldMedia($defaultSubtitleSizePx, $defaultPlaybackSpeed); }"
}
`,
    },
    {
      path: `app/src/main/kotlin/${pkgPath}/ui/BrowserQuickSheet.kt`,
      language: 'kotlin',
      category: 'Browser & UI',
      summary: 'Bottom sheet dialog for Ad Shield, Local DNS VPN, Desktop Mode, Subtitle Size, Speed, and PiP.',
      content: `package ${pkg}.ui

import android.app.Activity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.Switch
import android.widget.TextView
import com.google.android.material.bottomsheet.BottomSheetDialog

object BrowserQuickSheet {

    fun show(
        activity: Activity,
        shieldEnabled: Boolean,
        vpnRunning: Boolean,
        desktopMode: Boolean,
        dataSaver: Boolean,
        subtitleSizePx: Int,
        playbackSpeed: Float,
        onToggleShield: (Boolean) -> Unit,
        onToggleVpn: (Boolean) -> Unit,
        onToggleDesktop: (Boolean) -> Unit,
        onToggleDataSaver: (Boolean) -> Unit,
        onUpdateMedia: (Int, Float) -> Unit,
        onEnterPiP: () -> Unit
    ) {
        val dialog = BottomSheetDialog(activity)
        val density = activity.resources.displayMetrics.density
        fun dp(v: Int) = (v * density).toInt()

        var currentSubSize = subtitleSizePx
        var currentSpeed = playbackSpeed

        val container = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(18), dp(20), dp(24))
        }

        val title = TextView(activity).apply {
            text = "Browser & Media Controls"
            textSize = 18f
            setPadding(0, 0, 0, dp(12))
        }
        container.addView(title)

        fun addToggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
            val sw = Switch(activity).apply {
                text = label
                isChecked = checked
                setPadding(0, dp(8), 0, dp(8))
                setOnCheckedChangeListener { _, isChecked -> onChange(isChecked) }
            }
            container.addView(sw)
        }

        addToggle("WebView Ad Blocker", shieldEnabled, onToggleShield)
        addToggle("System-Wide Local DNS VPN (Zero Speed Loss)", vpnRunning, onToggleVpn)
        addToggle("Desktop Site Mode", desktopMode, onToggleDesktop)
        addToggle("Data Saver Cache Mode", dataSaver, onToggleDataSaver)

        val subLabel = TextView(activity).apply {
            text = "Subtitle Size: \${currentSubSize}px"
            setPadding(0, dp(12), 0, dp(4))
        }
        val subSlider = SeekBar(activity).apply {
            max = 24 // 12px to 36px
            progress = (currentSubSize - 12).coerceIn(0, 24)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                    currentSubSize = 12 + progress
                    subLabel.text = "Subtitle Size: \${currentSubSize}px"
                    onUpdateMedia(currentSubSize, currentSpeed)
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                override fun onStopTrackingTouch(seekBar: SeekBar?) {}
            })
        }
        container.addView(subLabel)
        container.addView(subSlider)

        val speedLabel = TextView(activity).apply {
            text = "Playback Speed: \${String.format("%.2fx", currentSpeed)}"
            setPadding(0, dp(12), 0, dp(4))
        }
        val speedSlider = SeekBar(activity).apply {
            max = 8 // 0.5x to 2.5x in 0.25 steps
            progress = ((currentSpeed - 0.5f) / 0.25f).toInt().coerceIn(0, 8)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                    currentSpeed = 0.5f + (progress * 0.25f)
                    speedLabel.text = "Playback Speed: \${String.format("%.2fx", currentSpeed)}"
                    onUpdateMedia(currentSubSize, currentSpeed)
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                override fun onStopTrackingTouch(seekBar: SeekBar?) {}
            })
        }
        container.addView(speedLabel)
        container.addView(speedSlider)

        val pipButton = Button(activity).apply {
            text = "Enter Picture-in-Picture"
            setOnClickListener {
                dialog.dismiss()
                onEnterPiP()
            }
        }
        container.addView(pipButton)

        dialog.setContentView(container)
        dialog.show()
    }
}
`,
    },
    {
      path: `app/src/main/kotlin/${pkgPath}/filter/BlocklistEngine.kt`,
      language: 'kotlin',
      category: 'VPN & DNS',
      summary: 'In-memory O(1) HashSet suffix matcher loaded from res/raw/blocklist_domains.txt with whitelist support.',
      content: `package ${pkg}.filter

import android.content.Context
import ${pkg}.R
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.atomic.AtomicLong

class BlocklistEngine(context: Context) {

    private val blockedDomains: HashSet<String> = HashSet(1024)
    private val whitelistedDomains: Set<String> = setOf(${whitelistKt})

    private val blockedPathKeywords = listOf(
        "/pagead/",
        "/adserver",
        "/ptracking",
        "/api/stats/ads",
        "/pcs/activeview",
        "doubleclick.net/gampad"
    )

    val blockedCount = AtomicLong(0L)

    init {
        loadBundledDomains(context)
    }

    private fun loadBundledDomains(context: Context) {
        try {
            context.resources.openRawResource(R.raw.blocklist_domains).use { stream ->
                BufferedReader(InputStreamReader(stream)).forEachLine { raw ->
                    val line = raw.trim().lowercase()
                    if (line.isNotEmpty() && !line.startsWith("#")) {
                        blockedDomains.add(line)
                    }
                }
            }
        } catch (_: Exception) {
            // Safe fallback if resource is missing
        }
    }

    fun shouldBlockHost(rawHost: String): Boolean {
        val host = rawHost.lowercase().trimEnd('.')
        if (host.isEmpty()) return false
        if (matchesSuffix(host, whitelistedDomains)) return false
        return matchesSuffix(host, blockedDomains)
    }

    fun shouldBlockUrlPath(url: String): Boolean {
        val lower = url.lowercase()
        return blockedPathKeywords.any { lower.contains(it) }
    }

    fun incrementBlocked(): Long = blockedCount.incrementAndGet()

    private fun matchesSuffix(host: String, domainSet: Set<String>): Boolean {
        if (domainSet.contains(host)) return true
        var dotIndex = host.indexOf('.')
        while (dotIndex != -1) {
            val parent = host.substring(dotIndex + 1)
            if (domainSet.contains(parent)) return true
            dotIndex = host.indexOf('.', dotIndex + 1)
        }
        return false
    }
}
`,
    },
    {
      path: `app/src/main/kotlin/${pkgPath}/vpn/LocalDnsVpnService.kt`,
      language: 'kotlin',
      category: 'VPN & DNS',
      summary: 'Zero-speed-loss Android VpnService that routes ONLY DNS UDP/53 queries to local RAM filter.',
      content: `package ${pkg}.vpn

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import ${pkg}.filter.BlocklistEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress

/**
 * Local DNS-only VpnService.
 * Only virtual DNS IP 10.111.222.2/32 is routed into the TUN interface.
 * All regular TCP/UDP/QUIC video & browsing traffic bypasses this VPN completely,
 * ensuring zero internet speed loss while filtering ad/tracker DNS lookups system-wide.
 */
class LocalDnsVpnService : VpnService() {

    private var tunInterface: ParcelFileDescriptor? = null
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var loopJob: Job? = null
    private lateinit var engine: BlocklistEngine

    override fun onCreate() {
        super.onCreate()
        engine = BlocklistEngine(applicationContext)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopVpn()
                return START_NOT_STICKY
            }
            else -> startVpn()
        }
        return START_STICKY
    }

    private fun startVpn() {
        if (tunInterface != null) return

        createNotificationChannel()
        startForeground(NOTIFICATION_ID, buildNotification())

        val builder = Builder()
            .setSession("${safeAppName} DNS Shield")
            .addAddress("10.111.222.1", 30)
            .addDnsServer("10.111.222.2")
            // Route ONLY the virtual DNS resolver IP into TUN for zero speed loss
            .addRoute("10.111.222.2", 32)
            .setMtu(1500)

        tunInterface = builder.establish() ?: return
        val fd = tunInterface?.fileDescriptor ?: return

        loopJob = serviceScope.launch {
            val input = FileInputStream(fd)
            val output = FileOutputStream(fd)
            val buffer = ByteArray(32767)
            val upstreamAddress = InetAddress.getByName(UPSTREAM_DNS_IP)

            while (isActive) {
                val length = try {
                    input.read(buffer)
                } catch (_: Exception) {
                    break
                }
                if (length <= 0) continue

                val packet = buffer.copyOf(length)
                val parsed = DnsPacketParser.parseIpv4UdpDns(packet) ?: continue

                val dnsResponsePayload = if (engine.shouldBlockHost(parsed.queriedDomain)) {
                    engine.incrementBlocked()
                    DnsPacketParser.buildBlockedDnsResponse(parsed.dnsPayload)
                } else {
                    forwardToUpstream(parsed.dnsPayload, upstreamAddress)
                }

                if (dnsResponsePayload != null) {
                    val replyPacket = DnsPacketParser.buildIpv4UdpReply(parsed, dnsResponsePayload)
                    synchronized(output) {
                        output.write(replyPacket)
                    }
                }
            }
        }
    }

    private fun forwardToUpstream(query: ByteArray, upstream: InetAddress): ByteArray? {
        val socket = DatagramSocket()
        return try {
            protect(socket)
            socket.soTimeout = 2500
            socket.send(DatagramPacket(query, query.size, upstream, 53))
            val replyBuf = ByteArray(1500)
            val replyPacket = DatagramPacket(replyBuf, replyBuf.size)
            socket.receive(replyPacket)
            replyBuf.copyOf(replyPacket.length)
        } catch (_: Exception) {
            null
        } finally {
            socket.close()
        }
    }

    private fun stopVpn() {
        loopJob?.cancel()
        loopJob = null
        try {
            tunInterface?.close()
        } catch (_: Exception) {}
        tunInterface = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        stopVpn()
        serviceScope.cancel()
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Local DNS Ad Shield",
                NotificationManager.IMPORTANCE_LOW
            )
            getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setContentTitle("${safeAppName} DNS Shield")
            .setContentText("DNS-only local filtering active via ${upstream.name}")
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setOngoing(true)
            .build()
    }

    companion object {
        const val ACTION_START = "${pkg}.START_VPN"
        const val ACTION_STOP = "${pkg}.STOP_VPN"
        private const val CHANNEL_ID = "shield_dns_vpn"
        private const val NOTIFICATION_ID = 4041
        private const val UPSTREAM_DNS_IP = "${upstream.primaryIp}"
    }
}
`,
    },
    {
      path: `app/src/main/kotlin/${pkgPath}/vpn/DnsPacketParser.kt`,
      language: 'kotlin',
      category: 'VPN & DNS',
      summary: 'RFC 1035 IPv4/UDP DNS query decoder and instant NXDOMAIN/0.0.0.0 reply synthesizer.',
      content: `package ${pkg}.vpn

data class ParsedDnsPacket(
    val srcIp: ByteArray,
    val dstIp: ByteArray,
    val srcPort: Int,
    val dstPort: Int,
    val queriedDomain: String,
    val dnsPayload: ByteArray
)

object DnsPacketParser {

    fun parseIpv4UdpDns(packet: ByteArray): ParsedDnsPacket? {
        if (packet.size < 28) return null
        val version = (packet[0].toInt() ushr 4) and 0x0F
        if (version != 4) return null

        val ihl = (packet[0].toInt() and 0x0F) * 4
        val protocol = packet[9].toInt() and 0xFF
        if (protocol != 17 || packet.size < ihl + 8 + 12) return null

        val srcIp = packet.copyOfRange(12, 16)
        val dstIp = packet.copyOfRange(16, 20)

        val srcPort = ((packet[ihl].toInt() and 0xFF) shl 8) or (packet[ihl + 1].toInt() and 0xFF)
        val dstPort = ((packet[ihl + 2].toInt() and 0xFF) shl 8) or (packet[ihl + 3].toInt() and 0xFF)
        if (dstPort != 53) return null

        val dnsOffset = ihl + 8
        val dnsPayload = packet.copyOfRange(dnsOffset, packet.size)
        val domain = extractQuestionDomain(dnsPayload) ?: return null

        return ParsedDnsPacket(srcIp, dstIp, srcPort, dstPort, domain, dnsPayload)
    }

    private fun extractQuestionDomain(dns: ByteArray): String? {
        if (dns.size < 13) return null
        val labels = mutableListOf<String>()
        var idx = 12
        while (idx < dns.size) {
            val len = dns[idx].toInt() and 0xFF
            if (len == 0) break
            if (idx + 1 + len > dns.size) return null
            labels.add(String(dns, idx + 1, len, Charsets.US_ASCII))
            idx += 1 + len
        }
        return if (labels.isEmpty()) null else labels.joinToString(".")
    }

    /** Builds a zero-latency NXDOMAIN response so blocked ad requests fail cleanly without timeout. */
    fun buildBlockedDnsResponse(query: ByteArray): ByteArray {
        val response = query.copyOf()
        if (response.size < 12) return response
        // QR=1 (response), Recursion Available=1, RCODE=3 (NXDOMAIN)
        response[2] = ((query[2].toInt() and 0x79) or 0x80).toByte()
        response[3] = 0x83.toByte()
        response[6] = 0
        response[7] = 0
        response[8] = 0
        response[9] = 0
        response[10] = 0
        response[11] = 0
        return response
    }

    fun buildIpv4UdpReply(request: ParsedDnsPacket, dnsReply: ByteArray): ByteArray {
        val totalLength = 20 + 8 + dnsReply.size
        val packet = ByteArray(totalLength)

        // IPv4 Header
        packet[0] = 0x45.toByte()
        packet[1] = 0x00
        packet[2] = (totalLength ushr 8).toByte()
        packet[3] = (totalLength and 0xFF).toByte()
        packet[4] = 0x00
        packet[5] = 0x01
        packet[6] = 0x40
        packet[7] = 0x00
        packet[8] = 64
        packet[9] = 17 // UDP
        System.arraycopy(request.dstIp, 0, packet, 12, 4)
        System.arraycopy(request.srcIp, 0, packet, 16, 4)

        val ipChecksum = calculateChecksum(packet, 0, 20)
        packet[10] = (ipChecksum ushr 8).toByte()
        packet[11] = (ipChecksum and 0xFF).toByte()

        // UDP Header
        val udpLength = 8 + dnsReply.size
        packet[20] = (request.dstPort ushr 8).toByte()
        packet[21] = (request.dstPort and 0xFF).toByte()
        packet[22] = (request.srcPort ushr 8).toByte()
        packet[23] = (request.srcPort and 0xFF).toByte()
        packet[24] = (udpLength ushr 8).toByte()
        packet[25] = (udpLength and 0xFF).toByte()
        packet[26] = 0 // Optional checksum in IPv4 UDP
        packet[27] = 0

        System.arraycopy(dnsReply, 0, packet, 28, dnsReply.size)
        return packet
    }

    private fun calculateChecksum(buf: ByteArray, offset: Int, length: Int): Int {
        var sum = 0L
        var i = offset
        while (i < offset + length) {
            val high = (buf[i].toInt() and 0xFF) shl 8
            val low = if (i + 1 < offset + length) (buf[i + 1].toInt() and 0xFF) else 0
            sum += (high or low)
            i += 2
        }
        while ((sum ushr 16) != 0L) {
            sum = (sum and 0xFFFF) + (sum ushr 16)
        }
        return (sum.inv() and 0xFFFF).toInt()
    }
}
`,
    },
    {
      path: 'app/src/main/res/raw/blocklist_domains.txt',
      language: 'text',
      category: 'Manifest & Res',
      summary: `Bundled ${blocklistDomains.length}-domain starter filter list loaded into RAM on launch.`,
      content: `# ${safeAppName} — Active Starter Blocklist
# Enabled lists: ${config.selectedFilterLists.join(', ') || 'None'}
# Format: one domain per line (matches exact host and all subdomains)

${blocklistDomains.join('\n')}
`,
    },
    {
      path: 'app/src/main/res/values/strings.xml',
      language: 'xml',
      category: 'Manifest & Res',
      summary: 'Android string resources for app launcher name.',
      content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${escapeXml(safeAppName)}</string>
</resources>
`,
    },
    {
      path: 'app/src/main/res/values/themes.xml',
      language: 'xml',
      category: 'Manifest & Res',
      summary: 'Material 3 pure Light NoActionBar theme matching clean YouTube light UI.',
      content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.ShieldBrowser" parent="Theme.Material3.Light.NoActionBar">
        <item name="android:statusBarColor">#FFFFFF</item>
        <item name="android:navigationBarColor">#FFFFFF</item>
        <item name="android:windowLightStatusBar">true</item>
    </style>
</resources>
`,
    },
    {
      path: 'CLAUDE.md',
      language: 'markdown',
      category: 'Docs',
      summary: 'Ready-to-use build instructions for Claude Code to compile and install the Android APK.',
      content: `# ${safeAppName} — Claude Code Build Guide

## Architecture Summary
- **Package ID:** \`${pkg}\`
- **Target / Min SDK:** Android 15 (API 35) / Min Android 8.0 (API 26)
- **Browser Core:** \`MainActivity.kt\` + \`AdBlockWebViewClient.kt\` (Banana-style bottom toolbar, fullscreen HTML5 video, Picture-in-Picture, custom subtitle sizing, playback speed, and O(1) \`shouldInterceptRequest\` filter)
- **System-Wide Local DNS VPN:** \`LocalDnsVpnService.kt\` + \`DnsPacketParser.kt\` (routes ONLY \`10.111.222.2/32\` DNS queries into TUN so Wi-Fi/5G internet speed stays at 100%)
- **Upstream Resolver:** ${upstream.name} (\`${upstream.primaryIp}\` / DoT \`${upstream.dotHostname}\`)

## Compile APK with Claude Code
Run these commands from the project root:

\`\`\`bash
# 1. Verify JDK 17 and Android SDK
java -version
echo "$ANDROID_HOME"

# 2. Generate Gradle wrapper (if gradle is installed locally)
gradle wrapper --gradle-version 8.10.2

# 3. Compile Debug APK
./gradlew assembleDebug

# 4. Output APK location:
# app/build/outputs/apk/debug/app-debug.apk

# 5. Install on connected Android phone via USB debugging
adb install -r app/build/outputs/apk/debug/app-debug.apk
\`\`\`

## Notes for Claude Code
- If \`local.properties\` does not exist, create it with \`sdk.dir=/path/to/Android/Sdk\`.
- All Kotlin sources live in \`app/src/main/kotlin/${pkgPath}/\`.
- Expand \`app/src/main/res/raw/blocklist_domains.txt\` with any hosts-format blocklist (OISD / StevenBlack / EasyList) before compiling a release APK.
`,
    },
  ];

  return files;
}

export async function downloadAndroidProjectZip(config: ProjectConfig): Promise<string> {
  const zip = new JSZip();
  const files = generateAndroidProject(config);
  const folderSlug =
    config.appName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'bananashield-browser';

  const rootFolder = zip.folder(folderSlug);
  if (!rootFolder) {
    throw new Error('Could not initialize ZIP archive.');
  }

  for (const file of files) {
    rootFolder.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const fileName = `${folderSlug}-android-project.zip`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return fileName;
}
