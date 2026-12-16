# New promo video (work in progress)

A separate folder for the next Book Club Paradise promo, so it doesn't touch the current one in `PromotionalVideo/`.

## Layout

| Path | What it is |
|---|---|
| `recording/` | **The new promo**, recorded from the redesigned app. Import its `book-club-paradise-promo.fcpxml` into Resolve. `review.mp4` is a quick preview without captions. |
| `brief.md` | The chapter brief. **Edit this.** It is the source of truth for titles, captions, timings and what each chapter shows. |
| `chapters/<chapter>/` | One folder per chapter, owned by that chapter's session. |
| `chapters/<chapter>/recording.mp4` | The chapter's footage. Placeholder until the real recording replaces it. |
| `chapters/<chapter>/NOTES.md` | What the chapter session did and what it still needs. |
| `assembly/` | The orchestration session's work: the timeline description and the build. Owned by the orchestrator only. |

## Recording again

From the repository root, in PowerShell. This records every chapter in one run and replaces what is in `recording/`:

```powershell
$env:PROMO_DIR = 'PromotionalVideo-next/recording'
node --import tsx scripts/about-screenshots/capture.ts --record=promo-marketing --replace
Remove-Item Env:PROMO_DIR
```

Without `PROMO_DIR`, the command writes to `PromotionalVideo/` and replaces the current promo. `chapters/` and `assembly/` hold the earlier placeholder footage, which `recording/` does not use.

## Rules for chapter sessions

- Work only inside your own `chapters/<chapter>/` folder.
- Don't edit `brief.md`, `README.md`, `assembly/`, or anything in the repository outside this folder.
- Don't commit, stage or push anything. The user handles git.
- Use the spec in `brief.md` for your chapter: size, frame rate and length.

## Placeholder footage

Each chapter's `recording.mp4` is a stand-in with the same format as the real recording: H.264, 25 fps, no audio, and the same frame size. It carries a visible label and a frame counter, so it's obvious it's a placeholder. Replace it by re-recording, then rerun the chapter's session to check the new file.
