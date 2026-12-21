// footage: phone video and photos checked against a 3D model or a drawing's readings. Paths may start with ~ or be
// relative to the caller's folder. Everything made from a clip goes into its own work folder on this machine
// (frames, track.json, marks.json, fit.json, solution.json, overlay/, watch/); nothing is uploaded.
// Times in the clip are given as seconds (t) and as m:ss.s (clock).

interface Probe {
  path: string; bytes: number; megabytes: number; seconds: number; length: string; fps: number;
  width: number; height: number;          // as the frames come out, upright
  stored: string; rotation: number; codec: string; bitrate_mbps: number | null;
  hdr: boolean; color_transfer: string | null; device: string | null; created: string | null; encoder: string | null;
  frames: number; audio: boolean;
  problems: string[];                     // reasons not to use it as it is (shrunk, too compressed, too short, HDR)
  notes: string[];                        // facts worth knowing (no camera metadata, rotation, frame rate)
  fit: boolean;                           // no problems
}

interface TrackStatus {
  work: string; done: boolean; running?: boolean; ok?: boolean; error?: string; next?: string; step?: string; seconds?: number;
  source?: string; frames?: number; fps?: number; part?: string; placed?: number;
  pieces?: { file: string; placed: number; first: number; last: number; from: string; to: string; miss_px: number; points: number; focal_px: number; size: string }[];
  lost?: { frames: string; times: string[] } | null;  // frames no piece placed, with their times
  hdr?: boolean; notes?: string[]; good?: string; reused?: boolean; started?: boolean;
}

interface Marks {                         // marks.json; skills.read("marks") has the whole format
  units?: "m" | "mm";
  points: Record<string, { xyz?: [number, number, number]; from?: string; obs?: Record<string, [number, number]> }>;
  distances?: { points: [string, string]; value: number; from?: string; known?: boolean }[];
}

interface Fit {
  work: string; marks: string; placed: boolean; agree?: number; of?: number; tol?: number; units: string;
  landed?: { median_px: number; p90_px: number; points: number };   // how far the drawing's points land from their marks
  readings: { name: string; verdict: "ok" | "CHECK" | "weak"; off: number; x: number; y: number; z: number; seen_over_deg: number; from: string | null; frames: string[]; seen: string }[];
  distances: { points: string[]; drawing: number; footage: number; pct: number; from: string | null; sets_size: boolean }[];
  measured: { name: string; xyz: number[]; miss_px: number; seen_over_deg: number }[];   // points with no xyz
  camera_z?: { median: number; min: number; max: number };          // the phone's height, when z is up
  notes: string[]; meaning: string; said: string; solution: string;
  followed?: { said: string; picture: string | null };              // follow.jpg: one row per point, a cross on the spot
}

declare const footage: {
  /** The kit's own example: Weatherwax Cottage, a made-up cottage filmed by a made-up phone (18 s), its marks with one
   *  reading misread on purpose, the cottage model, its reading, and one frame as a lone photo with its marks. */
  example: { clip: string; marks: string; model: string; reading: string; photo: string; photoMarks: string; about: string };
  workRoot: string;                       // where work folders go
  clipsDir: string;                       // where pull() puts clips by default

  /** ffprobe facts of a clip, and whether it is fit to use. */
  probe(clip: string): Promise<Probe>;

  /** The newest videos and photos on the Android phone over adb, or how to connect one. */
  phone(o?: { dir?: string; n?: number; serial?: string }): Promise<{ connected: boolean; serial?: string; model?: string; dir?: string; newest?: { name: string; megabytes: number; date: string; kind: "video" | "photo" }[]; total?: number; problem?: string; how?: string }>;
  /** Copy a file straight off the phone (adb pull) onto this machine, then probe it. Needs act. Never overwrites. */
  pull(name: string, o?: { to?: string; dir?: string; serial?: string }): Promise<{ path: string; copied: boolean; megabytes?: number; seconds?: number; whole?: boolean | null; probe: Probe | null; note?: string }>;
  /** A 720p copy to look at on a phone, in the work folder unless `to` names a new file. */
  small(clip: string, o?: { to?: string; height?: number }): Promise<{ path: string; megabytes: number; note: string | null }>;

  /** Frames to watch: every `every` s (default 2) or at times `at`, within from..to, and contact sheets of 24 with times. A folder of photos gives sheets with names. */
  watch(source: string, o?: { every?: number; at?: number[]; from?: number; to?: number; long?: number; work?: string }): Promise<{ work: string; length?: number; frames: { t?: number; clock?: string; name?: string; path: string }[]; sheets: { path: string; from: string; to: string; pictures: number }[] }>;
  /** A spot of a frame enlarged with a cross and pixel ticks, to set or check a mark. Returns the picture's path. */
  loupe(frame: string, x: number, y: number, o?: { r?: number; zoom?: number; out?: string }): Promise<string>;

  /** Start (or reuse) tracking a clip or photo folder in the background and wait up to `wait` s (default 50). Same settings reuse the kept result. */
  track(source: string, o?: { fps?: number; from?: number; to?: number; pairs?: "auto" | "all" | "near"; again?: boolean; wait?: number; work?: string }): Promise<TrackStatus>;
  /** Wait up to `seconds` (default 50) for a tracking job; a clip path or its work folder. */
  wait(source: string, o?: { seconds?: number; work?: string }): Promise<TrackStatus>;
  /** Frame number -> time in the clip, and whether each frame was placed. */
  times(source: string, o?: { work?: string }): { work: string; frames: Record<string, { t: number; clock: string; placed: boolean }> };

  /** Check the readings: marks (path or object) copied into the work folder, optionally followed into nearby frames, then fitted. */
  fit(source: string, o?: { marks?: string | Marks; follow?: boolean; tol?: number; piece?: number; work?: string }): Promise<Fit>;
  /** Place one photo (or one frame) from 5+ marks with xyz, key "1"; `lens` borrows the focal length from a tracked clip off the same phone. */
  photo(picture: string, o?: { marks?: string | Marks; lens?: string; work?: string }): Promise<{ work: string; placed: boolean; frames: Record<string, { camera: number[]; focal_px: number; median_miss_px: number; marks: { name: string; miss_px: number }[] }>; notes: string[]; said: string; next: string }>;
  /** The model's edges over the frames (Blender, no window). Frames by number or by time `at`; default four spread over the clip. */
  overlay(source: string, o: { model: string; frames?: number[]; at?: number[]; only?: string[] | string; hide?: string[] | string; real?: number; width?: number; work?: string }): Promise<{ work: string; sheets: { path: string; frame: number; t: number | null; clock: string | null }[]; notes: string[]; reading: string }>;

  /** What a work folder holds now. */
  status(source: string, o?: { work?: string }): { work: string; exists: boolean; source?: string; track?: TrackStatus | null; tracking?: boolean; marks?: string | null; fit?: object | null; overlays?: string[] };
  /** Every work folder on this machine, newest first. */
  works(): { work: string; source: string | null; changed: string }[];
  /** The work folder a source uses. */
  work(source: string): string;
  /** Run one of the kit's Python tools (track, follow, fit, one_frame, overlay, watch, loupe) with its own arguments; each has --help. */
  py(tool: string, ...args: (string | number)[]): Promise<{ code: number; out: string; err: string }>;
};
