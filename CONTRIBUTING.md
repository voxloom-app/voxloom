# Contributing to Voxloom

[Back to Voxloom](README.md)

## Local setup

Use Node 24, matching CI, and install the locked dependencies:

```sh
npm ci
npm run dev
```

Open `http://localhost:1420`. The browser preview uses synthetic capture,
transcription and focused-window shortcuts, and clears session state on reload
(the interface-language preference is retained locally).
It cannot complete real guided setup or verify native microphone, permissions,
inference or insertion. Development scenario controls are excluded from
production builds.

The desktop app persists Settings, History and the Word dictionary in app data.
See [Privacy](PRIVACY.md) before working with real user data, and follow the
[store compatibility rules](#store-backwards-compatibility-rule) below.

## macOS desktop

The parent app requires macOS 13.1 or later. Its system WKWebView needs the
WebKit features available with Safari 16.2, including `color-mix()`, `:has()`,
`Array.prototype.at()` and `inert`. The minimum is declared in
`src-tauri/tauri.conf.json` → `bundle.macOS.minimumSystemVersion`.

Install Rust, the macOS/Xcode build tools and CMake. To run the desktop shell
without real Whisper linkage:

```sh
npm run tauri -- dev
```

For local Whisper transcription:

```sh
brew install cmake # if missing
npm run tauri -- dev -- --features whisper
```

Models still require an explicit download in the app. See
[Models and word dictionary](docs/models.md) for engine behavior and limits.

### Parakeet helper

Parakeet requires Apple Silicon/macOS 14+ and a Swift 6.2+ build toolchain.
Build the helper first, substituting the target architecture as needed:

```sh
bash scripts/release/build-parakeet-worker.sh aarch64-apple-darwin
npm run tauri -- dev -- --features whisper
```

### Packaged app and permissions

Development runs under a Tauri helper, so macOS may attribute Microphone
permission to your terminal rather than Voxloom. Use a packaged app to check
its actual permission identity:

```sh
# Microphone/UI smoke build; no real Whisper inference or bundled sidecars.
npm run tauri -- build --bundles app

# Whisper-enabled build; still not a complete worker-equipped release.
npm run tauri -- build --bundles app -- --locked --features whisper

npm run macos:assert-entitlements
```

Without an explicit target or custom target directory, the app is at
`src-tauri/target/release/bundle/macos/Voxloom.app`. After opening it and
requesting microphone access, check that Voxloom appears in System Settings →
Privacy & Security → Microphone. Accessibility is also required; Input
Monitoring is not used.

The ad-hoc signing identity (`"-"`) ensures Tauri embeds
`src-tauri/Entitlements.plist`. If the entitlement check fails,
`npm run macos:assert-entitlements -- --repair` re-signs the app. Developer ID
configuration and notarization are described in [macOS signing](docs/macos-signing.md).
Changing signing identity can affect existing permission grants.

### Complete release-style build

Use the worker-aware scripts to include both cleanup and Parakeet helpers,
with their notices. A plain Whisper-enabled Tauri build omits these sidecars.
For a universal build, install both Rust targets first:

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
bash scripts/release/build-macos.sh universal-apple-darwin
bash scripts/release/bundle-macos.sh universal-apple-darwin
```

The first script compiles without Apple signing variables. The second bundles
without compiling and uses the configured signing/notarization credentials,
or ad-hoc signing when they are absent. Explicit-target output is under
`src-tauri/target/<target>/release/bundle/` unless `CARGO_TARGET_DIR` overrides it.
Building an app is separate from installing it or changing OS permissions.

## Checks

Frontend checks, after `npm ci`:

```sh
PLAYWRIGHT_BROWSERS_PATH=.playwright-browsers npx playwright install chromium
npm run lint
npm run typecheck
npm run test:unit
npm run build
npm run test:e2e
npm run test:e2e:release
```

`npm run build` also runs TypeScript checking. ESLint uses single-quoted
ordinary strings and semicolons in JS/TS; JSX attribute quotes remain double.
The release browser suite serves the production build rather than dev scenarios.

Native app checks, on a host with the required platform dependencies:

```sh
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib
cargo test --manifest-path src-tauri/Cargo.toml --locked --features whisper --lib
```

Worker checks (the Rust worker has its own lockfile; Swift tests use mocked
loaders and do not download weights):

```sh
cargo test --manifest-path src-tauri/worker/Cargo.toml --locked
swift test --package-path src-tauri/parakeet-worker --disable-automatic-resolution
```

The [main CI workflow](.github/workflows/ci.yml) covers browser checks, Rust
checks/tests, Whisper-feature builds, both helpers and Cargo audits, including
macOS native tests. The [Windows workflow](.github/workflows/windows.yml)
checks/builds native x64 MSVC code with CPU Whisper; it does not launch the
app, provision models or prove working end-to-end Windows dictation.

Automated checks do not establish live microphone, Accessibility, shortcut,
insertion or permission behavior. Report those on-device checks separately.
For documentation-only changes, check links, commands, Markdown rendering and
`git diff --check`; a full app build is not needed.

## Interface languages

Settings → Appearance → **App language** changes the interface immediately:
System, English, Français, Español, Deutsch, Italiano, Português (Brasil), 日本語,
한국어, 简体中文, 繁體中文, Polski, Nederlands, Українська, Русский,
Bahasa Indonesia, हिन्दी, বাংলা, ਪੰਜਾਬੀ (ਗੁਰਮੁਖੀ), العربية, اردو or پنجابی (شاہ مکھی).
It does not change the speech model, dictation language, cleanup prompts,
stored shortcut tokens or user content.
System matches the ordered browser/WebView language list, canonicalizing tags
case-insensitively. Each candidate tries an exact supported tag before a
language fallback, including regional German/Italian (`de-AT`, `it-CH`).
Portuguese (`pt` and currently unsupported variants such as `pt-PT`) falls back
to the available Brazilian catalog, `pt-BR`; the original preference is never
rewritten. A future exact regional catalog must take precedence over that
fallback. Japanese and Korean regional tags resolve to `ja` and `ko`.
Polish, Dutch, Ukrainian and Russian regional tags resolve case-insensitively
to `pl`, `nl`, `uk` and `ru` (for example `PL-pl`, `nl-BE`, `uk-UA`, `ru-KZ`).
Explicit `Latn` scripts are supported for Polish/Dutch and `Cyrl` scripts for
Ukrainian/Russian, including regional tags and extensions. An unsupported
explicit script such as `pl-Cyrl`, `nl-Arab`, `uk-Latn` or `ru-Latn` preserves
the exact saved preference but displays English, without trying System languages.
System skips unsupported-script candidates in its original order. Formatting
uses a matching system region/extensions only when its script also matches
the available catalog; it never borrows an unsupported explicit script.
Indonesian, Hindi and Bengali regional tags resolve to `id`, `hi` and `bn`.
Their explicit supported scripts are `Latn`, `Deva` and `Beng`; unsupported
explicit scripts preserve the saved preference but display English.
Punjabi uses explicit or inferred script: `pa` and `pa-IN` resolve to `pa-Guru`,
while `pa-PK` infers Arabic script and resolves to `pa-Arab` (Shahmukhi). Explicit script wins over
region (`pa-Guru-PK` resolves to Gurmukhi; `pa-Arab-IN` resolves to Shahmukhi). Unsupported
scripts such as `pa-Latn` and `pa-Zzzz` display English for an explicit
saved choice, without trying System; System skips them in original order.
The Gurmukhi catalog is script-only, not India-only: formatting retains matching
Gurmukhi system regions and Unicode extensions, including `pa-Guru-PK`, but
never borrows Arabic-script formatting. Shahmukhi likewise retains matching Arabic-script
regions/extensions, including `pa-Arab-IN`, and never borrows Gurmukhi formatting.
Arabic and Urdu regional tags resolve to `ar` and `ur`; explicit scripts must be
`Arab`. Unsupported scripts fall back to English for explicit choices and are skipped
in ordered System matching. These interface choices do not add speech-model languages.
Chinese uses `Intl.Locale` likely subtags: bare `zh` and `zh-CN`, `zh-SG`,
`zh-MY` resolve to `zh-Hans`; `zh-TW`, `zh-HK`, `zh-MO` resolve to `zh-Hant`.
An explicit script takes precedence over the region (`zh-Hans-TW` stays Hans,
`zh-Hant-CN` stays Hant), including case-insensitive tags with extensions.
An unsupported Chinese script such as `zh-Latn` is preserved as a preference,
but an explicit unsupported tag falls back to English, independently of System
languages. In System mode, unsupported candidates are skipped in order.
Unmatched languages fall back to English. Language-only catalogs use
the matching system region for date/number formatting when available. Chinese
script-only catalogs use system tags with a matching explicit or inferred script,
retaining their region and extensions (including `zh-Hans-TW` and `zh-Hant-CN`).
A regional catalog uses its own region, so `pt-BR` never borrows `pt-PT` formatting.

The catalogs in `src/i18n/locales/` are local plain data with no network
translation service or additional runtime dependency. English source messages
are their stable keys; English renders those keys verbatim. French defines the
message inventory and the other catalogs must use the same keys.
Keep interpolation names identical across all languages. `localeCatalogs.test.ts`
checks key/placeholder parity, nonempty entries and extracted literal coverage.

When adding or updating copy:

1. Translate presentation only, with `useT()` in React and `t()` in display-only
   helpers. Use complete messages with named placeholders for interpolations.
   Never pass transcripts, dictionary spellings, device names, model ids or
   licence text to the translator.
2. Keep values and decisions separate from labels. Native/controller messages
   remain canonical until rendered; existing compatibility frames in `i18n/index.ts`
   translate their known messages without modifying diagnostic or user values.
   Prefer structured status/reason fields for new behavior. Unknown native prose
   remains verbatim inside a localized technical-detail frame.
3. Use the `Intl` helpers in `i18n/format.ts` for dates, numbers, plural counts,
   sizes, percentages and durations. Do not cache an English formatter at module
   scope or build a plural by appending `s` to a translated noun.
   Arabic count nouns use all six `Intl.PluralRules` categories in
   `i18n/cardinalForms.ts`, including dual and fractional forms; the shared
   singular/plural catalog keys alone are not sufficient.
4. Extend the surface catalogs, catalog dispatch, supported-locale list and
   language names when adding a language. `uiLanguage` is an additive v2 setting: malformed
   values fall back to System, but well-formed unsupported tags must round-trip
   unchanged for compatibility with newer builds. The validated localStorage
   preference is a first-paint hint; durable settings remain authoritative.
5. Check main, standalone Settings, every guided step and the listen-only HUD.
   The main/Settings roots call `app_menu_set_locale({ locale })` with exactly
   `en`, `fr`, `es`, `de`, `it`, `pt-BR`, `ja`, `ko`, `zh-Hans`, `zh-Hant`, `pl`,
   `nl`, `uk`, `ru`, `id`, `hi`, `bn`, `pa-Guru`, `ar`, `ur` or `pa-Arab` as a
   string. Regional, differently cased or extended tags may resolve in the
   frontend but do not grant additional native command or HUD metadata authority.
   Keep its fixed native
   labels, `CFBundleLocalizations` and explicit `.lproj/InfoPlist.strings`
   resource destinations in sync. OS permission prompts follow the bundle/OS
   language, not this command. HUD locale metadata travels on existing
   `overlay:waveform` events;
   `ui:locale` updates an already mounted HUD without changing its capture state
   or granting it any native command authority.
6. Run the frontend gates above and both browser suites. The localization specs
   check French/Spanish, regional System matching, live switching, persistence,
   secondary roots, accessibility and minimum-size layout. Browser reports can
   be redirected with `PW_OUTPUT_DIR` and `PW_REPORT_DIR`. Some existing screenshot
   generators use the working directory: run them in an owned disposable
   working directory to avoid overwriting tracked screenshot baselines.
   `localization-expansion.spec.ts` reuses its text-ink and pairwise-overlap
   oracles for Polish/Dutch/Ukrainian/Russian and Indonesian/Hindi/Bengali/
   Punjabi Gurmukhi and Arabic/Urdu/Punjabi Shahmukhi at 640×620, dark/light, all main
   and standalone Settings panes, guided steps, live switching and drafts.
   Its providerless HUD checks use the production listening/result placements,
   Mac and non-Mac shortcut labels, delayed clocks and uncertain results, with
   actual rendered-font receipts. The new batch also covers both platform inputs
   for main/standalone Settings, setup and public Large text; component-only
   guided Large-text stress is explicitly distinguished from provider persistence.
   These browser platform branches do not prove
   native macOS or Windows behavior. `localization-rtl-public.spec.ts` runs in both
   canonical browser lanes and checks Arabic/Urdu/Shahmukhi System selection,
   persisted manual choices, live cross-root draft identity, mirrored Settings
   keyboard navigation and public Large text at 640×620. The RTL geometry and
   guided specs also check rail/drawer placement, attached History/dictionary
   threads, physical shortcut ordering and compact/wide cue chronology; guided
   scenario fixtures remain development-only. `localization-rtl-hud.spec.ts` and
   `localization-rtl-hud-width.spec.ts` also run in both lanes, checking all RTL
   locales/themes/platform branches, result/processing clocks and intrinsic
   wider-font centering without hidden waveform overflow or root scrolling.

Fluent-language review is separate from automated correctness checks. Machine-
drafted translations are allowed; check running-screen text fit and regressions,
and incorporate fluent-speaker terminology feedback when available.
English speech-practice examples intentionally stay English: changing interface
language does not make an English-only speech model multilingual. These interface
locales include mirrored RTL navigation, Settings paths, setup and HUD for Arabic,
Urdu and Shahmukhi. Physical keyboards and shortcut sequences retain LTR token order;
opaque interpolation values are directionally isolated only at presentation, and user
drafts/transcripts select their own direction without rewriting stored bytes. Connected
Arabic-script text has no Latin letter spacing. Browser checks do not establish
packaged WebView, native permission-
prompt language or VoiceOver acceptance; automated checks and fluent-speaker
review remain separate.

## Store backwards-compatibility rule

Voxloom keeps user data in stores (`settings.json`, `history.json`,
`dictionary.json`). History's inner JSON schema is independent of its
macOS/Windows encryption envelope. Any change to these stores must stay
backwards compatible:

1. **Every new setting or store field has a default.** A file written before
   the field existed must load with that default filled in.
2. **Older files are always read and migrated, never rejected.** Bump the
   file `version` when the shape changes, and add a migration from every
   earlier version. Never treat an older version as unreadable.
3. **Unknown keys in `settings.json`'s `settings` object are kept.** Other
   stores keep only known fields, so back up before any rewrite that drops
   data.
4. **Settings and dictionary may be reset only after a byte-exact backup
   succeeds.** History that can't be read is never written. With no backup,
   leave the file untouched.
5. **Add a test with a fixture from the previous version** (see
   `tests/fixtures/history-v2.json` and `tests/unit/historyVersionCompat.test.tsx`).
6. **Files from a newer or unknown version are left untouched and writes
   stay blocked.** A known sibling version (history v2) is migrated only
   after a backup.

Why: BUS-42. A history file saved in a newer sibling version by an unmerged branch was
rejected as unreadable, and History came up empty.

## History encryption and recovery

`history_load`, `history_save` and `store_backup({ store: 'history' })` keep
their existing call/result contract. The shared macOS/Windows native boundary
encrypts the entire serialized history document using ring AES-256-GCM. The
outer JSON has `format` =
`voxloom-history-encrypted`, `envelopeVersion` = 1, `algorithm` = `AES-256-GCM`,
`role` (`history` or `preservation`), a base64 12-byte nonce, and base64
ciphertext including the 16-byte tag. The fixed format/version/algorithm/role
header is authenticated. It deliberately has no inner `version` or `records`,
so older plaintext readers reject it. Unknown older **and** newer envelope
versions block reads/writes; none predates envelope v1 in a shipped format.
Inner history v1/v2, retention, settings hydration and error gates are unchanged.

Each seal uses a fresh OS-random 96-bit nonce under a random 256-bit key: a
probabilistic bounded-volume policy, not a deterministic uniqueness guarantee.
Raw key bytes are never stored beside history. On macOS, the dedicated file-Keychain generic
password uses service `com.voxloom.prototype.history`, account `encryption-key`,
and the default file Keychain resolved once for matching read/add operations.
The adapter uses restricted lookup and **add-only** creation; do not substitute
`set_generic_password` (an upsert), change ACLs, or delete/reset the item.
Read back and validate the persisted key before encrypting. Missing keys with
ciphertext/unknown encrypted artifacts must never trigger reprovisioning.

Windows stores a per-directory key in `history.key.dpapi`, with a versioned
outer header, bounded blob and unkeyed corruption checksum, and a current-user
DPAPI-protected inner domain/key/SHA-256 payload. The checksum is not a same-user
authentication boundary. `CryptProtectData`/`CryptUnprotectData` use UI-forbidden flags, never
machine-wide scope. Validate the full decrypted payload, not a particular
tamper error code. Clear and `LocalFree` native outputs on every exit. Publish
the protected blob add-only, flush and read back the persistent winner before
using it; never recreate a missing key when any encrypted artifact survives.
This is user-account protection, not an app ACL or a same-user malware boundary.

Native transactions use an OS-backed `history.lock`, revalidate the current
source/schema and run filesystem/protected-key work on blocking workers, not the UI
thread. New same-directory staging is exclusive and ciphertext-only (0600 on
macOS; inherited user app-data ACLs on Windows). Reject nonregular files,
reparse/symlink artifacts and hard links using opened-handle information.
Verify, sync and publish atomically. A post-publication persistence failure
means changed-but-durability-uncertain, not "nothing changed." The lock excludes
concurrent transactions but does not order incoming snapshots. The app provider
allows one history save in flight and retains only the newest pending snapshot,
so rapid deletes or retention changes cannot be overtaken by an older save.
Failures do not poison later requested saves. Unsent work is retired on provider
replacement/disable/unmount; there is no shutdown-flush guarantee. This is not
protection from independent writers or arbitrary same-user malware changing files
concurrently.

Keep native adapters separate from the shared codec/migration state machine.
macOS retains exclusive `renamex_np` publication and directory `fsync`.
Windows uses same-directory `MoveFileExW` (no copy fallback), with replacement
only when intended, and reopens the published regular file for a writable
`FlushFileBuffers` data/metadata fence. `MOVEFILE_WRITE_THROUGH` is not itself
a general directory `fsync`; explicit flushes also run before deduplicated
archive reuse and persisted-key use. Propagate unsupported/access/sharing/flush
errors. Windows does not promise durable deletion of a legacy tmp directory
entry or whole-volume power-loss recovery; a resurrected tmp must be migrated
again, never restored as active history. See Microsoft's File Caching and
CreateFileW/FlushFileBuffers/MoveFileExW API documentation for these boundaries.

Before a supported plaintext primary is rewritten, preserve its original bytes
in an encrypted archive. Migrate owned numeric `history.json.unreadable-*.bak`
names independently and restartably, including corrupt/non-UTF8 contents.
Quarantine legacy `history.json.tmp` before removing it; never restore stale
staging or archives. Normal retention/Off/delete does not prune archival copies
or delete their key. Recognized ciphertext may be copied opaquely; a backup is never permission
to overwrite unreadable history. Recovery requires the original usable protected
key; do not advise key deletion, automatic reset or speculative restoration.
The only fresh start is the manual move-aside in
[Privacy](PRIVACY.md#if-the-history-key-is-lost). Missing-key, active-document
authentication and Windows key-read errors append that guidance (`KEY_LOSS_HELP`).
Side-file diagnostics keep their bounded recovery advice, and invalid-key or
macOS Keychain access errors omit it because moving files aside cannot fix them.
See [Privacy](PRIVACY.md#transcript-encryption-on-macos-and-windows) for limitations.

After key acquisition and primary validation, dispose empty or authenticated
encrypted staging under the transaction lock, never restoring its rows.
Recognizable current-format staging debris is encrypted as exact raw bytes
inside a preservation envelope before removal. Renew file/publication fences on
dedup reuse and recheck the source before removing it. Incomplete ambiguous
headers, plaintext, future formats and unsafe paths remain fail-closed. Inventory
all staging before key creation, even empty staging with no primary: cleanup must
never bypass the missing-key/nonreplacement fence. Quarantine is the deliberate
exception to opaque ciphertext copying because damaged bytes cannot serve as an
outer authenticated archive. Each transaction takes one artifact inventory
before key access and reuses it for the missing-key fence, primary lookup and
archive migration; every encrypted archive is still authenticated on every
transaction, and only unmigrated side files are revisited.

Attach side-file read/format/authentication error context at the failing
operation, including inventory and archive deduplication, not a top-level catch
that could name the wrong source. Display only bounded recognized generated
basenames (retaining case), otherwise a fixed redacted label; never interpolate
parent paths, file contents, protected keys or arbitrary OS error text. Explain
that loading/writing is blocked and advise quitting, backing up the history
folder and seeking recovery help without deleting files or resetting the key.
Do not imply folder-wide rollback when an earlier per-file migration committed.
Diagnostics must not change recovery, deletion, format or key-provisioning policy.

Keep conservative encrypted-artifact suspicion separate from raw-copy permission.
Complete strictly encoded recognized envelopes (including future versions) and
identifiable current-writer payload truncations can be copied opaquely; neither
is an authentication verdict. Ambiguous marker-bearing bytes require exact-byte
preservation under an existing usable key, or refusal with the original untouched.
Do not narrow the missing-key fence to a prefix-only test or provision a new key
for suspected ciphertext. Wrapped preservation deduplication must authenticate
the existing archive: raw byte equality with an ambiguous archive is insufficient.

History read failures stay write-blocking and must not issue a second automatic
backup/key access; preserve the original read error. A null `store_backup` result
is never a backup and never authorizes replacement. Explicit/parse/migration/prune
calls keep their own backup gates, with stricter refusal for ambiguous input when
no usable key exists.

Linux explicitly retains existing plaintext storage; macOS and Windows have no
plaintext fallback. Dictionary/settings encryption is out of scope. Shared tests
inject synthetic key operations and execute on both native platforms. Windows
also tests actual current-user DPAPI against owned synthetic directories,
persisted-key restart/reuse, tamper/loss/access failure, migration and canaries.
Never run tests against personal data or the real macOS Keychain. Use a disposable
explicit `TMPDIR` on macOS; Windows tests create owned fixtures in its temp directory.
The encrypted fixture uses a public synthetic `[7; 32]` key and decrypts to
the existing v2 fixture. Signed-app Keychain approval and upgrade trust continuity
need a separately authorized isolated native acceptance check; unit tests do not
establish them.
Native Windows CI compilation/tests are required separately from macOS checks;
neither proves Windows GUI behavior or actual power-loss recovery.

## Releases

Release preparation belongs on a branch and through a PR, not a direct push
to `main`. `npm run release:bump -- <version>` updates the manifests and
lockfiles, creates a commit and creates a local `v<version>` tag; it requires
a clean worktree. If the PR merge changes commit identity, ensure the final
release tag points to the merged commit already on `main`, not the pre-merge
commit. Do not push or replace a tag without checking where it points.

A `v*` tag push triggers the [Release workflow](.github/workflows/release.yml),
which requires the tagged commit to be on `main` and enters the protected
`release` environment. It builds a universal `.dmg`, zipped `.app` and
`SHA256SUMS`, then creates a draft GitHub Release. Version consistency is
checked with `npm run release:check-version -- <tag>`.

Review the draft and its notes before publishing; the notes template is
[`.github/release-notes.md`](.github/release-notes.md). Signing/notarization
setup is in [macOS signing](docs/macos-signing.md). Without the required
credentials, builds are ad-hoc signed and labeled UNSIGNED.

For an ad-hoc test artifact without creating a release, run the Release
workflow manually. Manual runs do not receive release signing secrets.
Website changes belong in the separate
[voxloom-site repository](https://github.com/voxloom-app/voxloom-site).

### Optional macOS updater packages

Updater packaging is off by default. Opted-in macOS builds start the native
daily scheduler; the offline release verifier only registers the plugin.
Leave the repository variable `VOXLOOM_UPDATER` unset until the
client flow, feed and private upgrade tests are ready. The owner keeps the
updater key and backup. Only the public key goes in
`src-tauri/tauri.updater.conf.json`; a missing key blocks opt-in builds.
The protected `release` environment supplies `TAURI_SIGNING_PRIVATE_KEY` and
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` only to the bundle step of opted-in
tag pushes. These are separate from Apple signing and notarization.
Use the [protected signing checklist](docs/macos-signing.md#updater-credentials)
before opting in. Adding credentials does not enable packaging.

With `VOXLOOM_UPDATER=true`, use a stable universal release. Compile and
bundle with the same worker and updater overlays. Tauri signs the version
and archive. Keep the `.app.tar.gz` and `.app.tar.gz.sig` bytes unchanged.
The workflow includes both in `SHA256SUMS` and runs an offline macOS
verifier before upload. It checks the archive, signature sidecar and signed
version with the pinned client plugin and the release overlay's public key.
A mismatched signing key must fail here even if the bundler only warns.
The build records the exact artifact ID and a digest of the validated
`SHA256SUMS` as job outputs. The draft job takes only that artifact and
rechecks every expected file against the build digest, rejecting missing,
changed or extra files before it calls the GitHub release CLI.
Neither a draft nor a published release changes the feed.

To generate a candidate offline, set `VERSION` to the stable version without
`v` and `URL` to the HTTPS package URL ending in
`/v<VERSION>/Voxloom_<VERSION>_macos_universal.app.tar.gz`:

```sh
node scripts/release/updater-manifest.mjs dist-release "$VERSION" "$URL" > candidate.json
cargo run --locked --manifest-path src-tauri/Cargo.toml --example verify-updater -- candidate.json dist-release
```

Run both commands from the matching release checkout. The generator checks
labels only. The verifier checks the signed bytes locally, without fetching
or installing the update. It does not check whether public downloads match
those bytes or whether the release is newer than the currently offered one.
For the in-app “What's new” disclosure, include the reviewed plain-text release
summary in the candidate's top-level `notes` field before verification. Keep it
under 4,096 characters; no HTML or links are rendered. The entire feed must fit
in 256 KiB and the signed archive in 256 MiB. Run the verifier on the exact
final JSON, including notes and whitespace. The feed must respond directly
over HTTPS; the package can use HTTPS redirects. Neither notes nor the feed
itself are authenticated by the package signature.

Only an explicit **Restart now** uses the interactive Tauri installer. At
Quit the client verifies the same signed bytes again, stages the regular
files and directories of `Voxloom.app` in a private sibling directory and
requires a single macOS atomic exchange. If staging or exchange fails, leave
the installed app in place; never retry with privileges during shutdown.

Before separately promoting the feed
at `https://voxloom.app/updates/latest.json`, confirm the release is public,
stable and newer. Fetch the archive and signature anonymously, compare to
the reviewed assets and verify the package and signed version with the
client's pinned public key on both architectures. A hosting change only
requires a new candidate URL for the same signed bytes. Keep the feed out
of site deployments and rollbacks.
