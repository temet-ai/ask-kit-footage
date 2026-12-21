#!/usr/bin/env python3
"""Mark each point once and let this find it in the frames around it, so fit.py has several views of every point.

    python follow.py marks.json work/frames work/track.json --span 12

Each point with one mark in "obs" is followed. New marks are written back into marks.json, at most --keep per point and
as far apart as the point could be followed both ways and come back to within half a pixel. Look at follow.jpg (next to
marks.json, one row per point, a red cross on the spot in each frame) before trusting them.
"""
import argparse, json, os
import cv2, numpy as np

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('marks'); p.add_argument('frames'); p.add_argument('track'); p.add_argument('--span', type=int, default=12, help='how many frames to follow each way'); p.add_argument('--keep', type=int, default=6)
a = p.parse_args(); m = json.load(open(a.marks)); placed = set(json.load(open(a.track))['cameras']); cache = {}; LK = dict(winSize=(31, 31), maxLevel=4, criteria=(3, 40, .01))


def name(f): return os.path.join(a.frames, f'f_{f:03d}.jpg')


def im(f):
    if f not in cache: cache[f] = cv2.imread(name(f), 0)
    return cache[f]


def look(f, q, r=40):
    g = cv2.copyMakeBorder(cv2.imread(name(f)), r, r, r, r, cv2.BORDER_CONSTANT); x, y = (int(round(v)) for v in q); c = cv2.resize(g[y:y + 2 * r, x:x + 2 * r], (160, 160), interpolation=cv2.INTER_CUBIC)
    cv2.drawMarker(c, (80, 80), (0, 0, 255), 0, 60, 1); cv2.putText(c, str(f), (4, 14), 0, .45, (0, 255, 255), 1); return c


rows = []; followed = 0
for n, q in m['points'].items():
    if len(q.get('obs', {})) != 1: continue
    f0, p0 = next(iter(q['obs'].items())); f0 = int(f0); got = {f0: np.array(p0, float)}
    if not os.path.exists(name(f0)): print(f'  {n}: frame {f0} is not in {a.frames}, skipped'); continue
    for way in (1, -1):
        cur = np.array(p0, 'f')[None, None]
        for f in range(f0 + way, f0 + way * (a.span + 1), way):
            if str(f) not in placed or not os.path.exists(name(f)): break
            new, s1, _ = cv2.calcOpticalFlowPyrLK(im(f - way), im(f), cur, None, **LK); back, s2, _ = cv2.calcOpticalFlowPyrLK(im(f), im(f - way), new, None, **LK); h, w = im(f).shape; x, y = new[0, 0]
            if not (s1[0, 0] and s2[0, 0]) or np.linalg.norm(back - cur) > .5 or not (12 < x < w - 12 and 12 < y < h - 12): break
            got[f] = new[0, 0].astype(float); cur = new
    F = sorted(got); pick = sorted({F[i] for i in np.linspace(0, len(F) - 1, min(a.keep, len(F))).round().astype(int)} | {f0}); q['obs'] = {str(f): [round(float(v), 1) for v in got[f]] for f in pick}; followed += 1
    print(f'  {n:34s} {len(F)} frames, {F[0]} to {F[-1]}' + ('   (not followed: mark it in another frame by hand)' if len(F) == 1 else ''))
    t = [look(f, got[f]) for f in pick][:a.keep + 1]; rows.append(np.hstack(t + [np.zeros((160, 160, 3), 'uint8')] * (a.keep + 1 - len(t))))
json.dump(m, open(a.marks, 'w'), indent=1)
if rows: out = os.path.join(os.path.dirname(os.path.abspath(a.marks)), 'follow.jpg'); cv2.imwrite(out, np.vstack(rows)); print('wrote', a.marks, 'and', out)
elif not followed: print('nothing to follow: every point already has more than one mark, or none')
