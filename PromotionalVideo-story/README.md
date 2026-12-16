# Book Club Paradise promo

A DaVinci Resolve edit of the Book Club Paradise demo video: 1920 × 1080, 25 fps, 125 BPM, 2 min 11 s. It shares its style with the Collection Paradise promo and stands on its own. The people and the library shown are made up.

## Open it in Resolve

1. Install the three fonts in `fonts/` (select them, right-click, **Install**), then restart Resolve. Without them, Resolve swaps in another font.
2. Create or open a project, then **File → Import → Timeline** and choose `book-club-paradise-story.fcpxml`.
3. Render to `renders/`. The scripts never touch that folder.

| Track | Holds |
|---|---|
| Lowest video track | Background gradient, full length |
| Next | The main edit: titles and app clips, with a marker at each section |
| Above | Captions, badges and logo; the web address button; the light sweep |
| Audio | Music, then effects (whoosh, click, pop) |

"Music" is the supplied track, fitted to the cut. "Music (haze)" is a generated spare that imports disabled. To use it, disable "Music" and enable the spare (select the clip, press D).

## Change something

| To change | Do this |
|---|---|
| Title wording | Edit the title in Resolve, or in `timeline.json` |
| Caption wording, zooms, speed, order | Edit `timeline.json`, rebuild, re-import. Captions are images, and zooms are part of each clip |
| Clip length | Trim in Resolve: most clips have 12 spare frames at each end |
| What a recording shows | Change the take in `scripts/about-screenshots/story.ts`, record it again, rebuild |

Re-importing makes a new timeline; it doesn't update one you have already edited in Resolve.

Rebuild from this folder:

```powershell
npm install                       # once
node scripts/build.mjs --review   # clips, images, music, FCPXML and review.mp4
python scripts/check.py           # checks media, timing, gaps and sound levels
```

A full build takes a while, but only clips that changed are rendered again. Run the build again if you move this folder, because the FCPXML uses full file paths. It needs Node, ffmpeg, and Python with numpy and OpenCV (`opencv-python`).

If the number of bars changes, refit the music first with `python scripts/fit_track.py`. It puts the track's drop on "Generate" and its outro on "Close", and stops with an error if the track can't fit.

## Record again

From the repository root:

```powershell
node --import tsx scripts/about-screenshots/story.ts --take=rank
```

Takes: `rank`, `compare`, `generate`, `clash` (also records `publish`), `loans`, `desk`, `link`, `member`, `pages`, or `all`. Add `--skip-build` to reuse the last web build, and `--stills=<folder>` to save a picture at each mark. It runs the app with made-up data kept in memory, so no real library is read or changed.

## timeline.json

Lengths are in beats (12 frames); each section's items must add up to `bars` × 4 beats.

- `*Words*` between asterisks are gold.
- A clip plays its recording (`take`) between `from` and `to`, fitted to `beats`, so a longer range plays faster. Times are seconds or a named mark from `source/<take>.json`, such as `"publish+0.3"`.
- `skip` leaves stretches of a recording out: `[[from, to]]`.
- `camera` is a list of `[beat, zoom, x, y]`. Zoom 1 shows the whole device; `x` and `y` are the point of the app screen to centre. An entry can end with `"in"` (speed up into it) or `"out"` (arrive fast and settle).
- `anchor` sets where across the frame the camera's focus lands, from 0 to 1 (default 0.5).
- `land` (beats) starts a clip slightly further in and settles it.
- `flash` puts a burst of light and a whoosh on the cut into a clip. `blur` adds motion blur to fast camera moves.
- `chip` is `[icon, label]`, the feature name on a montage shot. Icons are in `scripts/icons.mjs`.
- `callouts` are captions. With `"card": true` a caption becomes a card in the left column, with an optional smaller `sub` line; use it with `anchor`.
- `steps` and `step` show the section's steps with one lit. `"stepAt": "top"` puts them at the top of the frame.
- `glows` are gold outlines: `rects` is a list of `[x, y, width, height]` in app points.
- `clicks` adds click sounds.
- `pages` is a clip made of pictures that land in a pile, one every `every` beats from beat `first_page`.
- In `camera`, `callouts`, `clicks` and `glows`, a time can be a beat or a named mark.
- `energy` shapes the generated spare soundtrack.

## The longer cut

`timeline-long.json` is the earlier 2 min 49 s version. To rebuild it, copy the whole project folder to a new one beside it, put the file in place of the copy's `timeline.json`, then run `python scripts/fit_track.py` and the build there. Both cuts use the same clip and file names, so building one over the other breaks Resolve timelines made from the first.

## Version control

Git tracks the scripts, `timeline.json`, the FCPXML, the fonts and the recordings in `source/`. It leaves out `clips/`, `images/`, `audio/` and `review.mp4`, which the build makes again, `review-long.mp4` (a preview of the longer cut), and `renders/`. `audio/newtrack.mpeg` can't be rebuilt, so keep your own copy. After a fresh checkout, put it back, run `python scripts/fit_track.py`, then run the build before opening the timeline in Resolve.
