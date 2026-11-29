#!/usr/bin/env node
'use strict';

// Builds the Verse Harbor archives from the official Camoufox release (https://github.com/daijro/camoufox,
// MPL-2.0). Only the look changes: app name, icon, brand strings in browser/omni.ja (every locale),
// enterprise policies + an autoconfig block that hide browser-vendor menus, and the Verse colours,
// new-tab wallpaper and UI prefs (resources/browser, loaded by the same block; browser chrome only).
// The browser code, fonts and fingerprint config are left exactly as Camoufox ships them.
//
//   node build.cjs mac-arm64 [--from <unpacked Camoufox folder>]   (run on macOS: needs codesign/ditto)
//   node build.cjs win-x86_64                                      (needs the `resedit` package)
//
// Output: dist/verse-harbor-<build>-<target>.zip and its SHA-256 in dist/SHA256SUMS.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const CAMOUFOX_BUILD = '158.0.1-beta.41';
const PRODUCT_NAME = 'Verse Harbor';
const BRAND_VERSION = 8;
// The browser's own file carries the product name (camoufox / camoufox.exe upstream).
const MAC_EXECUTABLE = PRODUCT_NAME;
const WIN_EXECUTABLE = PRODUCT_NAME + '.exe';
// Stock Firefox files Verse never uses: private-window launcher, notification and native-messaging
// helpers, the Start-menu tile manifests, the desktop launcher and the updater's file lists.
const WIN_UNUSED = [
  'private_browsing.exe', 'private_browsing.VisualElementsManifest.xml', 'firefox.VisualElementsManifest.xml',
  'notification-helper.exe', 'nmhproxy.exe', 'desktop-launcher', 'removed-files', 'precomplete',
];
const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const UPSTREAM = {
  'mac-arm64': `camoufox-${CAMOUFOX_BUILD}-mac.arm64.zip`,
  'win-x86_64': `camoufox-${CAMOUFOX_BUILD}-win.x86_64.zip`,
};
const LEGACY_BRAND_FILES = [
  'chrome/en-US/locale/branding/brand.dtd',
  'chrome/en-US/locale/branding/brand.properties',
];
// Every UI language gets the same brand terms (stock locales other than en-US say Firefox / Mozilla).
const BRAND_FTL = `-brand-shorter-name = ${PRODUCT_NAME}
-brand-short-name = ${PRODUCT_NAME}
-brand-shortcut-name = ${PRODUCT_NAME}
-brand-full-name = ${PRODUCT_NAME}
-brand-product-name = ${PRODUCT_NAME}
-vendor-short-name = ${PRODUCT_NAME}
trademarkInfo = { " " }
`;

// Keep in sync with VENDOR_POLICIES / CFG_MARKER / CFG_BLOCK in Verse src/services/browserEngine/camoufoxBranding.js.
// Browser chrome only: no default-browser offers, launch at login, accounts, AI, help/about menus.
const VENDOR_POLICIES = {
  DefaultBrowserSettingEnabled: false,
  DontCheckDefaultBrowser: true,
  DisableDefaultBrowserAgent: true,
  DisableLaunchOnLogin: true,
  DisableAccounts: true,
  DisableFirefoxAccounts: true,
  DisableFeedbackCommands: true,
  DisableProfileRefresh: true,
  DisableProfileImport: true,
  DisableSafeMode: true,
  BlockAboutSupport: true,
  BlockAboutProfiles: true,
  SkipTermsOfUse: true,
  IPProtectionAvailable: false,
  GenerativeAI: { Enabled: false, Chatbot: false, SmartWindow: false, LinkPreviews: false, TabGroups: false, Locked: true },
  // Camoufox ships no search engine («None»); the address bar searches DuckDuckGo instead. Which
  // engine the browser uses is not visible to websites. Search suggestions stay off (camoufox.cfg).
  SearchEngines: {
    Remove: ['Google', 'Bing', 'Amazon.com', 'eBay', 'Twitter', 'Wikipedia (en)', 'None'],
    Add: [{ Name: 'DuckDuckGo', Alias: '@ddg', Method: 'GET', URLTemplate: 'https://duckduckgo.com/?q={searchTerms}' }],
    Default: 'DuckDuckGo',
  },
  UserMessaging: {
    WhatsNew: false, ExtensionRecommendations: false, FeatureRecommendations: false, UrlbarInterventions: false,
    SkipOnboarding: true, MoreFromMozilla: false, FirefoxLabs: false, Locked: true,
  },
};
const CFG_MARKER = '// Verse Harbor: minimal UI v4';
// Minimal browser for Verse: tabs, back / forward / reload, the address bar, copy / paste. Menus,
// shortcuts and context-menu items that lead elsewhere (settings, history, bookmarks, sidebars,
// extensions, AI, help, about, save / print, private windows) are hidden or disabled through
// `hidden` / `disabled`, which the native macOS menus also read. Elements stay in the DOM (Firefox
// code looks them up). Browser chrome only; an error in autoconfig would stop the browser from
// starting, so everything is caught.
const CFG_BLOCK = `
${CFG_MARKER}
(function () {
  try {
    const HIDE = [
      "view-menu", "history-menu", "bookmarksMenu", "profiles-menu", "tools-menu", "helpMenu",
      "aboutName", "aboutSeparator", "menu_setAsDefault", "menu_referralsPage", "menu_preferences", "menu_settings",
      "menu_newUserContext", "menu_newAIWindow", "menu_newClassicWindow", "menu_newPrivateWindow", "menu_openFile",
      "menu_savePage", "menu_printSetup", "menu_print", "menu_importFromAnotherBrowser", "goOfflineMenuitem",
      "appMenu-help-button2"
    ];
    const DISABLE = [
      "key_openAddons", "key_openDownloads", "key_savePage", "printKb", "openFileKb", "showAllHistoryKb", "key_gotoHistory",
      "addBookmarkAsKb", "bookmarkAllTabsKb", "manBookmarkKb", "viewBookmarksSidebarKb", "viewBookmarksToolbarKb",
      "toggleSidebarKb", "viewGenaiChatSidebarKb", "viewOpenTabsSidebarKb", "key_viewSource", "key_viewSourceSafari",
      "key_viewInfo", "key_privatebrowsing", "key_screenshot", "key_sanitize", "key_sanitize_mac", "key_toggleReaderMode",
      "key_togglePictureInPicture", "key_aboutProcesses", "key_preferencesCmdMac", "key_addTabSplitView"
    ];
    const KEEP = {
      contentAreaContextMenu: new Set([
        "context-back", "context-forward", "context-reload", "context-stop", "context-openlinkintab", "context-openlink",
        "context-copylink", "context-copyemail", "context-copyphone", "context-copyimage-contents", "context-copyimage",
        "context-undo", "context-redo", "context-cut", "context-copy", "context-paste", "context-paste-no-formatting",
        "context-delete", "context-selectall"
      ]),
      tabContextMenu: new Set([
        "context_openANewTab", "context_reloadTab", "context_reloadSelectedTabs", "context_duplicateTab",
        "context_closeTab", "context_closeOtherTabs", "context_undoCloseTab"
      ])
    };
    const BLOCK = new Set([
      "toolbar-context-menu", "new-tab-button-popup", "pageActionContextMenu", "unified-extensions-context-menu",
      "customizationPanelItemContextMenu", "customizationPaletteItemContextMenu", "placesContext"
    ]);
    function trimSeparators(menu) {
      let prev = null;
      for (const child of menu.children) {
        if (child.hidden) continue;
        if (child.localName == "menuseparator") {
          if (!prev || prev.localName == "menuseparator") child.hidden = true; else prev = child;
        } else {
          prev = child;
        }
      }
      if (prev && prev.localName == "menuseparator") prev.hidden = true;
    }
    // Browser pages Verse users never need are closed outright (the same blocker the BlockAbout*
    // policies use; it only refuses about:/chrome: documents, websites cannot load them anyway).
    const PAGES = [
      "about:preferences", "about:settings", "about:addons", "about:config", "about:logins", "about:downloads",
      "about:debugging", "about:policies", "about:protections", "about:processes", "about:certificate",
      "about:firefoxview"
    ];
    // Not about:telemetry / about:profiling / about:serviceworkers: blocking one of them stops
    // Playwright from attaching to the browser (launch times out).
    // Look and defaults travel inside the browser (verse/ next to this file): colours for the browser
    // window, the new-tab wallpaper and UI prefs. Locked prefs win over the profile's user.js.
    const PREFS = {
      "toolkit.legacyUserProfileCustomizations.stylesheets": false,
      "browser.toolbars.bookmarks.visibility": "never",
      "browser.urlbar.quickactions.enabled": false,
      "browser.urlbar.suggest.quickactions": false,
      "browser.urlbar.secondaryActions.featureGate": false,
      "browser.netError.illustration.enabled": false,
      "browser.newtabpage.activity-stream.showSearch": false,
      "browser.newtabpage.activity-stream.showSponsored": false,
      "browser.newtabpage.activity-stream.showSponsoredTopSites": false,
      "browser.newtabpage.activity-stream.feeds.topsites": false,
      "browser.newtabpage.activity-stream.feeds.section.topstories": false,
      "browser.newtabpage.activity-stream.feeds.section.highlights": false,
      "browser.newtabpage.activity-stream.feeds.snippets": false,
      "browser.newtabpage.activity-stream.showWeather": false
    };
    for (const name in PREFS) { try { lockPref(name, PREFS[name]); } catch (e) {} }
    let lookDir = "";
    try {
      const dir = Services.dirsvc.get("GreD", Ci.nsIFile);
      dir.append("verse");
      if (dir.exists()) lookDir = Services.io.newFileURI(dir).spec;
    } catch (e) {}
    if (lookDir) {
      try {
        const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
        sss.loadAndRegisterSheet(Services.io.newURI(lookDir + "content.css"), sss.USER_SHEET);
      } catch (e) {}
    }
    Services.obs.addObserver(function () {
      try {
        const helpers = ChromeUtils.importESModule("resource://gre/modules/PoliciesHelpers.sys.mjs");
        for (const page of PAGES) helpers.blockAboutPage(null, page);
      } catch (e) {}
    }, "final-ui-startup");
    Services.obs.addObserver(function (win) {
      try {
        win.addEventListener("DOMContentLoaded", function () {
          try {
            const doc = win.document;
            for (const id of HIDE) { const el = doc.getElementById(id); if (el) el.setAttribute("hidden", "true"); }
            for (const id of DISABLE) { const el = doc.getElementById(id); if (el) el.setAttribute("disabled", "true"); }
            if (lookDir && doc.documentURI == "chrome://browser/content/browser.xhtml") {
              win.windowUtils.loadSheetUsingURIString(lookDir + "chrome.css", win.windowUtils.USER_SHEET);
            }
          } catch (e) {}
        }, { once: true });
        // Bubble phase on the window: runs after the menu's own popupshowing code filled it.
        win.addEventListener("popupshowing", function (event) {
          try {
            const menu = event.target;
            if (BLOCK.has(menu.id)) { event.preventDefault(); return; }
            const keep = KEEP[menu.id];
            if (!keep) return;
            for (const child of menu.children) {
              if (child.localName != "menuseparator" && !keep.has(child.id)) child.hidden = true;
            }
            trimSeparators(menu);
          } catch (e) {}
        });
      } catch (e) {}
    }, "chrome-document-global-created");
  } catch (e) {}
})();
`;

function sh(cmd, args, options) {
  return execFileSync(cmd, args, Object.assign({ stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 }, options || {}));
}

// The chrome://branding icons stay stock: that folder is content-accessible, so a site could hash them.
function rebrandOmni(omni) {
  const listing = sh('unzip', ['-Z1', omni]).toString().split('\n');
  const ftl = listing.filter((f) => /^localization\/[^/]+\/branding\/brand\.ftl$/.test(f));
  const legacy = LEGACY_BRAND_FILES.filter((f) => listing.includes(f));
  const files = legacy.concat(ftl);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-omni-'));
  try {
    sh('unzip', ['-q', '-o', omni].concat(files, ['-d', tmp]));
    for (const file of legacy) {
      const full = path.join(tmp, file);
      fs.writeFileSync(full, fs.readFileSync(full, 'utf8').replace(/Mozilla Firefox|Camoufox|Firefox/g, PRODUCT_NAME));
    }
    for (const file of ftl) fs.writeFileSync(path.join(tmp, file), BRAND_FTL);
    sh('zip', ['-q', '-X', omni].concat(files), { cwd: tmp });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// resDir holds distribution/ and camoufox.cfg (Contents/Resources on macOS, the exe folder on Windows).
function cleanVendorUi(resDir) {
  const policiesFile = path.join(resDir, 'distribution', 'policies.json');
  let doc = { policies: {} };
  try { doc = JSON.parse(fs.readFileSync(policiesFile, 'utf8')); } catch (_missing) { doc = { policies: {} }; }
  if (!doc.policies || typeof doc.policies !== 'object') doc.policies = {};
  Object.assign(doc.policies, VENDOR_POLICIES);
  fs.mkdirSync(path.dirname(policiesFile), { recursive: true });
  fs.writeFileSync(policiesFile, JSON.stringify(doc, null, 2) + '\n');
  const look = path.join(resDir, 'verse');
  fs.rmSync(look, { recursive: true, force: true });
  fs.mkdirSync(look);
  for (const name of fs.readdirSync(path.join(ROOT, 'resources', 'browser'))) {
    fs.copyFileSync(path.join(ROOT, 'resources', 'browser', name), path.join(look, name));
  }
  const cfg = path.join(resDir, 'camoufox.cfg');
  if (fs.existsSync(cfg)) {
    const text = fs.readFileSync(cfg, 'utf8');
    if (!text.includes(CFG_MARKER)) {
      const earlier = text.indexOf('\n// Verse Harbor: ');
      fs.writeFileSync(cfg, (earlier >= 0 ? text.slice(0, earlier) : text) + CFG_BLOCK);
    }
  }
}

function brandMac(dir) {
  const original = path.join(dir, 'Camoufox.app');
  const app = path.join(dir, PRODUCT_NAME + '.app');
  if (fs.existsSync(original)) fs.renameSync(original, app);
  const plist = path.join(app, 'Contents', 'Info.plist');
  fs.copyFileSync(path.join(ROOT, 'resources', 'verse-browser.icns'), path.join(app, 'Contents', 'Resources', 'firefox.icns'));
  const strings = path.join(app, 'Contents', 'Resources', 'en.lproj', 'InfoPlist.strings');
  if (fs.existsSync(strings)) fs.writeFileSync(strings, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`CFBundleName = "${PRODUCT_NAME}";\n`, 'utf16le')]));
  sh('plutil', ['-replace', 'CFBundleName', '-string', PRODUCT_NAME, plist]);
  sh('plutil', ['-replace', 'CFBundleDisplayName', '-string', PRODUCT_NAME, plist]);
  try { sh('plutil', ['-remove', 'CFBundleIconName', plist]); } catch (_absent) { }
  const macos = path.join(app, 'Contents', 'MacOS');
  if (fs.existsSync(path.join(macos, 'camoufox'))) fs.renameSync(path.join(macos, 'camoufox'), path.join(macos, MAC_EXECUTABLE));
  sh('plutil', ['-replace', 'CFBundleExecutable', '-string', MAC_EXECUTABLE, plist]);
  rebrandOmni(path.join(app, 'Contents', 'Resources', 'browser', 'omni.ja'));
  cleanVendorUi(path.join(app, 'Contents', 'Resources'));
  sh('codesign', ['--force', '--deep', '-s', '-', app]);
  sh('codesign', ['--verify', '--deep', '--strict', app]);
}

// A PNG-compressed 256 px entry is a valid .ico for Windows Vista and later.
function icoFromPng(png) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
  header.writeUInt8(0, 6); header.writeUInt8(0, 7); header.writeUInt8(0, 8); header.writeUInt8(0, 9);
  header.writeUInt16LE(1, 10); header.writeUInt16LE(32, 12); header.writeUInt32LE(png.length, 14); header.writeUInt32LE(22, 18);
  return Buffer.concat([header, png]);
}

function brandWindows(dir) {
  const ResEdit = require('resedit');
  const exePath = path.join(dir, WIN_EXECUTABLE);
  if (fs.existsSync(path.join(dir, 'camoufox.exe'))) fs.renameSync(path.join(dir, 'camoufox.exe'), exePath);
  for (const name of WIN_UNUSED) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);
  const icon = ResEdit.Data.IconFile.from(icoFromPng(fs.readFileSync(path.join(ROOT, 'resources', 'icon-256.png'))));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const ids = groups.length ? groups.map((group) => group.id) : [1];
  const lang = groups.length ? groups[0].lang : 1033;
  for (const id of ids) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, icon.icons.map((item) => item.data));
  }
  // Task Manager and the taskbar show FileDescription.
  for (const info of ResEdit.Resource.VersionInfo.fromEntries(res.entries)) {
    for (const language of info.getAllLanguagesForStringValues()) {
      info.setStringValues(language, { FileDescription: PRODUCT_NAME, ProductName: PRODUCT_NAME });
    }
    info.outputToResourceEntries(res.entries);
  }
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  rebrandOmni(path.join(dir, 'browser', 'omni.ja'));
  cleanVendorUi(dir);
}

function download(file, target) {
  const url = `https://github.com/daijro/camoufox/releases/download/v${CAMOUFOX_BUILD}/${file}`;
  console.log('download', url);
  sh('curl', ['-fL', '--retry', '3', '-o', target, url], { stdio: 'inherit' });
}

function main() {
  const target = process.argv[2];
  if (!UPSTREAM[target]) throw new Error('target: ' + Object.keys(UPSTREAM).join(' | '));
  const fromIndex = process.argv.indexOf('--from');
  fs.mkdirSync(DIST, { recursive: true });
  const work = fromIndex > 0 ? path.resolve(process.argv[fromIndex + 1]) : path.join(ROOT, 'work', target);
  if (fromIndex < 0) {
    fs.rmSync(work, { recursive: true, force: true });
    fs.mkdirSync(work, { recursive: true });
    const archive = path.join(ROOT, 'work', UPSTREAM[target]);
    if (!fs.existsSync(archive)) download(UPSTREAM[target], archive);
    if (target.startsWith('mac')) sh('ditto', ['-x', '-k', archive, work]); else sh('unzip', ['-q', archive, '-d', work]);
    fs.rmSync(archive, { force: true });
  }
  if (target.startsWith('mac')) brandMac(work); else brandWindows(work);
  fs.writeFileSync(path.join(work, '.verse-branded'), JSON.stringify({ version: BRAND_VERSION, name: PRODUCT_NAME }));
  const out = path.join(DIST, `verse-harbor-${CAMOUFOX_BUILD}-${target}.zip`);
  fs.rmSync(out, { force: true });
  // ditto keeps the .app symlinks and signature; the app unpacks with ditto (macOS) or tar.exe (Windows).
  if (target.startsWith('mac')) sh('ditto', ['-c', '-k', work, out]); else sh('zip', ['-q', '-r', '-X', out, '.'], { cwd: work });
  const sum = crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex');
  const sums = path.join(DIST, 'SHA256SUMS');
  const lines = (fs.existsSync(sums) ? fs.readFileSync(sums, 'utf8').split('\n') : []).filter((line) => line && !line.endsWith(path.basename(out)));
  fs.writeFileSync(sums, lines.concat(`${sum}  ${path.basename(out)}`).join('\n') + '\n');
  console.log(out, fs.statSync(out).size, sum);
}

main();
