# Google Play listing: Spintelligence

Everything the Play Console asks for, ready to paste. Assets: `store/feature-graphic.png` (1024x500),
`store/icon-512.png` (from `tools/make_icons.py`), phone screenshots in `store/screenshots/` (1080x1920, made with
`node tools/make_screenshots.mjs play`, which also makes the feature graphic). Upload file:
`dist/Spintelligence-release.aab` (built by `npm run android:release`).

## App details

| Field | Value |
| --- | --- |
| App name | Spintelligence |
| Default language | English (United States) |
| App or game | App |
| Free or paid | Free |
| Category | Tools |
| Package name (permanent) | com.chromechris.spintelligence |
| Privacy policy URL | https://chromechris.github.io/beyblade-counter/privacy.html |
| Website | https://chromechris.github.io/beyblade-counter/ |
| Contact email | (your developer account email) |

## Store listing text

**Short description** (80 characters max, 72 used):

```
Unofficial Beyblade X counter picker. Study the target, pick the counter.
```

**Full description** (4000 characters max):

```
Spintelligence studies the Beyblade X you are about to face and tells you which model is the most effective counter, using only the stat numbers printed on each part. Log the Beyblades you own and it picks the best counter from your own arsenal.

HOW IT WORKS
• Find a counter: search any Beyblade X by its Takara Tomy or Hasbro name, product code or part of the name. You see its type, its stats and what it is weak to.
• Battle plan: the three of your own Beyblades to bring, and which one to throw at each rival you expect. It can follow the 3-on-3 rule that no part is used twice.
• Find it by photo: don't know its name? Take a photo from above and the app suggests which blade it is. The photo is checked on your phone and never uploaded.
• The best counter comes first, with a score, a stamped verdict (strong counter, favourable, even, unfavourable, bad matchup), your best plan, what to watch for and a head-to-head comparison. Every other model follows, ranked.
• My arsenal: tick off the models you own, or build a custom combo (blade, ratchet, bit, or Custom Line main blade, assist blades and lock chip) with live stat totals. From then on the answer is a Beyblade you actually have. Export and import your arsenal as a file.
• Dossiers: 248 official models and 260 parts across the BX, UX and CX lines and Hasbro releases, each with its published numbers, aliases and release information.

THE MODEL
Stat totals follow the official stat sheet. For every candidate the app scores the three ways a battle ends (knock-out, burst, spin finish) in both directions, adds the official type triangle (Attack beats Stamina, Stamina beats Defense, Defense beats Attack) and reports a 0–100 assessment. It compares published numbers only; launch skill, stadium and part wear are not in the file.

PRIVATE BY DESIGN
No account, no ads, no analytics, no server. The database and every photo are inside the app, so it works fully offline, and your arsenal and photos never leave your device.

UNOFFICIAL FAN-MADE TOOL
Spintelligence is an independent fan project. It is not affiliated with, endorsed by or sponsored by Takara Tomy, Hasbro or the Beyblade franchise. Beyblade and Beyblade X are trademarks of their respective owners. Product names and photos are used only to identify the parts. Stats are the values published by Takara Tomy / Hasbro as transcribed by the Beyblade Wiki (CC BY-SA). Source code: github.com/chromechris/beyblade-counter
```

## Graphics

| Asset | Requirement | File |
| --- | --- | --- |
| App icon | 512x512 PNG, 32-bit, under 1 MB | `store/icon-512.png` |
| Feature graphic | 1024x500 PNG or JPEG | `store/feature-graphic.png` |
| Phone screenshots | 2 to 8, 16:9 or 9:16, 320 to 3840 px | `store/screenshots/` |
| 7-inch / 10-inch tablet screenshots | optional unless you want tablet promotion | capture from a tablet emulator if wanted |

## Policy forms (App content section)

| Form | Answer |
| --- | --- |
| Privacy policy | https://chromechris.github.io/beyblade-counter/privacy.html |
| Ads | No, the app does not contain ads |
| App access | All functionality is available without special access (no login) |
| Content rating (IARC questionnaire) | Category: Utility / Productivity / Reference. No violence, sexual content, language, controlled substances, gambling, user interaction, personal info sharing, location sharing or purchases. Expected rating: Everyone |
| Target audience and content | Target age groups: 13 and over (not designed for children). The app does not unintentionally appeal to children in a way that triggers the Families policy; if the review disagrees, the Families program is still passable because there are no ads, purchases or data collection |
| News app | No |
| COVID-19 contact tracing / status | No |
| Data safety | Does the app collect or share user data: **No**. No data collected, no data shared, no data encrypted in transit (none leaves the device), users can delete all data by uninstalling or clearing data. No third-party SDKs. Photos for "Find it by photo" are processed only on the device, in memory, which Google does not count as collection |
| Government app | No |
| Financial features | None |
| Health | Not a health app |
| Advertising ID | The app does not use the advertising ID |

## Release notes (first release)

```
First release of Spintelligence: Beyblade X counter picker with 248 official models, offline database and photos, your own arsenal, custom combos, export/import. Unofficial fan-made tool.
```

## Release notes (1.2.1)

```
<en-US>
• Fixed: the keyboard no longer pops back up while you tick off Beyblades in the list
</en-US>
```

## Release notes (1.2.0)

```
<en-US>
• New: Battle plan. See which three of your Beyblades to bring and what to throw at each rival
• Answers now come from the Beyblades you own first
• Tick off your whole arsenal in one go
• Less to scroll: the best counter is higher up, filters are tucked away
</en-US>
```

## Release notes (1.1.1)

```
<en-US>
• New: Find it by photo. Take a photo from above and the app suggests which Beyblade it is
• Tap a search box to see every Beyblade from A to Z, then scroll or type to find yours
• New app icon and a dark launch screen
</en-US>
```

## Before every upload

1. Bump `versionCode` (and `versionName`) in `mobile/android/app/build.gradle`.
2. `npm run android:release` in `mobile/`.
3. Upload `dist/Spintelligence-release.aab` to the chosen track (Internal testing first, then Closed testing for the 14-day requirement, then Production).
4. Keep `mobile/android/release.keystore` and `keystore.properties` backed up somewhere safe: Google Play cannot replace a lost upload key, and Play App Signing takes over the final signing key on the first upload.
