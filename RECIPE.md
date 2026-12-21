# Recipe: footage kit

## What it answers

Whether a 3D model of a building, a room or an object, or the sizes read off its drawing, match phone video or
photos of what was built. It covers a clip's facts before use, frames to watch and count, where the phone was in each frame,
each reading of the drawing `ok`, `CHECK` or `weak`, a single photo placed from marked points, the model drawn over the
frames, and the differences with their times in the clip. It also copies clips straight off an Android phone.

## What it needs

- `ffmpeg` and `ffprobe` on PATH.
- Python 3.10 or later; `build.sh` makes `.venv` with numpy, SciPy, OpenCV (headless) and pycolmap 4.x (about
  480 MB), with `uv` when it is there.
- Blender 4.2 or later for overlays only (`BLENDER` setting, default `blender`).
- `adb` for copying off a phone only, with the phone paired over wireless debugging or on a cable.
- The build downloads the Python packages; after that the kit uses no network, keys or accounts.

## What it reads and runs

- Reads clips, photos, marks files and model files the question names. Runs ffprobe and ffmpeg on them, the kit's
  Python tools in `.venv`, Blender with no window (the model is opened and never saved), and adb.
- Writes one work folder per clip under ask-kit's state folder (`footage-work`) or `FOOTAGE_WORK`, and a new file
  where a request names one. `footage.pull` (adb pull) writes into `FOOTAGE_DIR` and is withheld unless the ask may
  act. Nothing is uploaded.

## Rebuild it from an empty folder

`ask-kit.toml` with one `module` source named `footage`, `acts = ["footage.pull"]`, `requires = ["ffmpeg", "ffprobe"]`,
settings `FOOTAGE_DIR`, `FOOTAGE_WORK`, `BLENDER` and `CALLER_DIR` (detected with `pwd`), and a `[[build]]` running
`sh build.sh`. Two roles: `footage-checker` (a whole clip against a model, the report in four parts) and
`picture-reader` (one photo: a size, a count, a placement).

Python tools in `tools/`, each a command with `--help`:

- `track.py SOURCE WORK [--fps 5] [--from S --to S] [--pairs auto|all|near]`: frames from a clip (four read per frame
  kept, the sharpest kept; shrunk to 1600 px, never enlarged) or a photo folder, then pycolmap (SIFT, exhaustive
  matching up to 160 frames, sequential above, incremental mapping, one SIMPLE_RADIAL camera). Writes `track.json`
  per connected piece (`track_2.json` and on) with each frame's time in the clip (`frame_is`), focal, k1, miss and
  point count.
- `follow.py MARKS FRAMES TRACK`: a point marked once is followed with pyramidal Lucas-Kanade both ways while the
  flow comes back within half a pixel; up to six marks kept per point; `follow.jpg` shows each.
- `fit.py TRACK MARKS SOLUTION [--tol] [--report]`: triangulates each marked point (reweighted, so one bad mark
  cannot drag it), finds the similarity transform most points agree on (best of triples, then reweighted), settles
  it on the pixels with least squares, and gives each reading ok (within tol, default 1% of the points' spread),
  weak (within tol plus twice what a careful mark could miss by from those angles) or CHECK.
- `one_frame.py FRAMES|PHOTO MARKS SOLUTION [--lens TRACK] [--report]`: PnP (SQPNP) on 5 or more marks, trying zooms
  of 0.9 to 1.2 and leaving each mark out in turn, then least squares.
- `overlay.py SOLUTION FRAMES OUT IDS... --model M`: renders facing and object passes with Blender Workbench from
  each solved camera (`views_in_blender.py`), takes edges where either changes, straightens the frame for k1, and
  writes frame, frame with red edges, and model side by side, labelled with the frame's time.
- `threemf.py`: the meshes of a 3MF (a zip of XML: objects, components, build transforms), so a printed part kept
  only as 3MF can be overlaid; Blender has no 3MF import.
- `watch.py` (frames every N s or at times, contact sheets of 24 with times) and `loupe.py` (a spot enlarged with
  pixel ticks).

`footage.mjs` exports `make({settings, kitDir, act})` returning `probe`, `phone`, `pull`, `small`, `watch`, `loupe`,
`track` (detached `sh -c` job writing `track.log`, `track.pid` and `track.exit`, kept and reused while the clip and
settings are unchanged), `wait`, `times`, `fit`, `photo`, `overlay`, `status`, `works`, `work`, `py` and `example`.
Scripts `clip`, `phone`, `watch`, `place`, `check`, `photo`, `overlay` each take `"example"` for the kit's own example.

Playbooks in `skills/`: ask-for-footage, copy-off-phone, marks, reading-pictures, differences.

## Bench

`bench/questions.json`: a no-model run that tracks the example (about three minutes, its result kept for the rest), a
no-model clip check, and six questions: the clip's facts, the misread reading, the frames the tracker lost, the lone
photo, the overlay, and copying off the phone. The example in `bench/fixtures/weatherwax-cottage/` is rendered by
`film.py` from floorplan's example cottage; `make_marks.py` sets the marks from the film's true camera path with one
reading misread by 120 mm along x.
