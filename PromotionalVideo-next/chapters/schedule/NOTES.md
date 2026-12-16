# Schedule chapter notes

## Spec used (from brief.md, "Chapter: Schedule")

- Footage: desktop window recording, 1920x1200, about 19.5 s
- Frame rate: 25 fps, H.264, yuv420p, no audio
- Duration used for the placeholder: 19.48 s (487 frames)

## Placeholder

Generated with ffmpeg: a solid `#1f2937` background, the label
"PLACEHOLDER: Schedule recording (replace)" centred, and a live
"frame N" counter at top left. Replace it by re-recording.

Command used:

```
ffmpeg -y -f lavfi -i "color=c=0x1f2937:size=1920x1200:rate=25" -t 19.48 -vf "drawtext=fontfile=arial.ttf:text='PLACEHOLDER\: Schedule recording (replace)':x=(w-tw)/2:y=h/2:fontsize=48:fontcolor=white,drawtext=fontfile=arial.ttf:text='frame %{n}':x=20:y=20:fontsize=32:fontcolor=white" -c:v libx264 -pix_fmt yuv420p -an chapters/schedule/recording.mp4
```

Run from a temp directory with `arial.ttf` copied there (font not kept in the project).

## ffprobe result

```
codec_name=h264
profile=High
width=1920
height=1200
pix_fmt=yuv420p
r_frame_rate=25/1
avg_frame_rate=25/1
nb_frames=487
duration=19.480000
audio: none
```

Duration is 19.48 s, within 0.05 s of the 19.48 target.

## Unclear or missing in the brief

1. **Frame size vs. format line.** The brief's "Format" says 1080p, but the Schedule footage spec is 1920x1200 (16:10). These don't match. The placeholder follows the chapter spec (1920x1200). Confirm which the orchestrator should use for assembly.
2. **Timing of the on-screen beats.** The brief says three titles are highlighted in turn, then the Kits view opens and a kit's calendar expands. It gives no per-beat timings, so the split of the 19.5 s is not known.
3. **Zoom levels and targets.** "Zoomed in" is stated but no zoom factor or focus region is given, and the names of the three highlighted titles are not given.
4. **Kits view.** The name of the view and the kit whose calendar expands are not specified. It is not clear whether the Kits view is a separate screen to record.
5. **Caption timing.** Three captions are listed, but no start or end time or order is given for each. Their order is assumed to match the list order.
6. **Card and title overlays.** The chapter card text ("Every meeting, every kit, one view.") is listed. It is not stated whether the card is part of this footage or added by the orchestrator.
7. **Data state.** The brief says all data is fictional (Harbour Library / Harbour Readers). It does not say which seed data or which club/kit should be visible during the recording.
