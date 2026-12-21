#!/usr/bin/env python3
"""Place the camera for single frames or photos, with no tracking: for a view that would not track, or a lone photo.

    python one_frame.py photo.jpg marks.json work/solution.json                 # one photo: its marks are frame "1"
    python one_frame.py work/frames marks.json work/solution.json --lens other/work/track.json

marks.json is as in fit.py; one mark per point is enough, and every mark must be in that picture's own pixels. Every
frame with 5 or more marks that have xyz is placed on its own; 6 or more, at different heights and not on one line or
one wall, hold it well. --lens takes the focal length from a clip off the same phone that tracked well; without it
0.85 of the long side is assumed, and a few zooms either side are tried.
"""
import argparse, json, os, sys
import cv2, numpy as np
from scipy.optimize import least_squares

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('frames', help='a folder of f_NNN.jpg, or one photo (frame 1)'); p.add_argument('marks'); p.add_argument('out'); p.add_argument('--lens'); p.add_argument('--report', help='also write the result as JSON here')
a = p.parse_args(); m = json.load(open(a.marks)); lens = json.load(open(a.lens)) if a.lens else None; by = {}
single = os.path.isfile(a.frames)
path = (lambda f: a.frames) if single else (lambda f: os.path.join(a.frames, f'f_{f:03d}.jpg'))
for n, q in m['points'].items():
    if 'xyz' in q:
        for f, px in q.get('obs', {}).items():
            if not single or int(f) == 1: by.setdefault(int(f), []).append((n, q['xyz'], px))
cams = {}; size = None; rep = {'frames': {}, 'notes': []}; fl = None
for f, L in sorted(by.items()):
    if not os.path.exists(path(f)): rep['notes'].append(f'frame {f}: no picture'); print(f'frame {f}: no picture'); continue
    h, w = cv2.imread(path(f)).shape[:2]; size = [w, h]; fl = lens['f'] * max(w, h) / max(lens['image_size']) if lens else .85 * max(w, h)
    if len(L) < 5: rep['notes'].append(f'frame {f}: {len(L)} points, needs 5'); print(f'frame {f}: {len(L)} points, needs 5'); continue
    X, P = np.array([x for _, x, _ in L], float), np.array([q for *_, q in L], float); mid = X.mean(0)
    best = None; f0 = fl
    for zoom, drop in [(z, d) for z in ((.9, .95, 1, 1.05, 1.1, 1.15, 1.2) if len(L) > 5 else (1,)) for d in ([()] + [(i,) for i in range(len(L))] if len(L) > 5 else [()])]:      # a phone crops a little differently in every clip, and one wrong mark must not spoil the start
        fl = f0 * zoom; K = np.array([[fl, 0, w / 2], [0, fl, h / 2], [0, 0, 1.]]); keep = [i for i in range(len(L)) if i not in drop]; ok, rv, tv = cv2.solvePnP(X[keep] - mid, P[keep], K, None, flags=cv2.SOLVEPNP_SQPNP)
        if not ok: continue
        far = lambda v, K=K: np.linalg.norm(cv2.projectPoints(X - mid, v[:3], v[3:6], K, None)[0][:, 0] - P, axis=1)
        r = least_squares(far, np.concatenate([rv[:, 0], tv[:, 0]]), loss='soft_l1', f_scale=3, x_scale='jac')
        if (cv2.Rodrigues(r.x[:3])[0] @ (X - mid).T)[2].min() + r.x[5] > 0 and (best is None or r.cost < best[0]): best = (r.cost, r.x, far(r.x), fl)
    if best is None: rep['notes'].append(f'frame {f}: no camera fits these marks'); print(f'frame {f}: no camera fits these marks'); continue
    _, v, miss, fl = best; R = cv2.Rodrigues(v[:3])[0]; tv = v[3:6][:, None]; pos = mid - R.T @ tv[:, 0]
    cams[str(f)] = {'pos': pos.tolist(), 'R': R.tolist()}; print(f'frame {f}: camera at {np.round(pos, 2)}, focal {fl:.0f}, marks miss by {np.median(miss):.1f} px')
    order = sorted(zip(miss, L), key=lambda t: -t[0]); [print(f'   {e:5.1f} px  {n}') for e, (n, *_) in order]
    rep['frames'][str(f)] = {'camera': [float(x) for x in pos], 'focal_px': float(fl), 'median_miss_px': float(np.median(miss)), 'marks': [{'name': n, 'miss_px': float(e)} for e, (n, *_) in order]}
    flat = np.linalg.svd(X - mid)[1]
    if flat[1] < .05 * flat[0]: rep['notes'].append(f'frame {f}: the points lie almost on one line, so the camera is weakly held'); print(rep['notes'][-1])
if a.report: json.dump({**rep, 'solution': a.out if cams else None}, open(a.report, 'w'), indent=1)
if not cams: sys.exit('nothing placed')
json.dump({'units': m.get('units', 'm'), 'on_drawing': True, 'source': os.path.abspath(a.frames), 'frame_is': {'1': os.path.basename(a.frames)} if single else None, 'image_size': size, 'extract_fps': None, 'f': fl, 'k1': 0.0, 'cameras': cams, 'points': {}, 'surfaces': {}}, open(a.out, 'w'), indent=1); print('wrote', a.out)
