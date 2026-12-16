# Compare chapter: notes

## Spec used

- Footage: desktop window recording, placeholder
- Size: 1920x1200
- Frame rate: 25 fps
- Duration: 8.96 s (brief says "about 9 s")
- Codec: H.264, yuv420p, no audio
- Label: "PLACEHOLDER: Compare recording (replace)" with a live "frame %{n}" counter
- Background: solid #1f2937

Command (run from a temp directory that holds a copy of arial.ttf, so the font stays out of the project):

```
ffmpeg -y -f lavfi -i "color=c=0x1f2937:size=1920x1200:rate=25" -t 8.96 -vf "drawtext=fontfile=arial.ttf:text='PLACEHOLDER\: Compare recording (replace)':x=(w-tw)/2:y=h/2:fontsize=48:fontcolor=white,drawtext=fontfile=arial.ttf:text='frame %{n}':x=20:y=20:fontsize=32:fontcolor=white" -c:v libx264 -pix_fmt yuv420p -an "C:/Book-Club-Kit-Management/PromotionalVideo-next/chapters/compare/recording.mp4"
```

## ffprobe result

- codec_name: h264
- width x height: 1920 x 1200
- pix_fmt: yuv420p
- r_frame_rate / avg_frame_rate: 25/1
- nb_read_frames: 224 (8.96 s x 25)
- format duration: 8.960000 s
- streams: one video stream, no audio stream

## Unclear or missing in the brief for Compare

- **Pan and zoom targets.** The brief says the table "pans across the club columns and back" and that the sort is "zoomed in", but it gives no club names, column count, zoom level, or zoom region. The real recording will need these to match the cut.
- **Which club to sort by.** "Sorts by one club's ranking" does not name the club. The Compare captions do not name a club either.
- **Timing within the 9 s.** No split is given for scroll, pan, and sort, so the timing of the two captions is unknown.
- **Aspect ratio.** The footage is 16:10 (1920x1200), but the video is 1080p (16:9). The brief does not say whether footage is cropped, letterboxed, or scaled to fit.
- **Duration.** The brief says "about 9 s" and the spec here is 8.96 s, as instructed. The exact in-cut length should be confirmed with the orchestrator.
- **Card text and captions.** The card and captions are given, but the brief does not say how long each caption stays on screen or whether they overlap the footage.
- **Fictional data.** The brief says the data is fictional (Harbour Library and Harbour Readers). It does not say which book titles or club names should appear in the recording, so a recording could show real data by mistake.
