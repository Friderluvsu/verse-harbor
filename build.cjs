#!/usr/bin/env node
'use strict';

// Builds the Verse Harbor archives from the official Camoufox release (https://github.com/daijro/camoufox,
// MPL-2.0). Only the look changes: app name, icon and the three brand string files in browser/omni.ja.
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
const BRAND_VERSION = 3;
const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const UPSTREAM = {
  'mac-arm64': `camoufox-${CAMOUFOX_BUILD}-mac.arm64.zip`,
  'win-x86_64': `camoufox-${CAMOUFOX_BUILD}-win.x86_64.zip`,
};
const BRAND_FILES = [
  'chrome/en-US/locale/branding/brand.dtd',
  'chrome/en-US/locale/branding/brand.properties',
  'localization/en-US/branding/brand.ftl',
];

function sh(cmd, args, options) {
  return execFileSync(cmd, args, Object.assign({ stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 }, options || {}));
}

function rebrandOmni(omni) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-omni-'));
  try {
    sh('unzip', ['-q', '-o', omni].concat(BRAND_FILES, ['-d', tmp]));
    for (const file of BRAND_FILES) {
      const full = path.join(tmp, file);
      fs.writeFileSync(full, fs.readFileSync(full, 'utf8').replace(/Camoufox/g, PRODUCT_NAME));
    }
    sh('zip', ['-q', '-X', omni].concat(BRAND_FILES), { cwd: tmp });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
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
  const omni = path.join(app, 'Contents', 'Resources', 'browser', 'omni.ja');
  const branded = sh('unzip', ['-p', omni, BRAND_FILES[2]]).toString().includes(PRODUCT_NAME);
  if (!branded) rebrandOmni(omni);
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
  const exePath = path.join(dir, 'camoufox.exe');
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);
  const icon = ResEdit.Data.IconFile.from(icoFromPng(fs.readFileSync(path.join(ROOT, 'resources', 'icon-256.png'))));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const ids = groups.length ? groups.map((group) => group.id) : [1];
  const lang = groups.length ? groups[0].lang : 1033;
  for (const id of ids) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, icon.icons.map((item) => item.data));
  }
  // Task Manager and the taskbar show FileDescription; the file name stays camoufox.exe.
  for (const info of ResEdit.Resource.VersionInfo.fromEntries(res.entries)) {
    for (const language of info.getAllLanguagesForStringValues()) {
      info.setStringValues(language, { FileDescription: PRODUCT_NAME, ProductName: PRODUCT_NAME });
    }
    info.outputToResourceEntries(res.entries);
  }
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  rebrandOmni(path.join(dir, 'browser', 'omni.ja'));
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
