export const meta = {
  purpose:
    "Draw the model's edges in red over real frames, seen from where the phone was. Each sheet is the frame (labelled with its time in the clip), the frame with the model's edges, and the model alone. Look at them with view(path). It needs the readings checked first; with marks (or for the example) it runs that check itself when it has not been done. Uses Blender with no window; the model file is only read.",
  params: {
    clip: 'the clip or photo that was checked; "example" for the kit\'s example',
    model: 'the model (.blend, .glb, .gltf, .obj, .ply, .stl, .3mf) in the marks\' coordinates; "example" for the example cottage',
    at: "times in the clip, seconds (the nearest placed frame is used), e.g. [3, 9, 15]",
    frames: "frame numbers instead",
    marks: "a marks.json path, used to check the readings first when that has not been done",
    hide: "object name starts to leave out, e.g. \"Roof_,Hedge\"",
    only: "object name starts to draw alone",
    real: "exposure for a proper render as the third picture: 0.5 outside, 2 inside",
  },
  returns: "{sheets: [{path, frame, t, clock}], notes, reading} or the tracking status while the clip is still being placed",
  example: 'await scripts.run("overlay", { clip: "example", model: "example", at: [3, 15] })',
};
import fs from "node:fs";
import path from "node:path";

export default async function ({ footage }, { clip, model, at, frames, marks, hide, only, real } = {}) {
  const ex = clip === "example" || !clip;
  const p = ex ? footage.example.clip : clip;
  const list = (v) => (v == null ? undefined : Array.isArray(v) ? v : String(v).split(/[,\s]+/).filter(Boolean));
  const solved = fs.existsSync(path.join(footage.work(p), "solution.json"));
  const m = marks ?? (ex ? footage.example.marks : undefined);
  if (!solved && m) {
    const t = await footage.track(p, { wait: 50 });
    if (!t.done) return { ...t, next: "the clip is still being placed; run this script again once it is done" };
    if (!t.ok) return t;
    await footage.fit(p, { marks: m });
  }
  return footage.overlay(p, {
    model: model === "example" || (!model && ex) ? footage.example.model : model,
    ...(at != null ? { at: list(at).map(Number) } : {}), ...(frames != null ? { frames: list(frames).map(Number) } : {}),
    ...(hide ? { hide: list(hide) } : {}), ...(only ? { only: list(only) } : {}), ...(real ? { real: Number(real) } : {}),
  });
}
