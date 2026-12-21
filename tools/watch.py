#!/usr/bin/env python3
"""Frames to watch and count: a frame every few seconds (or at given times), and contact sheets with each frame's time.

    python watch.py clip.mp4 out/ --every 2                  # a frame every 2 s, and sheets of 24
    python watch.py clip.mp4 out/ --at 12.5,68,70.5          # these times only, in seconds
    python watch.py clip.mp4 out/ --every 0.5 --from 60 --to 75
    python watch.py photos/ out/                             # a sheet of a folder of photos, each with its name

Writes out/t_0012.50.jpg for each frame (long side --long) and out/sheet_01.jpg and so on, then prints one line of
JSON: {"frames": [{"t", "path"}], "sheets": [{"path", "from", "to"}]}.
"""
import argparse, glob, json, math, os, subprocess, sys
import cv2, numpy as np

PHOTO = ('.jpg', '.jpeg', '.png', '.webp')


def clock(t): return f'{int(t // 60)}:{t % 60:04.1f}'


def grab(clip, t, path, long):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t:.3f}', '-i', clip, '-frames:v', '1', '-vf', f'scale=w={long}:h={long}:force_original_aspect_ratio=decrease', '-q:v', '3', path], check=True)
    return os.path.exists(path)


def sheets(items, out, cols, per, thumb):
    made = []
    for s in range(0, len(items), per):
        part = items[s:s + per]; ims = []
        for label, path in part:
            im = cv2.imread(path)
            if im is None: continue
            k = thumb / im.shape[1]; im = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
            cv2.rectangle(im, (0, 0), (8 + 11 * len(label), 26), (0, 0, 0), -1); cv2.putText(im, label, (5, 19), 0, .6, (255, 255, 255), 1, cv2.LINE_AA); ims.append(im)
        if not ims: continue
        h = max(i.shape[0] for i in ims); ims = [cv2.copyMakeBorder(i, 0, h - i.shape[0], 0, 0, cv2.BORDER_CONSTANT) for i in ims]
        ims += [np.zeros_like(ims[0])] * (-len(ims) % cols)
        rows = [np.hstack([np.pad(i, ((2, 2), (2, 2), (0, 0)), constant_values=255) for i in ims[r:r + cols]]) for r in range(0, len(ims), cols)]
        path = os.path.join(out, f'sheet_{len(made) + 1:02d}.jpg'); cv2.imwrite(path, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 85])
        made.append({'path': path, 'from': part[0][0], 'to': part[-1][0], 'pictures': len(part)})
    return made


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('source'); p.add_argument('out')
    p.add_argument('--every', type=float, default=2.0); p.add_argument('--at', default=''); p.add_argument('--from', dest='start', type=float, default=0); p.add_argument('--to', dest='end', type=float, default=0)
    p.add_argument('--long', type=int, default=1280); p.add_argument('--cols', type=int, default=4); p.add_argument('--per', type=int, default=24); p.add_argument('--thumb', type=int, default=400)
    a = p.parse_args(); os.makedirs(a.out, exist_ok=True)
    if os.path.isdir(a.source):
        files = sorted(f for f in glob.glob(os.path.join(a.source, '*')) if f.lower().endswith(PHOTO))
        if not files: sys.exit(f'no photos in {a.source}')
        print(json.dumps({'frames': [{'name': os.path.basename(f), 'path': f} for f in files], 'sheets': sheets([(os.path.basename(f), f) for f in files], a.out, a.cols, a.per, a.thumb)})); return
    length = float(json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', a.source], capture_output=True, text=True, check=True).stdout)['format']['duration'])
    end = min(a.end or length, length)
    if a.at: times = [float(x) for x in a.at.replace(' ', '').split(',') if x]
    else:
        step = max(a.every, .04); n = int(math.floor((end - a.start) / step + 1e-9)) + 1; times = [round(a.start + i * step, 3) for i in range(n)]
        if len(times) > 400: sys.exit(f'{len(times)} frames: too many to watch. Take a longer --every or a shorter --from/--to.')
    frames = []
    for t in times:
        if not 0 <= t < length: continue
        path = os.path.join(a.out, f't_{t:07.2f}.jpg')
        if grab(a.source, t, path, a.long): frames.append({'t': t, 'clock': clock(t), 'path': path})
    print(json.dumps({'length': length, 'frames': frames, 'sheets': sheets([(f['clock'], f['path']) for f in frames], a.out, a.cols, a.per, a.thumb)}))


if __name__ == '__main__': main()
