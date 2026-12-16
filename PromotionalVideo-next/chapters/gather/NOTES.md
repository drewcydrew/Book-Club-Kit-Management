# Chapter: Gather - session notes

## Status

Placeholder recording generated at `chapters/gather/recording.mp4`. It is a stand-in until the real phone recording replaces it.

## Spec used

Taken from the "Chapter: Gather" section of `brief.md` and the request:

- Size: 554x1200 (phone), portrait
- Frame rate: 25 fps, constant
- Length: 13.48 s (brief says "about 13.5 s")
- Codec: H.264, yuv420p, no audio
- Background: solid `0x1f2937` (dark slate)
- Labels: "PLACEHOLDER: Gather recording (replace)" centred, and a live frame counter (`frame %{n}`) top-left
- Font: Arial, copied to a temp folder outside the project for drawtext only

Command (run from the temp folder so `fontfile=arial.ttf` resolves):

```
ffmpeg -y -f lavfi -i "color=c=0x1f2937:size=554x1200:rate=25" -t 13.48 -vf "drawtext=fontfile=arial.ttf:text='PLACEHOLDER\: Gather recording (replace)':x=(w-tw)/2:y=h/2:fontsize=36:fontcolor=white,drawtext=fontfile=arial.ttf:text='frame %{n}':x=20:y=20:fontsize=28:fontcolor=white" -c:v libx264 -pix_fmt yuv420p -an "C:/Book-Club-Kit-Management/PromotionalVideo-next/chapters/gather/recording.mp4"
```

## ffprobe result

```
codec_name=h264
width=554
height=1200
pix_fmt=yuv420p
r_frame_rate=25/1
avg_frame_rate=25/1
nb_frames=337
format duration=13.480000
audio streams: none
```

Checks: 554x1200 matches; 25 fps matches; duration 13.48 s is within 0.05 s of 13.48 s; 337 frames = 13.48 s x 25 fps; no audio stream.

## Unclear or missing in the brief for this chapter

1. **Frame size vs. cut format.** The brief's format is 1080p, but the Gather footage is 554x1200 (portrait phone). The assembly will need to scale or pillarbox it into a 1080p frame. The brief doesn't say which: device-frame mockup, letterbox, or full-bleed crop.
2. **Length.** The brief says "about 13.5 s" and the request says 13.48 s. Used 13.48 s. If the real recording runs differently, the card and caption timings in assembly will need to follow it. The brief doesn't give per-beat timings (scroll, book details, reorder).
3. **Beat timing.** The on-screen sequence (scroll preferences, open book details, reorder with arrows) has no timestamps, so the orchestrator can't align the captions ("Add a must-read...", "Preview every book...", "Reprioritise...") to moments in the footage.
4. **Card and caption durations.** The brief gives the card text and captions but not how long each shows or where it sits on screen.
5. **Recording source.** It isn't stated whether the real recording comes from a device, an emulator, or a simulator, or whether it should show a status bar or device chrome. That affects how it should be cropped.
6. **Data.** The brief says data is fictional with real book covers. Not stated whether the preferences page should use the Harbour Library / Harbour Readers seed data, so the re-recording needs to know which account to use.
7. **Spelling.** The caption "Reprioritise in a tap" uses British spelling. Kept as written in the brief.
