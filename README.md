# ask-kit-footage

An [ask-kit](https://github.com/temet-ai/ask-kit) kit that lets your coding agent's `ask` tool check a 3D model of a
building, a room or an object, or the sizes someone read off its drawing, against phone video or photos of the real
thing. A cheap language model runs the kit's tools outside your agent's context: it checks the clip, pulls frames to watch and
count, works out where the phone was in each frame, says which readings of the drawing the footage disagrees with,
and draws the model over the frames. Every finding comes back with its time in the clip and the picture that shows it.

Questions from its bench, put to the kit's own example (a made-up cottage filmed by a made-up phone, with one
reading misread on purpose):

- Which reading does the footage disagree with, along which axis, and by how much?
- Which part of the clip could the tracker not place, by time in the clip, and what would fix it?
- Draw the model over the clip at 3 s and at 15 s, and give me the pictures.

## Install

You need [ask-kit](https://github.com/temet-ai/ask-kit#set-it-up), `ffmpeg` and `ffprobe`, and Python 3.10 or later
(the build uses `uv` when it is on PATH, and asks it for Python 3.12). Overlays need [Blender](https://www.blender.org/)
(tested with 5.3) on PATH, or named in the `BLENDER` setting. Copying clips off an Android phone needs `adb`.

Paste this into your agent:

```
Read ~/.config/ask-kit/AGENTS.md, then add this kit: github.com/temet-ai/ask-kit-footage
```

Or run it yourself:

```sh
ask-kit kit install temet-ai/ask-kit-footage        # shows what it reaches, changes and runs
ask-kit kit install temet-ai/ask-kit-footage --yes  # installs and enables it
```

Install runs `build.sh`, which makes the kit's own Python environment in `.venv` with numpy, SciPy, OpenCV and
pycolmap (about 480 MB). A kit used in place with `ask-kit kit link` needs `sh build.sh` run once by hand. Restart
your agents so `ask` lists `footage`.

## What it carries

| Script | What it gives |
|---|---|
| `clip` | length, frame rate, size, rotation, HDR, bitrate, the phone it came from, and problems in plain words |
| `phone` | the newest videos and photos on an Android phone over adb, and copying one off at full quality |
| `watch` | a frame every few seconds, and contact sheets with each frame's time |
| `place` | where the phone was in each frame, with pycolmap, as a background job whose result is kept |
| `check` | each reading of the drawing `ok`, `CHECK` or `weak`, how far off, along which axis, and the frames it was marked in |
| `photo` | a single photo placed from 6 or more marked points |
| `overlay` | the model's edges in red over the frames, with Blender; the model as .blend, .glb, .gltf, .obj, .ply, .stl or .3mf |

| | |
|---|---|
| Skills | `ask-for-footage`, `copy-off-phone`, `marks`, `reading-pictures`, `differences`: playbooks the investigator loads when the job calls for one |
| Roles | `footage-checker` for a model checked against a whole clip or photo folder; `picture-reader` for one photo or frame: a size, a count, a placement |
| Tools | `tools/*.py`: `track`, `follow`, `fit`, `one_frame`, `overlay`, `watch`, `loupe`, `threemf`, each runnable on its own (`--help`) |

The investigator looks at each picture it makes with `view(path)`.

Each script also runs with no language model: `ask-kit run footage check clip=example`, or `ask(do: "footage.check", params:
{ clip })` from an agent. `"example"` stands for the kit's own example in every script.

## What it can change

Copying a file off the phone (`footage.pull`, the `phone` script with `pull`) needs the ask to act (`act: true`). It
writes the file to `~/Videos/footage` (the `FOOTAGE_DIR` setting) or where the request says, never over an existing
file. Listing what is on the phone only reads.

Everything else writes only into one work folder per clip (frames, tracks, marks, verdicts, overlays), under ask-kit's
state folder (`~/.local/state/ask-kit/footage-work`, or the `FOOTAGE_WORK` setting), or to a new file a request names.
The caller's marks are copied into the work folder before anything changes them. A model file is opened by Blender
and never saved. The kit changes no model, build script or drawing.

Clips, frames and everything made from them stay in those folders on your machine; the kit uploads nothing, and its
instructions tell the investigator never to send a picture anywhere. The pictures the investigator looks at with
`view(path)` (contact sheets, loupes, overlays) do go to the language model that ask-kit runs on, like any other
text of the investigation. With footage of a home, that is the model provider you configured for ask-kit, unless it
runs on your own machine.

## How well it works

`bench/questions.json` holds six questions and two script runs, put to the kit's example: Weatherwax Cottage, rendered
from [floorplan](https://github.com/temet-ai/floorplan)'s example model by a made-up phone walking along the street
side and round the corner (18 s, 1280x720). Run with no language model, the tools placed 83 of 90 frames in
about three minutes, with tracked points landing 0.43 px from where they were seen on average (under a pixel is good), flagged the one misread window (120 mm along x) as `CHECK`, 131 mm off along x, with the other
eleven readings `ok` within 19 mm, and placed the lone photo's camera about 3 cm from the position it was rendered from. The overlay's red
edges lie within about 3 px of the cottage's real edges. `node test/footage.test.mjs` runs the quick checks;
`FOOTAGE_SLOW=1` runs the whole example. `ask-kit kit test footage` runs the bench on a language model.

Its first run, on Gemini 4 Hydrogen (low) through the agy CLI, passed 6 of 8 in 15 minutes. The two that failed (the
misread reading and the overlay) ran out of their 300 s while a bug made each question track the clip again. That bug
is fixed and covered by the slow test; the bench has not been run again.

## Where it comes from

The tools began as floorplan's footage tools (`tools/footage/`), its `check-with-footage` and `reading-pictures`
skills and its `footage-checker` agent, made generic for any building, room or object. The tips in the playbooks
come from mistakes made checking the first real house.
