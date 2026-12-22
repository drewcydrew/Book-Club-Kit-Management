# Retime a new recording so its named moments fall where the earlier recording's did.
# python scripts/retime.py <old.json> <new.json> <new.mp4> <out.mp4>   then copy <old.json> beside <out.mp4>
import json, subprocess, sys
old_json, new_json, new_mp4, out_mp4 = sys.argv[1:5]
a = json.load(open(old_json)); b = json.load(open(new_json))
pts = [(0.0, 0.0)]
for k, o in sorted(a['marks'].items(), key=lambda kv: kv[1]):
    n = b['marks'][k]
    if o - pts[-1][0] >= 0.25 and n - pts[-1][1] >= 0.25: pts.append((o, n))
pts.append((pts[-1][0] + 30, pts[-1][1] + 30))   # after the last moment: as recorded, to the end
parts = []; labels = ''
for i in range(len(pts) - 1):
    (o0, n0), (o1, n1) = pts[i], pts[i + 1]
    r = (o1 - o0) / (n1 - n0)
    parts.append(f"[0:v]trim=start={n0}:end={n1},setpts=(PTS-STARTPTS)*{r:.6f}[s{i}]"); labels += f"[s{i}]"
    assert 0.6 < r < 1.6, (i, r)
graph = ';'.join(parts) + f";{labels}concat=n={len(pts)-1}:v=1:a=0,fps=50[v]"
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', new_mp4, '-filter_complex', graph, '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '12', '-pix_fmt', 'yuv420p', out_mp4], check=True)
print(out_mp4, 'segments', len(pts) - 1, 'speeds', round(min((pts[i+1][0]-pts[i][0])/(pts[i+1][1]-pts[i][1]) for i in range(len(pts)-1)), 3), round(max((pts[i+1][0]-pts[i][0])/(pts[i+1][1]-pts[i][1]) for i in range(len(pts)-1)), 3))
