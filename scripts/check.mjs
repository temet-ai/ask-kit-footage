export const meta = {
  purpose:
    "Check the drawing's readings against the footage: lay the tracked cameras on the drawing's coordinates from marked points, and say for each reading ok, CHECK or weak, how far off and along which axis, and in which frames (with times) it was marked. Tracks the clip first when it has not been (that can take minutes: call again while it runs). With follow, each point marked once is first found in the frames round it.",
  params: {
    clip: 'the clip; "example" for the kit\'s example (its marks are used when none are given)',
    marks: "a marks.json path or the object (format: skills.read(\"marks\")); default the work folder's marks.json",
    follow: "true to follow single marks into nearby frames first (check follow.jpg)",
    tol: "gap that counts as a disagreement, in the marks' units (default 1% of the spread of the points)",
    wait: "seconds to wait for tracking in this call, default 50",
  },
  returns: "{placed, agree, of, tol, landed: {median_px, p90_px}, readings: [{name, verdict, off, x, y, z, seen_over_deg, from, seen}], distances, measured, camera_z, notes, meaning} or the tracking status while it runs",
  example: 'await scripts.run("check", { clip: "example" })',
};

export default async function ({ footage }, { clip, marks, follow, tol, wait } = {}) {
  const ex = clip === "example" || !clip;
  const p = ex ? footage.example.clip : clip;
  const t = await footage.track(p, { wait: wait != null ? Number(wait) : 50 });
  if (!t.done) return { ...t, next: "tracking is still running; run this script again to check the readings once it is done" };
  if (!t.ok) return t;
  const r = await footage.fit(p, { marks: marks ?? (ex ? footage.example.marks : undefined), follow: follow === true || follow === "true", ...(tol ? { tol: Number(tol) } : {}) });
  const { said, ...rest } = r;
  return { track: { placed: t.placed, frames: t.frames, miss_px: t.pieces?.[0]?.miss_px }, ...rest };
}
