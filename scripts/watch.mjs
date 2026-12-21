export const meta = {
  purpose:
    "Frames to watch and count before anything is measured: one every few seconds (or at given times, or over one part of the clip), saved as JPEGs, and contact sheets of 24 with each frame's time in the clip written on it. A folder of photos gives sheets with each photo's name. Look at the sheets with view(path).",
  params: {
    clip: 'a video file or a folder of photos; "example" for the kit\'s example clip',
    every: "seconds between frames, default 2",
    at: "a list of times in seconds instead, e.g. [12.5, 68]",
    from: "start of the part to watch, seconds",
    to: "end of the part to watch, seconds",
  },
  returns: "{work, length, frames: [{t, clock, path}], sheets: [{path, from, to, pictures}]}",
  example: 'await scripts.run("watch", { clip: "example", every: 3 })',
};

export default async function ({ footage }, { clip, every, at, from, to } = {}) {
  const p = clip === "example" || !clip ? footage.example.clip : clip;
  const atList = at == null ? undefined : Array.isArray(at) ? at : String(at).split(/[,\s]+/).filter(Boolean).map(Number);
  const r = await footage.watch(p, { ...(every ? { every: Number(every) } : {}), ...(atList ? { at: atList } : {}), ...(from ? { from: Number(from) } : {}), ...(to ? { to: Number(to) } : {}) });
  return { ...r, frames: r.frames.length > 30 ? [...r.frames.slice(0, 30), `… ${r.frames.length - 30} more in ${r.work}/watch`] : r.frames };
}
