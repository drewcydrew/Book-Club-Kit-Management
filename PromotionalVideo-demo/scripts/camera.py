# Places the composed device on the background with sub-pixel accuracy, frame by frame.
#   python camera.py <job.json>   raw RGBA device frames on stdin, raw RGB 1920x1080 frames on stdout
#
# job.json: { "background": path, "size": [w, h] of a device frame, "canvas": [W, H], "out": [w, h],
#             "frames": [[k, X, Y], ...] }  k is canvas pixels per device pixel; X, Y is where the device's
#             top-left corner goes on the canvas. ffmpeg's scale + overlay rounded both to whole pixels, which
#             made slow camera moves shake.
import json
import sys

import cv2
import numpy as np

job = json.load(open(sys.argv[1], encoding='utf-8'))
w, h = job['size']
CW, CH = job['canvas']
OW, OH = job['out']
bg = cv2.cvtColor(cv2.imread(job['background'], cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)
bg = cv2.resize(bg, (CW, CH), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
frame_bytes = w * h * 4
src, dst = sys.stdin.buffer, sys.stdout.buffer

def place(pre, k, X, Y):
    # scale works on pixel edges, warpAffine on pixel centres: the half-pixel terms make them agree.
    m = np.float32([[k, 0, X + 0.5 * k - 0.5], [0, k, Y + 0.5 * k - 0.5]])
    return cv2.warpAffine(pre, m, (CW, CH), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=0)


# A frame's entry is one [k, X, Y], or a list of them across the shutter for motion blur (averaged). Positions
# closer than a fifth of a canvas pixel are treated as one, so still moments cost nothing extra.
for entry in job['frames']:
    data = src.read(frame_bytes)
    if len(data) < frame_bytes:
        break
    rgba = np.frombuffer(data, np.uint8).reshape(h, w, 4).astype(np.float32) * (1 / 255)
    a = rgba[..., 3:4]
    pre = np.concatenate([rgba[..., :3] * a, a], axis=2)  # premultiplied, so edges blend cleanly
    samples = entry if isinstance(entry[0], list) else [entry]
    spread = max(abs(p[i] - samples[0][i]) * (w if i == 0 else 1) for p in samples for i in range(3))
    if spread < 0.2:
        samples = [samples[len(samples) // 2]]
    warped = place(pre, *samples[0])
    for p in samples[1:]:
        warped += place(pre, *p)
    if len(samples) > 1:
        warped *= 1 / len(samples)
    alpha = np.clip(warped[..., 3:4], 0, 1)
    out = bg * (1 - alpha) + np.clip(warped[..., :3], 0, 1) * 255
    out = cv2.resize(out, (OW, OH), interpolation=cv2.INTER_AREA)
    dst.write(np.clip(out + 0.5, 0, 255).astype(np.uint8).tobytes())
dst.flush()
