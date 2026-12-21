// The footage kit on its own example, with no model. Quick checks always; the whole run (track the made-up film,
// find the one misread window, place the lone photo, draw the overlay) when FOOTAGE_SLOW=1, about four minutes.
//
//   node test/footage.test.mjs
//   FOOTAGE_SLOW=1 node test/footage.test.mjs
//
// Work goes into a new temporary folder, never into ask-kit's state.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { make } from "../footage.mjs";

const kitDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const work = fs.mkdtempSync(path.join(os.tmpdir(), "footage-test-"));
const f = make({ settings: { FOOTAGE_WORK: work }, kitDir, act: false });

const p = await f.probe(f.example.clip);
assert.equal(p.seconds, 18);
assert.equal(p.fps, 12);
assert.equal(`${p.width}x${p.height}`, "1280x720");
assert.equal(p.hdr, false);
assert.equal(p.fit, true);
assert.match(p.notes.join(" "), /no camera metadata/);

await assert.rejects(f.pull("PXL_1.mp4"), /not in this ask/);
assert.equal(f.work(f.example.clip), f.work(f.example.clip));
assert.ok(f.work(f.example.clip).startsWith(work));
console.log("quick checks pass");

if (process.env.FOOTAGE_SLOW) {
  const t = await f.track(f.example.clip, { wait: 900 });
  assert.ok(t.done && t.ok, JSON.stringify(t));
  assert.ok(t.placed >= 0.8 * t.frames, `placed ${t.placed} of ${t.frames}`);
  assert.ok(t.pieces[0].miss_px < 1);

  const again = await f.track(f.example.clip, { wait: 5 });                         // the kept result, not a second job
  assert.ok(again.reused && again.done && again.placed === t.placed, JSON.stringify(again).slice(0, 300));

  const r = await f.fit(f.example.clip, { marks: f.example.marks });
  const checks = r.readings.filter((x) => x.verdict === "CHECK");
  assert.equal(checks.length, 1, JSON.stringify(r.readings.map((x) => [x.name, x.verdict, x.off])));
  assert.equal(checks[0].name, "bedroom window, right head");
  assert.ok(Math.abs(checks[0].x + 0.12) < 0.03, `off along x by ${checks[0].x}`); // misread by 120 mm along x
  assert.ok(r.agree >= 8, `${r.agree} agree`);                                      // the rest ok or weak: how many a track sees from enough angles varies

  const ph = await f.photo(f.example.photo, { marks: f.example.photoMarks });
  assert.ok(ph.placed);
  assert.equal(ph.frames["1"].marks[0].name, "bedroom window, right head");        // the misread mark misses most
  assert.ok(Math.abs(ph.frames["1"].camera[2] - 1.55) < 0.1, `camera at ${ph.frames["1"].camera}`);

  const o = await f.overlay(f.example.clip, { model: f.example.model, at: [3, 15] });
  assert.deepEqual(o.sheets.map((s) => s.clock), ["0:03.0", "0:15.0"]);
  for (const s of o.sheets) assert.ok(fs.statSync(s.path).size > 10_000);

  // A printed part kept only as 3MF: the cottage's outline as one box in millimetres, drawn on the metre solution.
  const box = path.join(work, "box.3mf");
  const py = `import zipfile\nv=[(x,y,z) for x in (0,10800) for y in (0,7200) for z in (0,2750)]\nt=[(0,1,3),(0,3,2),(4,6,7),(4,7,5),(0,4,5),(0,5,1),(2,3,7),(2,7,6),(0,2,6),(0,6,4),(1,5,7),(1,7,3)]\nm='<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model" name="Box"><mesh><vertices>'+''.join('<vertex x="%d" y="%d" z="%d"/>'%p for p in v)+'</vertices><triangles>'+''.join('<triangle v1="%d" v2="%d" v3="%d"/>'%q for q in t)+'</triangles></mesh></object></resources><build><item objectid="1"/></build></model>'\nz=zipfile.ZipFile(${JSON.stringify(box)},'w'); z.writestr('3D/3dmodel.model', m); z.close()`;
  const { execFileSync } = await import("node:child_process");
  execFileSync(path.join(kitDir, ".venv", "bin", "python"), ["-c", py]);
  const o3 = await f.overlay(f.example.clip, { model: box, at: [3] });
  assert.match(o3.notes.join(" "), /1 objects drawn from box\.3mf/);
  assert.equal(o3.sheets.length, 1);
  console.log("example run passes:", t.placed, "of", t.frames, "placed;", checks[0].name, "off by", checks[0].off.toFixed(3));
}
fs.rmSync(work, { recursive: true, force: true });
