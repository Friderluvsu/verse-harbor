# Verse Harbor

Verse Harbor is the anti-detect browser used by Verse. It is the official
[Camoufox](https://github.com/daijro/camoufox) release (a Firefox fork, MPL-2.0) with
only its look changed: the app name, the icon, the brand strings in `browser/omni.ja`
(every UI language), and enterprise policies plus an autoconfig block that hide what a
browser driven by Verse does not need: it keeps tabs, back / forward / reload, the address
bar and copy / paste, and hides menus, shortcuts and context-menu items for settings, history,
bookmarks, sidebars, extensions, AI, help and about, plus default-browser offers, launch at login,
accounts and about:support / about:profiles. The browser code,
fonts and fingerprint engine are left exactly as Camoufox ships them.

## Downloads

Every release carries one archive per platform and a `SHA256SUMS` file:

| Platform | Archive |
|---|---|
| macOS, Apple Silicon | `verse-harbor-<build>-mac-arm64.zip` |
| Windows, x64 | `verse-harbor-<build>-win-x86_64.zip` |

Verse downloads the archive for its platform, checks the SHA-256 and unpacks it once per computer.

## Building

```
node build.cjs mac-arm64     # on macOS (uses ditto, plutil, codesign)
node build.cjs win-x86_64    # needs: npm install resedit
```

Or on GitHub runners, uploading to an existing (draft) release:

```
gh workflow run release.yml -f tag=<release tag>
```

`build.cjs` downloads the pinned Camoufox release, applies the branding and writes
`dist/verse-harbor-<build>-<target>.zip` plus `dist/SHA256SUMS`.

## License

The browser is Camoufox, which is Firefox: Mozilla Public License 2.0 (see `LICENSE`).
Source code: https://github.com/daijro/camoufox. The branding script in this repository is
under the same license.
