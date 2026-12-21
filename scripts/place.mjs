export const meta = {
  purpose:
    "Work out where the phone was in each frame of a clip (or a folder of 30 to 60 overlapping photos), with pycolmap. It runs as a background job and keeps its result: the first call starts it and waits up to `wait` seconds; call again (or footage.wait) until done. A clip tracked before with the same settings comes back at once.",
  params: {
    clip: 'a video file or a folder of photos; "example" for the kit\'s example clip',
    fps: "frames a second to use, default 5 (8 when too few were placed)",
    from: "start of the part of the clip to use, seconds",
    to: "end of that part, seconds",
    wait: "seconds to wait for the job in this call, default 50",
    again: "true to track again even if a result is kept",
  },
  returns: "{done, running, work, frames, placed, pieces: [{placed, first, last, from, to, miss_px, focal_px}], lost: {frames, times}, good, notes}",
  example: 'await scripts.run("place", { clip: "example" })',
};

export default async function ({ footage }, { clip, fps, from, to, wait, again } = {}) {
  const p = clip === "example" || !clip ? footage.example.clip : clip;
  return footage.track(p, { ...(fps ? { fps: Number(fps) } : {}), ...(from ? { from: Number(from) } : {}), ...(to ? { to: Number(to) } : {}), wait: wait != null ? Number(wait) : 50, again: again === true || again === "true" });
}
