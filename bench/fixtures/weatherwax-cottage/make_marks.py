"""Marks for the made-up film of Weatherwax Cottage, as a person would set them: each point of the drawing where it shows
in a few frames, within a pixel. One reading is wrong on purpose. Also a single frame as a lone photo, with its marks.

    python make_marks.py truth.json WORK/track.json       # writes marks.json, photo.jpg and photo-marks.json here

WORK/track.json is the kit's track of clip.mp4 at its default 5 frames a second (footage.track). Frame numbers in
marks.json follow that track's frames; a later track of the same clip at the same rate numbers them the same way.
"""
import json, os, random, subprocess, sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
truth, track = (json.load(open(a)) for a in sys.argv[1:3])
# What the reading of the drawing says, in the model's metres (reading.md). The bedroom window's right side is read
# as X 9220, not 9100: a figure taken off a picture of the sheet instead of the dimension line.
READ = {
    "front room window, left head": (1.2, 7.2, 2.1), "front room window, left sill": (1.2, 7.2, .9), "front room window, right head": (2.7, 7.2, 2.1),
    "door, left head": (4.6, 7.2, 2.05), "door, right head": (5.6, 7.2, 2.05), "bedroom window, left sill": (7.6, 7.2, .9), "bedroom window, left head": (7.6, 7.2, 2.1),
    "bedroom window, right head": (9.22, 7.2, 2.1), "corner, top of the wall": (10.8, 7.2, 2.75), "side window, front head": (10.8, 5.8, 2.1),
    "side window, back sill": (10.8, 4.3, .9), "side window, back head": (10.8, 4.3, 2.1),
}
TRUE = dict(READ, **{"bedroom window, right head": (9.1, 7.2, 2.1)})
FROM = {n: "sheet W-01, street side" if v[1] == 7.2 else "sheet W-01, right wall" for n, v in READ.items()}
rnd = random.Random(1)


def project(M, p, f, W, H):
    c = np.linalg.inv(np.array(M)) @ np.array([*p, 1.0])
    if c[2] > -.5: return None
    u, v = W / 2 + f * c[0] / -c[2], H / 2 - f * c[1] / -c[2]
    return (u, v) if 30 < u < W - 30 and 30 < v < H - 30 else None


k = track["image_size"][0] / truth["size"][0]
f, (W, H) = truth["f"] * k, track["image_size"]
points = {}
for name, p in TRUE.items():
    seen = {}
    for frame, t in sorted(track["frame_is"].items(), key=lambda q: int(q[0])):
        q = project(truth["cameras"][min(len(truth["cameras"]) - 1, round(t * truth["fps"]))], p, f, W, H)
        if q and frame in track["cameras"]: seen[frame] = [round(q[0] + rnd.uniform(-.7, .7), 1), round(q[1] + rnd.uniform(-.7, .7), 1)]
    pick = list(seen)[::max(1, len(seen) // 6)][:6]                   # a few frames from far apart, as one would choose them
    points[name] = {"xyz": list(READ[name]), "from": FROM[name], "obs": {q: seen[q] for q in pick}}
json.dump({"units": "m", "about": "Weatherwax Cottage, street side and right wall. xyz from reading.md; obs: frame -> pixel in the kit's track of clip.mp4 at 5 frames a second.", "points": points}, open(os.path.join(HERE, "marks.json"), "w"), indent=1)
print(f"marks.json: {len(points)} points, marked in {sum(len(p['obs']) for p in points.values())} places")

# One frame as a lone photo: the one that shows the most points, the misread one among them.
W0, H0 = truth["size"]; best = None
for i, M in enumerate(truth["cameras"]):
    vis = {n: project(M, p, truth["f"], W0, H0) for n, p in TRUE.items()}
    vis = {n: q for n, q in vis.items() if q}
    if "bedroom window, right head" in vis and (best is None or len(vis) > len(best[1])): best = (i, vis)
i, vis = best
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{(i + .5) / truth['fps']:.4f}", "-i", os.path.join(HERE, "clip.mp4"), "-frames:v", "1", "-q:v", "2", os.path.join(HERE, "photo.jpg")], check=True)
marks = {n: {"xyz": list(READ[n]), "from": FROM[n], "obs": {"1": [round(q[0] + rnd.uniform(-.7, .7), 1), round(q[1] + rnd.uniform(-.7, .7), 1)]}} for n, q in vis.items()}
json.dump({"units": "m", "about": f"photo.jpg is frame {i + 1} of clip.mp4 ({i / truth['fps']:.2f} s), taken as a lone photo. xyz from reading.md; obs: pixel in photo.jpg.", "points": marks}, open(os.path.join(HERE, "photo-marks.json"), "w"), indent=1)
print(f"photo.jpg: frame {i + 1} at {i / truth['fps']:.2f} s, {len(marks)} points marked")
