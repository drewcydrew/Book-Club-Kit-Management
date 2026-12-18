# Book Club Paradise promo: the demo library

A DaVinci Resolve edit of a promo recorded from the demo library that anyone can open in the app: 1920 × 1080, 25 fps, 125 BPM, 2 min 5 s. It follows the same story a new visitor can try: members vote, staff compare votes and generate a schedule, fix a clash, share it, and keep an eye on the year.

It is a separate project from `PromotionalVideo-story/` and shares no files with it. The people, clubs and library are made up. Only the books are real.

`review.mp4` is the finished video with music, as the build makes it.

## Open it in Resolve

1. Install the three fonts in `fonts/` (select them, right-click, **Install**), then restart Resolve. Without them, Resolve swaps in another font.
2. Create or open a project, then **File → Import → Timeline** and choose `book-club-paradise-demo.fcpxml`.
3. Render to `renders/`. The scripts never touch that folder.

| Track | Holds |
|---|---|
| Lowest video track | Background gradient, full length |
| Next | The main edit: titles and app clips, with a marker at each section |
| Above | Captions, badges and logo; the web address button; the light sweep |
| Audio | Music, then effects (whoosh, click, pop) |

"Music" is the supplied track, fitted to the cut. "Music (haze)" is a generated spare that imports disabled.

## Change something

| To change | Do this |
|---|---|
| Title wording | Edit the title in Resolve, or in `timeline.json` |
| Caption wording, zooms, speed, order | Edit `timeline.json`, rebuild, re-import. Captions are images, and zooms are part of each clip |
| Clip length | Trim in Resolve: most clips have 12 spare frames at each end |
| What a recording shows | Change the take in `scripts/about-screenshots/demo-story.ts`, record again, rebuild |

Re-importing makes a new timeline; it doesn't update one you have already edited in Resolve.

Rebuild from this folder:

```powershell
npm install                       # once
node scripts/build.mjs --review   # clips, images, music, FCPXML and review.mp4
python scripts/check.py           # checks media, timing, gaps and sound levels
```

The first build takes about 40 minutes. After that, only clips that changed are rendered again. Run the build again if you move this folder, because the FCPXML uses full file paths. It needs Node, ffmpeg, and Python with numpy and OpenCV (`opencv-python`).

If the number of bars changes, refit the music first with `python scripts/fit_track.py`. It puts the track's drop on "Generate" and its outro on "Close", and stops with an error if the track can't fit. `timeline.json` works as described in `PromotionalVideo-story/README.md`.

## Record again

From the repository root:

```powershell
node --import tsx scripts/about-screenshots/demo-story.ts --fresh              # every take, on a new demo library
node --import tsx scripts/about-screenshots/demo-story.ts --take=clash --skip-build   # one take again, the same day
```

Takes, in order: `welcome`, `choose`, `compare`, `generate`, `clash`, `share`, `join`, `handouts` (also saves the PDF pages in `source/pages/`), `calendar`. Add `--stills=<folder>` to save a picture at each mark.

- **It runs the real app and API on this computer**, with a throwaway Postgres database in the temp folder and a stand-in for sign-in. It never reads `.env` and never contacts the live service. It needs PostgreSQL 17's programs; set `PG_BIN` to their folder if they aren't in `C:\Program Files\PostgreSQL\17\bin`.
- **Takes build on each other.** The vote cast in `choose` is counted in `compare`, and the fix made in `clash` is what `share` publishes. The library is saved after each take, so one take can be recorded again alone.
- **The demo is dated from the day it is made.** A single take can only be redone on the day the others were recorded. On another day, record them all again with `--fresh`, then check the marks that `timeline.json` uses.
- **`welcome` is recorded without an account.** The others are recorded signed in as an invented member of staff, because a club's code can only be shared from an account.
- **The printed pages carry no logo.** The app prints a real library's logo on every PDF, so the recording leaves it out.
- **Covers** come from `.expo/about-screenshots/covers/<isbn>.jpg`. The script lists any that are missing. Recording blocks every outside address.

## Version control

Git tracks the scripts, `timeline.json`, the FCPXML, the fonts and the recordings in `source/`. It leaves out `clips/`, `images/`, `audio/` and `review.mp4`, which the build makes again, and `renders/`. `audio/newtrack.mpeg` is the supplied, separately licensed track and can't be rebuilt, so keep your own copy. After a fresh checkout, put it back, run `python scripts/fit_track.py`, then run the build before opening the timeline in Resolve.
