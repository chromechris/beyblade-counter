# Building from source

Everything is built from one repository: https://github.com/chromechris/beyblade-counter. The web app in `web/` is the core; the Android and Windows apps wrap it.

## Prerequisites

| For | Needs |
| --- | --- |
| Web app, CLI, tests | Python 3.10 or later (no packages) |
| Database rebuild | Python; internet for a fresh scrape, none with `--offline` |
| Icons | `pip install Pillow` |
| Windows exe | `pip install pyinstaller pywebview` |
| Android APK | Node 20+, JDK 21, Android SDK (platform 35, build-tools 34+) |
| iOS app | GitHub Actions macOS runner (no Mac needed), or a Mac with Xcode |

```bash
git clone https://github.com/chromechris/beyblade-counter.git
cd beyblade-counter
python -m pytest            # 9 tests
python serve.py             # opens http://localhost:8792/web/
```

## Web app

`web/` is plain HTML, CSS and JavaScript with no build step. `python serve.py` serves the project folder (the app must be served over HTTP; opening `index.html` as a file blocks the database fetch). The service worker also registers on `localhost`, so offline behaviour can be tested by loading the page once, stopping the server and reloading.

Pushing to `main` publishes `web/` to GitHub Pages through `.github/workflows/pages.yml`.

## Database, photos, icons

```bash
python tools/build_database.py            # scrape the Beyblade Wiki -> beycounter/data + web/data
python tools/build_database.py --offline  # rebuild from the cached pages in tools/cache/
python tools/fetch_images.py              # download product and part photos into web/img/
python tools/make_icons.py                # draw the app icon for every platform (needs Chrome or Edge)
```

## Photo matcher

*Find it by photo* runs a small neural network on the device: `web/matcher/model.bin` (the network), `engine*.wasm` (its two inner loops, one version for phones without SIMD) and `matcher.js` (a web worker). To rebuild them, for example after new Beyblades are added to the database (needs PyTorch with an NVIDIA GPU, `timm`, OpenCV and Rust):

```bash
python tools/photo/fetch.py               # every picture on the wiki's blade pages -> tools/photo_data/ (git-ignored)
python tools/photo/collect.py             # list the distinct pictures per blade + contact sheets to check them
python tools/photo/sprites.py             # cut the blades out of their white background
python tools/photo/train.py NAME --steps 9000 --model mobilenetv2_100.ra_in1k --bs 128 --lr 1.5e-3   # train with one picture per blade held back, to measure accuracy
python tools/photo/calibrate.py NAME      # accuracy through the app's own steps, and when it may sound sure (SURE in app.js)
# then the same train.py line with --all: every picture, for the version that ships
python tools/photo/real.py NAME           # test on real photos in my-test-photos/ (git-ignored, never trained on)
python tools/photo/export.py NAME         # -> web/matcher/model.bin
python tools/photo/parity.py NAME         # the app's version must answer like the training version
python tools/photo/build_engine.py        # only after changing tools/photo/engine/engine.rs
```

There are only a few studio pictures per blade, so `synth.py` turns them into made-up phone photos while training: tilted, blurred, badly lit, on all kinds of surfaces, in other colours.

## Windows exe

```bash
pip install pyinstaller pywebview
python tools/build_desktop.py             # -> dist/Spintelligence.exe (about 50 MB)
```

`desktop.py` runs the same window from source. The exe bundles the whole `web/` folder and serves it to a WebView2 window from a local port; the arsenal is kept in `%APPDATA%\BeybladeCounter`.

## Android APK

```bash
cd mobile
npm install
npm run android                           # -> android/app/build/outputs/apk/debug/app-debug.apk and dist/Spintelligence-debug.apk
npm run android:install                   # same, then adb install -r and launch on the connected phone
```

`npm run android` runs `tools/build_android.py`, which copies `web/` into `mobile/www`, runs `npx cap sync android` and `gradlew assembleDebug`. It finds JDK 21 and the SDK on its own (`C:\Program Files\Java\jdk-21`, `%LOCALAPPDATA%\Android\Sdk`; override with `BEYCOUNTER_JDK` and `ANDROID_HOME`) and rewrites `mobile/android/local.properties`.

Things that go wrong, and why:

- **Wrong JDK.** Gradle 8.11 (Capacitor 7) needs JDK 17 to 23 and compiles for Java 21. Android Studio's bundled JDK 25 and Corretto 17 both fail; JDK 21 works.
- **"The filename, directory name, or volume label syntax is incorrect"** at configuration time: `local.properties` is a Java properties file, so a raw Windows path (`C:\Users\...`) loses its backslashes. Use forward slashes; the build script does.
- **`gradlew.bat` not recognised** when the shell has `NoDefaultCurrentDirectoryInExePath` set: call it by full path.
- **Status bar overlaps the header on Android 15.** Keep `android.adjustMarginsForEdgeToEdge: "auto"` in `capacitor.config.json` and the dark `windowBackground` in `AppTheme.NoActionBar` if you regenerate the Android project.

Opening `mobile/android` in Android Studio also works (Build, Build APK(s)) once its Gradle JDK is set to 21.

### Play Store bundle

```bash
npm run android:release                   # -> dist/Spintelligence-release.aab (+ a signed release .apk)
```

Release builds are signed with the upload keystore named in `mobile/android/keystore.properties` (git-ignored, next to the keystore itself). Keep both backed up: Google Play cannot replace a lost upload key. Bump `versionCode` in `mobile/android/app/build.gradle` before each upload. The listing text and the console form answers are in `store/play-listing.md`.

## iOS

The Xcode project lives in `mobile/ios/` (Capacitor with Swift Package Manager, iPhone only). Without a Mac, build it in the cloud: GitHub -> Actions -> **iOS build** -> *Run workflow*. With *upload* off the workflow only compiles for the Simulator; with *upload* on it signs the app automatically (App Store Connect API key in the repository secrets) and uploads it to TestFlight. Setup steps, listing text and review answers: `store/app-store-listing.md`.

```bash
python tools/make_ios_assets.py           # icon + splash from mobile/assets/ into the Xcode asset catalog
node tools/make_screenshots.mjs ios       # 1320x2868 App Store screenshots -> store/screenshots-ios/
```

On a Mac: `cd mobile && npm install && python3 ../tools/sync_mobile.py && npx cap sync ios && npx cap open ios`, pick your team in Xcode, build and run.

## Keeping the engine in sync

`beycounter/engine.py` (Python) and the engine section of `web/app.js` implement the same model with the same constants. Change both, run `python -m pytest`, and check a known matchup in the web app.
