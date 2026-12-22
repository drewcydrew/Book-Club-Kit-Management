# Book Club Paradise marketing video

A 1 min 44 s film for people who have never seen the app: a librarian leaves the book club spreadsheet behind, and in four steps (Define, Gather, Generate, Publish) ends with a clear schedule to hand out. Drawn people use the app, and real recordings of it play inside their devices. 1920 × 1080, 25 fps, cut to the promo song (125 BPM). No voice-over.

It follows the Collection Paradise marketing video (`C:\CollectionParadise\MarketingVideo`): the same engine, drawing kit, fonts and look.

`storyboard.md` has the scenes, times and headlines. The earlier nine-scene cut (1 min 59 s) is kept as `review-9-scene.mp4` and `timeline-9-scene.json`.

## Open it in Resolve

1. Install the fonts in `fonts/` if they aren't already (select them, right-click, **Install**). They are only needed if you retype a headline in Resolve.
2. **File → Import → Timeline** and choose `book-club-paradise-marketing.fcpxml`. Leave this folder where it is: the timeline uses full file paths.

| Track | Holds |
|---|---|
| Video 1 | The six scenes, with a marker at the start of each |
| Video 2 | Each scene's words (headlines, the step strip and the web address) on a clear background, so they can be turned off or replaced |
| Audio 1 | Music (promo song): the track the film is cut to |
| Audio 2 | Music (dub house): the alternative, muted. To use it, enable it and mute Audio 1 |

`review.mp4` is the film with the promo song, and `review-dub.mp4` is the same picture with the dub house track.

## Build

```powershell
node scripts\animate.mjs film --draft                 # half size, words baked in: review-draft.mp4
node scripts\animate.mjs film --draft --scene gather  # re-render one scene, keep the rest
node scripts\animate.mjs still generate 31.5 out.png  # one frame of a scene, at a time in seconds
node scripts\animate.mjs film                         # full quality: clips/, both review files and the Resolve timeline
python scripts\music.py                               # the promo song, arranged to the film
python scripts\music.py --song dub                    # the dub house alternative
python scripts\check.py --isolation                   # checks the build, and that the projects it reads are untouched
```

A scene's clip is reused until its code, its footage or its length changes. Use drafts while a change is being tried, then a full build. Needs Node, ffmpeg, Python with numpy, and Playwright (`npm install` once).

The build reads, and never writes to:

- `source\`: every app recording the film uses. None is read from `..\PromotionalVideo-story` any more.
- `..\PromotionalVideo\stems` and `C:\CollectionParadise\NewStems`: the music stems.
- `..\assets\icon.png` (the app's logo): copied to `assets\logo.png`. Copy it again if the logo changes.

## How it works

- `timeline.json` lists the scenes in order, each with its length in bars (one bar is 1.92 seconds, one beat is 0.48 seconds) and the app recordings its devices show.
- The film is cut to the beat. Each tap in a recording, and each timed moment of the animation, is named in `timeline.json` with the beat it lands on. The build works out how fast each recording plays between its taps, and passes the times to the scene, so the recording, the hands and the animation always move together.
- `scenes/` holds one file per scene. Each is a function of time that returns the whole frame, so any frame can be drawn on its own. `scenes/kit.js` has the shared parts: people, rooms, devices, kits, cards, headlines and the camera.
- `scripts/animate.mjs` cuts the recordings into frames, draws every frame of every scene in a browser with a fixed clock, and joins the result with the music.

## Change something

| To change | Edit |
|---|---|
| A headline | The `headline(...)` line in that scene's file |
| The questions in the opening | `QUESTIONS` at the top of `scenes/1-opening.js` |
| The names in the step strip | `STEPS` in `scenes/kit.js`; each scene picks its step with `steps(n)` |
| How a kit is drawn | `kitBag` in `scenes/kit.js` |
| A scene's length, or the order | `bars` in `timeline.json`; then `ARRANGEMENT` in `scripts/music.py`, which must cover the same bars |
| What the music does under a scene | `ARRANGEMENT`, `GAPS`, `SWELLS` and `CRASHES` in `scripts/music.py`, then `python scripts/music.py --table` |
| Which part of a recording a device shows | `footage` in `timeline.json`: `from` and `to` are seconds in the recording, `at` and `dur` are when and how long it plays in the scene |
| When a tap happens | `keys` in that footage: `[seconds in the recording, beat of the scene, name]`. Change the beat and everything tied to that name moves with it |
| When a card, kit or pulse moves | `beats` in that scene of `timeline.json`, in beats from the scene's start |
| Where a hand points | The pointer path near the top of the scene: `[seconds in the recording, x, y]` in the recording's points |
| How bouncy landings are, or how high people hop | `POP` and `HOP` at the top of `scenes/kit.js` (0 turns each off) |
| A person's colour, skin or hair | `PEOPLE` in `scenes/kit.js` |
| A camera move | The `track([...])` list in the scene: `[seconds, zoom, x, y]` |

## Rules

- Everything inside a device is a real recording of the app, with made-up data. People, the spreadsheet, kits and cards are drawn outside the devices. The pages in the opening, Publish and the close are pictures of the PDF the app exported (`assets\pages`, made from `source\pages`).
- Gather is recorded on a phone, using the ranking tray and compact ranking list added to the app on 22 Dec 2026. The earlier tablet recording is kept as `source\gather-tablet.mp4` (take `gatherTablet`).
- Nobody is named or given a job title. The names in the recordings (the demo library's member and admin) are made up.
- The Generate recording is cut between 10.6 and 12.95 seconds. There the app's panel says "Could not be assigned (1)" although every meeting was filled; the "1" is a note about fairness.
- To record the footage again, from the repository root: `node --import tsx scripts/about-screenshots/story.ts --take=compare,generate,clash,loans,member,define,gather,adjust,pickup,export --out=<a new folder>`. `clash` also writes `publish`; `define` writes `plan`, `kit` and `invite`; `export` also writes the PDF's pages. A new recording's taps land a few hundredths of a second away from the last one's, so either retime it with `scripts\retime.py` to the moments in the `.json` beside the recording in `source\`, or update the `keys` in `timeline.json` and the pointer paths in the scenes.
