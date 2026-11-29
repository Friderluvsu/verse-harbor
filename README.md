# Verse Harbor

The browser Verse runs accounts in. Verse downloads it once per computer, checks the SHA-256
and drives it; it has tabs, back / forward / reload and the address bar (DuckDuckGo search),
and nothing else.

## Downloads

Every release carries one archive per platform and a `SHA256SUMS` file:

| Platform | Archive |
|---|---|
| macOS, Apple Silicon | `verse-harbor-<build>-mac-arm64.zip` |
| Windows, x64 | `verse-harbor-<build>-win-x86_64.zip` |

## Releases

Releases are built on GitHub runners by `.github/workflows/release.yml`:

```
gh workflow run release.yml -f tag=v<build>-verse.<n>
```

The workflow builds both archives, uploads them to a draft release, downloads them back
without a token to check every SHA-256, and only then publishes the release. Every push also
runs `.github/workflows/ci.yml` (syntax and resource checks).

Local build (`dist/` gets the archive and `SHA256SUMS`):

```
node build.cjs mac-arm64     # on macOS (uses ditto, plutil, codesign)
node build.cjs win-x86_64    # needs: npm install resedit
```

`resources/browser/` holds the window colours, the new-tab wallpaper and the icon; they ship
inside the browser and are loaded by its startup configuration.

## License

Mozilla Public License 2.0 (see `LICENSE`). Verse Harbor is built from Firefox via
[Camoufox](https://github.com/daijro/camoufox); their source code is available there.
