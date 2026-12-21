#!/usr/bin/env python3
"""A close look at one spot of a frame, to set or check a mark: the spot enlarged, a cross on it, and pixel ticks.

    python loupe.py frame.jpg 410 220 out.jpg              # 40 px round the spot, 6 times larger
    python loupe.py frame.jpg 410 220 out.jpg --r 80 --zoom 4

The ticks along the edges are labelled with the frame's own pixel numbers, so a mark can be moved by reading them.
"""
import argparse
import cv2, numpy as np

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('frame'); p.add_argument('x', type=float); p.add_argument('y', type=float); p.add_argument('out'); p.add_argument('--r', type=int, default=40); p.add_argument('--zoom', type=int, default=6)
a = p.parse_args(); im = cv2.imread(a.frame)
if im is None: raise SystemExit(f'cannot read {a.frame}')
r, z = a.r, a.zoom; x0, y0 = int(round(a.x)) - r, int(round(a.y)) - r
pad = cv2.copyMakeBorder(im, r, r, r, r, cv2.BORDER_CONSTANT, value=(40, 40, 40)); crop = pad[y0 + r:y0 + 3 * r, x0 + r:x0 + 3 * r]
big = cv2.resize(crop, None, fx=z, fy=z, interpolation=cv2.INTER_NEAREST); m = 46; out = cv2.copyMakeBorder(big, m, m, m, m, cv2.BORDER_CONSTANT, value=(255, 255, 255))
step = 10 if r <= 60 else 20
for v in range((x0 // step + 1) * step, x0 + 2 * r, step):
    q = m + int((v - x0 + .5) * z); cv2.line(out, (q, m - 8), (q, m), (0, 0, 0), 1); cv2.putText(out, str(v), (q - 14, m - 12), 0, .4, (0, 0, 0), 1, cv2.LINE_AA)
for v in range((y0 // step + 1) * step, y0 + 2 * r, step):
    q = m + int((v - y0 + .5) * z); cv2.line(out, (m - 8, q), (m, q), (0, 0, 0), 1); cv2.putText(out, str(v), (2, q + 4), 0, .4, (0, 0, 0), 1, cv2.LINE_AA)
c = (m + int((a.x - x0 + .5) * z), m + int((a.y - y0 + .5) * z)); cv2.drawMarker(out, c, (0, 0, 255), cv2.MARKER_CROSS, 4 * z, 1)
cv2.putText(out, f'{a.frame.rsplit("/", 1)[-1]}  ({a.x:.1f}, {a.y:.1f})', (m, out.shape[0] - 16), 0, .5, (0, 0, 0), 1, cv2.LINE_AA)
cv2.imwrite(a.out, out); print(a.out)
