# Chapter: Share - notes

## Spec used

- Source: `chapters/share/recording.mp4` (placeholder, not the real recording).
- Frame size: 1920x1200 (desktop window).
- Frame rate: 25 fps.
- Duration: 9.04 s (the length given in the session instructions; the brief says "about 9 s").
- Codec: H.264, yuv420p, no audio.
- Content: plain dark background (`0x1f2937`), the label "PLACEHOLDER: Share recording (replace)" centred, and a live frame counter at top left (`frame %{n}`).
- Font: Arial, copied to a temp folder for drawtext only. Nothing was added to the project folder.

Generation command:

```
ffmpeg -y -f lavfi -i "color=c=0x1f2937:size=1920x1200:rate=25" -t 9.04 -vf "drawtext=fontfile=arial.ttf:text='PLACEHOLDER\: Share recording (replace)':x=(w-tw)/2:y=h/2:fontsize=48:fontcolor=white,drawtext=fontfile=arial.ttf:text='frame %{n}':x=20:y=20:fontsize=32:fontcolor=white" -c:v libx264 -pix_fmt yuv420p -an "C:/Book-Club-Kit-Management/PromotionalVideo-next/chapters/share/recording.mp4"
```

(run with the temp folder as working directory so `fontfile=arial.ttf` resolves)

## ffprobe result

```
codec_name=h264
profile=High
width=1920
height=1200
pix_fmt=yuv420p
r_frame_rate=25/1
avg_frame_rate=25/1
nb_frames=226
duration=9.040000
```

No audio stream. Duration is 9.04 s, within 0.05 s of the spec.

## Unclear or missing in the brief (Share)

1. **Length.** The brief says "about 9 s". I used 9.04 s because the session instructions specify it. Confirm this is the exact target, since the orchestrator's timeline depends on it.
2. **Frame size vs. the global spec.** The header says 1080p. This chapter is 1920x1200 (16:10), as the chapter section says. The orchestrator needs to scale or letterbox this to 1080p output. The brief does not say which.
3. **Zoom and timing.** "Zoomed in" on the shared link, with no zoom level, no start or end times, and no pan path. The split between the link and the PDF portions (roughly how many seconds each) is not stated.
4. **What the shared link is.** It is not stated whether this is the share URL in the app, a browser address bar, or the share dialog. It is also not stated which club or data it should show. The brief says all data is fictional (Harbour Library), so the real recording should use only fictional data.
5. **The compact PDF.** The brief does not say which PDF to show (the Harbour Readers club, or another one), its paper size (A4 or Letter), or whether it should be shown in a viewer or a full-screen preview. "One-page" is stated, but not its format.
6. **Caption timing.** Two captions are given, but there are no start times, durations, or whether each caption shows over the link or the PDF.
7. **Desktop window content.** The brief does not say whether the window should be a browser, the app itself, or a bare window. This affects the framing of the 1920x1200 capture.
