# Lands a pile of pages on the background, one after another.
#   python pages.py <job.json>   writes raw RGB 1920x1080 frames to stdout
#
# job.json: { "background": path, "pages": [path, ...], "frames": n, "landings": [frame each page lands on, ...] }
# Each page is a full-frame picture with transparency, already in its place; it arrives from below, a little larger.
import json
import math
import sys

import cv2
import numpy as np

W, H, TRAVEL = 1920, 1080, 9  # a page takes 9 frames to land
job = json.load(open(sys.argv[1], encoding='utf-8'))


def load(path):
    x = cv2.cvtColor(cv2.imread(path, cv2.IMREAD_UNCHANGED), cv2.COLOR_BGRA2RGBA).astype(np.float32) / 255
    return np.concatenate([x[..., :3] * x[..., 3:], x[..., 3:]], axis=2)  # premultiplied


def move(page, u):
    """The page at u (0 leaving, 1 landed)."""
    e = 1 - (1 - u) ** 3
    k, turn = 1.12 - .12 * e, math.radians((1 - e) * 5)
    c, s = k * math.cos(turn), k * math.sin(turn)
    cx, cy = W / 2, H / 2
    m = np.float32([[c, -s, cx - c * cx + s * cy], [s, c, cy - s * cx - c * cy + (1 - e) * 900]])
    return cv2.warpAffine(page, m, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)


under = lambda base, top: base * (1 - top[..., 3:]) + top[..., :3]
pile = cv2.cvtColor(cv2.imread(job['background'], cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
pile = cv2.resize(pile, (W, H), interpolation=cv2.INTER_AREA)
waiting = [(land, load(p)) for land, p in zip(job['landings'], job['pages'])]
for n in range(job['frames']):
    while waiting and n >= waiting[0][0]:
        pile = under(pile, waiting.pop(0)[1])
    frame = pile
    for land, page in waiting:
        if n <= land - TRAVEL: break
        # Four moments across the shutter, so the fast part of the move blurs.
        moving = sum(move(page, min(1, max(0, (n + j / 8 - land + TRAVEL) / TRAVEL))) for j in range(4)) / 4
        frame = under(frame, moving)
    # A slow push in over the whole shot.
    k = 1 + .035 * n / job['frames']
    m = np.float32([[k, 0, W / 2 * (1 - k)], [0, k, H / 2 * (1 - k)]])
    frame = cv2.warpAffine(frame, m, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    sys.stdout.buffer.write(np.clip(frame * 255 + .5, 0, 255).astype(np.uint8).tobytes())
