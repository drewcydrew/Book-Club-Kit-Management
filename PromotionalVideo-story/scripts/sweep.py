"""Writes images/sweep.mov: a 14-frame diagonal band of light with transparency, brightest as it covers the cut."""
import pathlib, subprocess
import numpy as np

out = pathlib.Path(__file__).resolve().parent.parent / 'images' / 'sweep.mov'
W, H, N = 1920, 1080, 14
y, x = np.mgrid[0:H, 0:W].astype(np.float32)
along = (x + (H - y) * .45) / (W + H * .45)
p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{W}x{H}', '-r', '25', '-i', '-',
                      '-vf', 'scale=out_color_matrix=bt709', '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le',
                      '-alpha_bits', '16', '-vendor', 'apl0', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', str(out)],
                     stdin=subprocess.PIPE)
for i in range(N):
    centre = -.25 + 1.5 * i / (N - 1)
    strength = np.sin(np.pi * (i + .5) / N) ** .6
    core = np.exp(-((along - centre) / .10) ** 2)
    halo = np.exp(-((along - centre) / .26) ** 2)
    img = np.empty((H, W, 4), np.uint8)
    img[..., 0] = 255
    img[..., 1] = np.clip(214 + 41 * core, 0, 255)
    img[..., 2] = np.clip(90 + 160 * core, 0, 255)
    img[..., 3] = np.clip((.95 * core + .5 * halo) * strength, 0, 1) * 255
    p.stdin.write(img.tobytes())
p.stdin.close()
assert p.wait() == 0
