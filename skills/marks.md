Write marks.json: the points to check, each with where the drawing puts it and where it shows in the frames.

```json
{"units": "m",
 "points": {
   "door, left head":  {"xyz": [4.60, 7.20, 2.05], "from": "sheet W-01", "obs": {"12": [410, 220], "31": [255, 310]}},
   "handrail end":     {"obs": {"12": [700, 540], "40": [612, 498]}}},
 "distances": [{"points": ["door, left head", "door, right head"], "value": 1.00, "from": "sheet W-01", "known": true}]}
```

- `xyz`: where the reading of the drawing puts the point, in the model's coordinates and `units`. Never take
  it from the model being checked, or an error in the model agrees with itself.
- `from`: the sheet or source of the reading, so a `CHECK` can be traced back.
- `obs`: frame number to pixel `[x, y]`, in that frame's own pixels (the frames in the work folder's
  `frames/`, named `f_012.jpg`). Two or more frames per point, from places far apart. A point marked once
  can be followed into nearby frames with `check` and `follow: true`; look at `follow.jpg` (one row per
  point, a red cross on the spot in each frame) before trusting it.
- A point with no `xyz` is only measured: its position comes back in `measured`.
- `distances` compare two points' distance with the drawing's. With fewer than 4 points with `xyz`, a
  distance marked `known` sets the size alone, which is enough to check other distances.

Choosing points: 8 or more, sharp in both the drawing and the frames: door heads, window corners, wall ends,
step corners. At different heights, on more than one wall, not all in one plane or on one line. Points
seen from under 10 degrees apart are weak in depth.

Setting a mark: find the point in a frame with `view(path)`, then check it at full size with
`footage.loupe(frame, x, y)` and `view`: the ticks give the frame's own pixel numbers, so a mark can be moved
by reading them. Marks set by eye on a whole frame have been 39 to 75 px off; one group was on the wrong
flight of steps.

For a lone photo, every mark uses the key `"1"` and the photo's own pixels.
