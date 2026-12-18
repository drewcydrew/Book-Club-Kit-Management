# Book Club Paradise App Store screenshots

Six screenshots in the style of Collection Paradise's, each in three sizes App Store Connect accepts:

| Folder | Size | Device class |
|---|---|---|
| `final/iphone/` | 1242 × 2688 | iPhone 6.5" |
| `final/iphone-6.3/` | 1206 × 2622 | iPhone 6.1" / 6.3" |
| `final/ipad/` | 2064 × 2752 | iPad 13" |

In store order: `01-schedule`, `02-vote`, `03-compare`, `04-clashes`, `05-kits`, `06-members`. The `contact-sheet-*.png` files show each set side by side.

The app screens are the real web app running against the made-up Harbour Library (`scripts/about-screenshots/fixtures.ts`). Only the book covers are real. Nothing is read from `.env` or sent to the live service.

## Rebuild

From the repository root:

```powershell
node --import tsx scripts/about-screenshots/store-capture.ts      # 1. capture the app screens (builds the web app first)
node --import tsx AppStoreAssets/source/build.ts                   # 2. lay out the 18 images
python AppStoreAssets/source/contact-sheets.py                     # 3. check sizes and alpha, write the contact sheets
```

- **Capture** saves PNGs to `source/captures/<device>/` (iPhone 414 × 896 points at 3×, iPad 1032 × 1376 at 2×), plus a `.txt` beside each listing the controls on screen with their positions, for measuring crops. Add `--skip-build` to reuse the last web build, `--flow=clash,kits` for some flows, and `--device=iphone` for one device. `source/captures/pdf/c1.png` is the printed one-page schedule. It needs Chrome and the cached covers (`scripts/about-screenshots/snapshot.ts`).
- **Build** takes an optional scene and device: `build.ts vote iphone`. It writes the page for each image to `source/html/` and screenshots it in Chrome. Fonts are local, in `source/fonts/`.
- **Contact sheets** fails if an image is the wrong size or has transparency, which App Store Connect rejects.

## Change something

| To change | Edit |
|---|---|
| Headline, subtitle, label, sticker text | `source/scenes.ts` |
| Which part of a screen is enlarged, and where | `crop(...)` boxes in `source/scenes.ts`, in app points (use the capture's `.txt`) |
| What the app shows | the flow in `scripts/about-screenshots/store-capture.ts`, then capture again |
| Background, type, frame, card and sticker styles | `source/store.css` |
