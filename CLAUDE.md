# Spintelligence: project guide for agents

Read this first. It is the hand-off for anyone (human or agent) picking the project up cold.
Last updated 2026-12-28.

## What this is

Spintelligence is a **Beyblade X counter picker**: you name the opponent's Beyblade and it ranks every
official model (or only the ones you own) by how well it counters that opponent, using nothing but the
Attack / Defense / Stamina / Dash / Burst-Resistance / weight values Takara Tomy and Hasbro print on the
parts. The UI is themed as a paper Top Secret case file (manila folder with index tabs, typed
sheets, clipped photo prints, rubber-stamped verdicts; see "Design" below). It is an **unofficial fan-made tool**: not affiliated with Takara Tomy,
Hasbro or the Beyblade franchise; that notice must stay in the app footer, the About dialog, the README,
the wiki, the store listing and the whitepaper.

One web core (`web/`, plain HTML/CSS/JS, no build step) is shipped four ways:

| Deliverable | Where | How it is built | Status (2026-11-07) |
| --- | --- | --- | --- |
| Web app / PWA | https://chromechris.github.io/beyblade-counter/ | push to `main` -> `.github/workflows/pages.yml` publishes `web/` | live, installable, offline after first visit |
| Android debug APK | `dist/Spintelligence-debug.apk` | `cd mobile && npm run android` (= `python tools/build_android.py`) | verified on an Android 15 emulator offline |
| Android Play bundle | `dist/Spintelligence-release.aab` (+ signed `.apk`) | `npm run android:release` (= `build_android.py --release`) | 4 (1.2.0) live on the internal testing track (2026-12-28); see Open items |
| Windows exe | `dist/Spintelligence.exe` | `python tools/build_desktop.py` (PyInstaller + pywebview/WebView2) | built |
| Python engine + CLI | `beycounter/` | `python -m beycounter ...`, tests `python -m pytest` (9) | same model as the web app |
| iOS app | `mobile/ios/` (Capacitor, SPM, iPhone only) | GitHub Actions `.github/workflows/ios.yml` on macOS (manual run; `upload` = TestFlight) | project + workflow added 2026-11-12; not yet built in the cloud; iPhone uses the PWA until then |

Docs: `README.md` (user-facing), `wiki/` (nine pages, source of the GitHub wiki), `store/play-listing.md`
(Play Console text and form answers), and a whitepaper that lives as a Claude Doc (link in the agent memory
for this project; export to PDF from there). `dist/` and all build outputs are git-ignored; binaries exist
only on this PC.

## Naming history (do not "fix" these)

- Working title "Beyblade X Counter Picker" (2026-10-03) -> "Beytelligence" (10-03) -> **"Spintelligence"**
  (10-28, to keep the trademark out of the app name).
- GitHub repo stayed `chromechris/beyblade-counter`; Python package stayed `beycounter`.
- Android package is `com.chromechris.spintelligence` (permanent once on Play). The earlier debug app
  `app.beycounter` is a different app; its arsenal does not carry over except via Export/Import JSON.
- Windows data folder stayed `%APPDATA%\BeybladeCounter` so earlier collections survive.

## Repository layout

```
beycounter/        Python engine (engine.py = scoring model), database loader, collection, CLI, data/beyblade_x.json
web/               index.html, app.js (same model as engine.py, UI), style.css (theme), sw.js (offline cache),
                   matcher/ (photo matcher: matcher.js worker, model.bin, engine*.wasm),
                   manifest.webmanifest, privacy.html, data/beyblade_x.json, img/ (369 photos), icons/
mobile/            Capacitor 7 project: capacitor.config.json, android/ and ios/ (generated projects, committed), assets/ (icon sources)
                   android/keystore.properties + release.keystore = upload key, GIT-IGNORED, never commit or print
store/             Play listing (play-listing.md) and App Store listing (app-store-listing.md), feature-graphic.html/.png,
                   icon-512.png, screenshots/ and screenshots-ios/ (PNGs git-ignored)
tools/photo/       trains the photo matcher (steps in wiki/Building-from-source.md); output in tools/photo_data/, git-ignored
my-test-photos/    the owner's own photos, git-ignored: a test only, never train on them, never publish them
tools/             build_database.py (wiki scrape -> JSON, --offline uses tools/cache), fetch_images.py, make_icons.py,
                   make_ios_assets.py, make_screenshots.mjs, build_desktop.py, build_android.py,
                   sync_mobile.py, build_artifact.py, publish_wiki.py
wiki/              documentation pages; tools/publish_wiki.py pushes them to the GitHub wiki
tests/             pytest for engine + database
.github/           Pages deployment workflow (runs on pushes that touch web/)
.claude/launch.json  dev server entry "beyblade" = python serve.py 8792 -> http://localhost:8792/web/
```

## How it works (the parts an agent must not break)

- **Data**: 248 models, 260 parts, scraped from the Beyblade Wiki (CC BY-SA) by `tools/build_database.py`;
  the JSON is copied into `web/data/`. Seven parts have no published stats and are estimated from averages
  (the UI says "partly estimated"). Seven referenced photos are missing (placeholder shown).
- **Model** (identical in `beycounter/engine.py` and the `K` constants + `pressure()`/`evaluate()` in
  `web/app.js`; change both): totals per the official stat sheet; three win paths (knock-out, burst, spin
  finish) each a logistic of a margin (scales 25/30/20, dash x0.25, 2.0 per gram); combined = 0.65 x best +
  0.35 x mean; score = 100 x sigmoid(3.0 x (P_C - P_O) + 1.1 x type_edge); bands 70/55/45/30.
- **Offline**: the web app's `sw.js` precaches the shell + database and, after `app.js` posts the photo
  list, all photos. Bump `SHELL_VERSION` in `sw.js` when the precache list changes. The service worker is
  skipped inside Capacitor (`window.Capacitor`) and registers on localhost for testing.
- **Find it by photo** (since 1.1.1): `web/matcher/matcher.js` runs a small MobileNetV2 (int8, 118 blades) in a web
  worker: once to find the Beyblade, once closer, then on a crop turned four ways to name the *blade*; the person
  picks the model, because ratchet and bit are hidden from above. No upload, no CAMERA permission on Android (the phone's
  camera app takes the picture; declaring the permission would break that), `MainActivity` deletes the picture on
  the next start. Trained only on made-up phone photos (`tools/photo/synth.py`) of the wiki's studio pictures. Measured
  on held-out pictures in such photos: 93 % first guess, 99 % in the top 5. Real photos tested: 3, all of one GolemRock.
  New blades need a new training run; Mister Fantastic has no picture. `cut()`/`identify()` exist twice (matcher.js
  and tools/photo/real.py): change both, then run `parity.py`.
- **Mobile**: `tools/sync_mobile.py` copies `web/` -> `mobile/www` (minus `sw.js`); `npx cap sync android`
  copies that into `android/app/src/main/assets/public`. Android 15 edge-to-edge is handled by
  `adjustMarginsForEdgeToEdge: "auto"` in `capacitor.config.json` plus the dark `windowBackground` in
  `android/app/src/main/res/values/styles.xml`; keep both if the project is regenerated.
- **Release signing**: `android/app/build.gradle` reads `keystore.properties` if present and signs release
  builds with it. Bump `versionCode` before every Play upload.
- **iOS**: `capacitor.config.json` uses `contentInset: "never"` because the CSS already pads with
  `env(safe-area-inset-*)`; Info.plist sets light status bar text, `ITSAppUsesNonExemptEncryption` = false and
  arm64; `TARGETED_DEVICE_FAMILY = 1` keeps it iPhone-only (no iPad screenshots needed). `npx cap add/sync ios`
  on Windows ends with a harmless CocoaPods error; the SPM project is fine.
- **Desktop**: `desktop.py` serves `web/` on 127.0.0.1 and opens a pywebview window; PyInstaller bundles it.

## Design (since 1.1.0, 2026-12-27)

The owner asked for "less AI, more top-secret", easy and immersive. The old dark neon console look is gone on
purpose; do not bring back glow, `//` separators, numbered badges or wide-tracked capitals. Rules:

- Ballpoint blue (`--pen`) means "you can press this". Stamps carry verdicts (plus one on the empty first sheet).
- Courier for names and numbers, Helvetica/Arial for everything people read. Device fonts only, nothing to download.
- Plain words on controls; the theme lives in the materials, not in the labels.
- The answer comes first: on phones a chosen target shrinks to a strip and the best counter is on the first screen.
- Tapping a search box opens every model A to Z; typing narrows it. Focus alone (after "Change") does not
  open it, so the photo picks stay visible.
- Add/remove/wipe are one tap with Undo, never a confirm box. Touch targets are at least 44 px.
- Own first (since 1.2.0): once the arsenal has a Beyblade in it, answers come from the arsenal; one line names
  something better that is not owned. `state.pool` null means "decide from the arsenal".
- **Battle plan** tab (`plan` in `app.js`, saved as `spintelligence.plan`): `pickTeam()` tries every trio of up to 40
  owned candidates and keeps the one with the highest mean of best scores; by default no blade, ratchet or bit twice.
  Web app only, the Python engine has no planner.
- Meant for quick visits before and during play, not for bookkeeping: no logs, streaks or feeds. Filters stay folded away.
- Arsenal and rival lists are multi-tick and stay open until Done; update ticks in place, a re-render closes the list.
- Navigation state is `{tab, opp, doc, vs}` in `history` (tabs: finder, plan, collection, browse); `MainActivity` maps Android's back button onto it.
- The app icon is a folder with a clipped sheet showing our own drawing of a top (`tools/make_icons.py`, SVG in the
  script). Keep Takara Tomy / Hasbro artwork out of the icon; the photos inside the app stay.
- Motion is limited to the tapped photo sliding into the file (view transition), the target's name being declassified
  and the stamp landing with a short buzz (`VIBRATE` in the Android manifest); off with reduced motion.

## Toolchain that is known to work on this PC

JDK 21 at `C:\Program Files\Java\jdk-21` (Corretto 17 is too old, Android Studio's JDK 25 too new),
Android SDK at `%LOCALAPPDATA%\Android\Sdk` (platforms 35 and 36, build-tools 36), Node 22, Python 3.10
with PyInstaller, pywebview, Pillow, pytest. `build_android.py` forces the JDK and SDK itself. The emulator
`Medium_Phone_API_35` exists for install tests (`emulator -avd Medium_Phone_API_35 -no-window ...`).

## Gotchas already paid for

- `input.select()` also focuses the box and reopens the phone keyboard; only call it while the box has the focus.
- `sw.js` must fetch the shell with `cache: 'no-cache'` (and precache with `'reload'`), and `serve.py` sends
  `Cache-Control: no-cache`: without both, the owner's Chrome kept showing the October design on localhost.
- `mobile/android/local.properties` must use forward slashes; a raw `C:\Users\...` path dies in the Java
  properties parser with "The filename, directory name, or volume label syntax is incorrect".
- This PC sets `NoDefaultCurrentDirectoryInExePath=1`: call `gradlew.bat` by full path.
- Windows paths inside Python docstrings need `r"""`.
- Very long shell heredocs get mangled by the agent tooling; write big files with a file-writing tool or run
  a script file instead.
- GitHub creates a repo wiki only after a first page is made in the browser; until then
  `tools/publish_wiki.py` cannot push (as of 2026-11-07 that click is still pending).
- Google Play personal accounts need a closed test (12 testers, 14 days) before production.

## Rules from the owner

- Never stop processes by scanning for `python.exe` or similar; only by a PID you started or an exact name.
- Ask before creating or pushing repositories or publishing anything new (a release, a store listing, a
  public page). Routine commits to this repo for requested work are fine.
- Keep README, wiki, store listing and the whitepaper consistent whenever behaviour, names or builds change.
- The keystore and its passwords stay out of git and out of chat.

## Open items

- Google Play (personal developer account "wikiboiindsutries", so a closed test is required): app created
  2026-11-11; store listing (text, Tools category, icon, feature graphic, 4 screenshots, contact email +
  website) saved as draft; internal testing release 1 (1.0.0) published to one tester. Still to do: the
  "App content" forms (answers in `store/play-listing.md`), trader status declaration (owner, due Feb 2027),
  closed test with 12 testers for 14 days, then production. On 2026-12-28 the listing draft got the 1.1.0
  text, feature graphic and 6 screenshots, and releases 2 (1.1.0) and 3 (1.1.1: find it by photo, search lists on
  tap, new icon) were published to the internal testers, followed by 4 (1.2.0: Battle plan, own Beyblades first). 1.2.1 (`versionCode` 5: ticking no
  longer reopens the phone keyboard) is built and drafted, waiting for the owner's upload. The listing draft matches
  `store/play-listing.md` (1.2.0 text and 7 screenshots). The owner adds each bundle by hand (over 10 MB); the next one needs
  `versionCode` 6.
- Play automatic protection (on by default) requires `minSdkVersion` 24, set in `mobile/android/variables.gradle`.
- GitHub wiki: owner clicks "Create the first page", then `python tools/publish_wiki.py`.
- Optional: GitHub Release with the APK and exe attached; a LICENSE file; the 7 missing photos; code
  signing for the Windows exe.
- App Store: owner creates the app record + an Admin API key and adds the secrets ASC_KEY_ID, ASC_ISSUER_ID,
  ASC_KEY_P8, APPLE_TEAM_ID (steps in `store/app-store-listing.md`); then run the workflow with upload on,
  TestFlight check, fill the listing, submit for review (ask the owner first). Apple may object to the
  trademark/photos (guideline 5.2) or call it a web wrapper (4.2); the owner chose to submit as-is.
