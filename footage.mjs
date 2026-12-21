// The footage kit's module: phone video and photos checked against a 3D model or a drawing's readings.
// It runs the kit's Python tools (tools/*.py) in the kit's own environment (.venv, made by build.sh),
// ffprobe and ffmpeg, Blender for overlays, and adb for copying clips off an Android phone.
//
// Everything made from footage goes into one work folder per clip, on this machine. Nothing is uploaded.
// Copying off the phone (`pull`) needs the ask to act; everything else writes only into work folders,
// or to a new file a call names.

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const VIDEO = /\.(mp4|mov|m4v|mkv|webm|3gp|avi)$/i;
const PHOTO = /\.(jpe?g|png|webp|heic|heif|dng)$/i;

function notInThisAsk(what) {
  throw new Error(`not in this ask: ${what} writes a file on this machine, and the caller did not ask for a change (act: true), so nothing was done. Answer what you can, and say that this needs \`ask\` with act: true.`);
}

function run(bin, args, { cwd, timeoutMs = 120_000, env } = {}) {
  return new Promise((resolve) => {
    let out = "", err = "";
    let p;
    try {
      p = spawn(bin, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      return resolve({ code: 127, out: "", err: String(e.message) });
    }
    const t = setTimeout(() => p.kill("SIGTERM"), timeoutMs);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => (err += e.message));
    p.on("close", (code) => {
      clearTimeout(t);
      resolve({ code: code ?? 1, out, err });
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clock = (t) => (typeof t === "number" ? `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}` : t ?? null);
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const tail = (s, n = 1500) => (s.length > n ? "…" + s.slice(-n) : s);

/** Consecutive numbers as ranges: [3,4,5,9] -> "3-5, 9". */
function ranges(nums) {
  const s = [...nums].map(Number).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(i === j ? `${s[i]}` : `${s[i]}-${s[j]}`);
    i = j;
  }
  return out.join(", ");
}

export function make({ settings = {}, kitDir, act = false } = {}) {
  const home = os.homedir();
  const expand = (p) => (p == null ? p : String(p).replace(/^~(?=$|\/)/, home));
  const callerDir = expand(settings.CALLER_DIR) || process.cwd();
  const abs = (p) => (p == null || p === "" ? null : path.resolve(callerDir, expand(p)));
  const stateRoot = process.env.ASK_KIT_STATE || path.join(home, ".local", "state", "ask-kit");
  const workRoot = abs(settings.FOOTAGE_WORK) || path.join(stateRoot, "footage-work");
  const clipsDir = abs(settings.FOOTAGE_DIR || "~/Videos/footage");
  const blender = settings.BLENDER || "blender";
  const python = path.join(kitDir, ".venv", "bin", "python");
  const tool = (name) => path.join(kitDir, "tools", name);
  const fixture = path.join(kitDir, "bench", "fixtures", "weatherwax-cottage");

  function needPython() {
    if (!fs.existsSync(python)) throw new Error(`the kit's Python environment is missing (${python}). Make it with: sh ${path.join(kitDir, "build.sh")} (ask-kit runs it at install; a linked kit needs it once).`);
  }

  async function py(name, args, opts = {}) {
    needPython();
    return run(python, [tool(name.endsWith(".py") ? name : `${name}.py`), ...args.map(String)], { timeoutMs: 600_000, env: { BLENDER: blender }, ...opts });
  }

  /** The work folder for a clip, a photo or a folder of photos: one per source, under FOOTAGE_WORK. */
  function workFor(source, work) {
    if (work) return abs(work);
    const p = abs(source);
    if (!p) throw new Error("name a clip, a photo, a folder of photos or a work folder");
    if (fs.existsSync(path.join(p, "track.json")) || fs.existsSync(path.join(p, "track.key.json")) || fs.existsSync(path.join(p, "solution.json"))) return p; // already a work folder
    const slug = path.basename(p).replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 40);
    const h = crypto.createHash("sha1").update(p).digest("hex").slice(0, 8);
    return path.join(workRoot, `${slug}-${h}`);
  }

  function sourceOf(work) {
    for (const f of ["track.key.json", "track.json", "solution.json"]) {
      try {
        const j = readJson(path.join(work, f));
        if (j.source) return j.source;
      } catch {}
    }
    return null;
  }

  // ---- the clip ----

  async function probe(clip) {
    const p = abs(clip);
    if (!fs.existsSync(p)) throw new Error(`no file at ${p}`);
    const r = await run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", p]);
    if (r.code) throw new Error(`ffprobe could not read ${p}: ${r.err.trim().slice(0, 300)}`);
    const j = JSON.parse(r.out);
    const v = (j.streams ?? []).find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
    const bytes = fs.statSync(p).size;
    if (!v) return { path: p, bytes, video: false, problems: ["no video in this file"], fit: false };
    const rate = (s) => {
      const [a, b] = String(s ?? "0/1").split("/").map(Number);
      return b ? a / b : 0;
    };
    const tags = { ...(j.format?.tags ?? {}), ...(v.tags ?? {}) };
    const rotation = Number(v.side_data_list?.find((d) => d.rotation != null)?.rotation ?? tags.rotate ?? 0);
    const turned = Math.abs(rotation) % 180 === 90;
    const seconds = Number(j.format?.duration ?? v.duration ?? 0);
    const fps = rate(v.avg_frame_rate) || rate(v.r_frame_rate);
    const w = turned ? v.height : v.width, h = turned ? v.width : v.height;
    const bitrate = Number(v.bit_rate ?? j.format?.bit_rate ?? 0);
    const bpp = bitrate && fps ? bitrate / (v.width * v.height * fps) : null;
    const hdr = ["smpte2084", "arib-std-b67"].includes(v.color_transfer);
    const device = tags["com.android.model"] || tags["com.apple.quicktime.model"] || null;
    const make_ = tags["com.android.manufacturer"] || tags["com.apple.quicktime.make"] || null;
    const created = tags.creation_time || tags["com.apple.quicktime.creationdate"] || null;
    const problems = [], notes = [];
    if (hdr) problems.push(`filmed in HDR (${v.color_transfer}): frames look washed out; cameras still track. Ask for HDR video off when colour matters.`);
    if (Math.max(w, h) < 1280) problems.push(`only ${w}x${h}: a chat app or a data-saving setting has shrunk it. Copy the clip straight off the phone (adb pull) instead.`);
    if (bpp != null && bpp < 0.04) problems.push(`heavily compressed (${(bitrate / 1e6).toFixed(1)} Mbit/s for ${v.width}x${v.height} at ${fps.toFixed(0)} fps): fine detail, which the tracker needs, is gone. Copy the original off the phone.`);
    if (seconds && seconds < 8) problems.push(`only ${seconds.toFixed(1)} s long: too few views for depth. A room wants 30 to 60 s of slow walking.`);
    if (!device && !created) notes.push("no camera metadata (no phone model, no recording time): it went through an app, an editor or a renderer, not straight off a phone.");
    else if (!device) notes.push("no phone model in the metadata: it may have gone through an app.");
    if (rotation) notes.push(`stored turned by ${rotation} degrees; ffmpeg turns the frames upright, so frames are ${w}x${h}.`);
    if (rate(v.r_frame_rate) && Math.abs(rate(v.r_frame_rate) - fps) > 1) notes.push("variable frame rate: times are still exact, frames are not evenly spaced.");
    if (fps && fps < 20) notes.push(`${fps.toFixed(0)} fps: enough, since tracking takes about 5 frames a second.`);
    return {
      path: p, bytes, megabytes: Math.round(bytes / 1e5) / 10, seconds: Math.round(seconds * 100) / 100, length: clock(seconds),
      fps: Math.round(fps * 100) / 100, width: w, height: h, stored: `${v.width}x${v.height}`, rotation,
      codec: v.codec_name, bitrate_mbps: bitrate ? Math.round(bitrate / 1e5) / 10 : null, hdr, color_transfer: v.color_transfer ?? null,
      device: [make_, device].filter(Boolean).join(" ") || null, created, encoder: tags.encoder ?? null,
      frames: Number(v.nb_frames) || Math.round(seconds * fps), audio: (j.streams ?? []).some((s) => s.codec_type === "audio"),
      problems, notes, fit: problems.length === 0,
    };
  }

  // ---- the phone (adb) ----

  async function devices() {
    const r = await run("adb", ["devices", "-l"], { timeoutMs: 20_000 });
    if (r.code === 127 || /ENOENT/.test(r.err)) return { adb: false, devices: [] };
    const list = r.out.split("\n").slice(1).map((l) => l.trim()).filter(Boolean).map((l) => {
      const [serial, state, ...rest] = l.split(/\s+/);
      return { serial, state, model: rest.find((x) => x.startsWith("model:"))?.slice(6) ?? null };
    });
    return { adb: true, devices: list };
  }

  const HOW_TO_CONNECT = "On the phone: Settings, Developer options, Wireless debugging on, then Pair device with pairing code. Here: `adb pair <ip:port> <code>`, then `adb connect <ip:port>` with the port Wireless debugging shows. With a cable: USB debugging on, and allow this computer on the phone.";

  async function phoneFiles({ dir = "/sdcard/DCIM/Camera", n = 15, serial } = {}) {
    const d = await devices();
    if (!d.adb) return { connected: false, problem: "adb is not installed", how: "Install Android platform-tools (adb)." };
    const ready = d.devices.filter((x) => x.state === "device");
    if (!ready.length) return { connected: false, devices: d.devices, problem: d.devices.length ? `the phone is ${d.devices.map((x) => x.state).join(", ")}` : "no phone connected", how: HOW_TO_CONNECT };
    const s = serial ?? (ready.length === 1 ? ready[0].serial : null);
    if (!s) return { connected: true, devices: ready, problem: "more than one phone: name one with serial" };
    const r = await run("adb", ["-s", s, "shell", "ls", "-lt", dir], { timeoutMs: 30_000 });
    if (r.code) return { connected: true, serial: s, problem: `could not list ${dir}: ${(r.err || r.out).trim().slice(0, 200)}` };
    const files = [];
    for (const l of r.out.split("\n")) {
      const m = /^[-l][rwx-]{9}\S*\s+\d+\s+\S+\s+\S+\s+(\d+)\s+(\d{4}-\d\d-\d\d)\s+(\d\d:\d\d)\s+(.+)$/.exec(l.trim());
      if (m && (VIDEO.test(m[4]) || PHOTO.test(m[4]))) files.push({ name: m[4], megabytes: Math.round(Number(m[1]) / 1e5) / 10, date: `${m[2]} ${m[3]}`, kind: VIDEO.test(m[4]) ? "video" : "photo" });
    }
    return { connected: true, serial: s, model: ready.find((x) => x.serial === s)?.model ?? null, dir, newest: files.slice(0, n), total: files.length };
  }

  async function pull(name, { to, dir = "/sdcard/DCIM/Camera", serial } = {}) {
    if (!act) notInThisAsk("footage.pull (copying a clip off the phone)");
    const listed = await phoneFiles({ dir, n: 100000, serial });
    if (!listed.connected || listed.problem) return listed;
    const remote = String(name).startsWith("/") ? String(name) : `${dir.replace(/\/$/, "")}/${name}`;
    const dest = abs(to) ?? path.join(clipsDir, path.basename(remote));
    const target = fs.existsSync(dest) && fs.statSync(dest).isDirectory() ? path.join(dest, path.basename(remote)) : dest;
    const size = Number((await run("adb", ["-s", listed.serial, "shell", "stat", "-c", "%s", remote], { timeoutMs: 20_000 })).out.trim()) || null;
    if (fs.existsSync(target)) {
      if (size && fs.statSync(target).size === size) return { path: target, copied: false, note: "already copied: same size", probe: VIDEO.test(target) ? await probe(target) : null };
      throw new Error(`${target} exists and is not the same file; name another \`to\``);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const started = Date.now();
    const r = await run("adb", ["-s", listed.serial, "pull", "-a", remote, target], { timeoutMs: 900_000 });
    if (r.code) throw new Error(`adb pull failed: ${(r.err || r.out).trim().slice(0, 300)}`);
    const bytes = fs.statSync(target).size;
    return { path: target, copied: true, bytes, megabytes: Math.round(bytes / 1e5) / 10, seconds: Math.round((Date.now() - started) / 1000), whole: size ? bytes === size : null, probe: VIDEO.test(target) ? await probe(target) : null };
  }

  /** A small copy to look at on a phone or send to the owner (720p): it stays on this machine until someone sends it. */
  async function small(clip, { to, height = 720 } = {}) {
    const p = abs(clip);
    const dest = abs(to) ?? path.join(workFor(p), `small-${height}p.mp4`);
    if (to && fs.existsSync(dest)) throw new Error(`${dest} exists; name another \`to\``);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const r = await run("ffmpeg", ["-y", "-v", "error", "-i", p, "-vf", `scale=-2:${height}`, "-c:v", "libx264", "-crf", "28", "-preset", "veryfast", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", dest], { timeoutMs: 900_000 });
    if (r.code) throw new Error(`ffmpeg: ${r.err.trim().slice(0, 300)}`);
    const bytes = fs.statSync(dest).size;
    return { path: dest, megabytes: Math.round(bytes / 1e5) / 10, note: bytes > 25e6 ? "over 25 MB: chat apps may refuse it; cut it shorter" : null };
  }

  // ---- watching ----

  async function watch(source, { every = 2, at, from, to, long = 1280, work } = {}) {
    const p = abs(source);
    const w = workFor(p, work);
    const key = at ? `at-${[].concat(at).join("_")}` : `every-${every}-${from ?? 0}-${to ?? "end"}`;
    const out = path.join(w, "watch", key.replace(/[^\w.-]+/g, "_").slice(0, 80));
    const args = [p, out, "--long", long];
    if (at) args.push("--at", [].concat(at).join(","));
    else args.push("--every", every);
    if (from) args.push("--from", from);
    if (to) args.push("--to", to);
    const r = await py("watch", args);
    if (r.code) throw new Error(tail(r.err || r.out, 600));
    const j = JSON.parse(r.out.trim().split("\n").pop());
    return { work: w, ...j, note: "look at the sheets with view(path); each picture is labelled with its time in the clip (m:ss.s)" };
  }

  async function loupe(frame, x, y, { r = 40, zoom = 6, out } = {}) {
    const f = abs(frame);
    const dest = abs(out) ?? path.join(path.dirname(f), "..", "loupe", `${path.basename(f, path.extname(f))}-${Math.round(x)}-${Math.round(y)}.jpg`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const res = await py("loupe", [f, x, y, dest, "--r", r, "--zoom", zoom]);
    if (res.code) throw new Error(tail(res.err || res.out, 400));
    return path.resolve(dest);
  }

  // ---- placing the camera (a background job: tracking takes minutes) ----

  function trackSummary(w) {
    const files = fs.existsSync(w) ? fs.readdirSync(w).filter((f) => /^track(_\d+)?\.json$/.test(f)).sort() : [];
    if (!files.length) return null;
    const pieces = files.map((f) => {
      const t = readJson(path.join(w, f));
      const frames = Object.keys(t.cameras).map(Number).sort((a, b) => a - b);
      const at = (n) => clock(t.frame_is?.[n]);
      return { file: path.join(w, f), placed: frames.length, first: frames[0], last: frames.at(-1), from: at(frames[0]), to: at(frames.at(-1)), miss_px: t.miss_px != null ? Math.round(t.miss_px * 100) / 100 : null, points: t.points ?? null, focal_px: Math.round(t.f), size: t.image_size.join("x") };
    });
    const t = readJson(path.join(w, files[0]));
    const all = Object.keys(t.frame_is ?? {});
    const done = new Set(pieces.flatMap((p) => Object.keys(readJson(p.file).cameras)));
    const lost = all.filter((k) => !done.has(k));
    const log = fs.existsSync(path.join(w, "track.log")) ? fs.readFileSync(path.join(w, "track.log"), "utf8") : "";
    return {
      work: w, source: t.source, frames: all.length, fps: t.extract_fps, part: t.from || t.to ? `${clock(t.from || 0)} to ${t.to ? clock(t.to) : "the end"}` : "the whole clip",
      placed: done.size, pieces, lost: lost.length ? { frames: ranges(lost), times: lost.slice(0, 40).map((k) => clock(t.frame_is[k])) } : null,
      hdr: !!t.hdr, notes: log.split("\n").filter((l) => /broke into|HDR clip|not placed anywhere/.test(l)),
      good: pieces[0].placed >= 0.8 * all.length && (pieces[0].miss_px ?? 9) < 1 ? "most frames placed with a miss under a pixel: good" : "check: fewer than 80% placed in one piece, or a miss over a pixel",
    };
  }

  const alive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  async function wait(source, { seconds = 50, work } = {}) {
    const w = workFor(source, work);
    const pidFile = path.join(w, "track.pid"), exitFile = path.join(w, "track.exit");
    const deadline = Date.now() + Math.max(0, seconds) * 1000;
    for (;;) {
      if (fs.existsSync(exitFile)) {
        const code = Number(fs.readFileSync(exitFile, "utf8").trim());
        const log = fs.existsSync(path.join(w, "track.log")) ? fs.readFileSync(path.join(w, "track.log"), "utf8") : "";
        if (code !== 0) return { work: w, done: true, ok: false, error: tail(log.trim(), 1200), next: "read the error; a clip that will not track can still be checked frame by frame with photo()" };
        return { done: true, ok: true, ...trackSummary(w) };
      }
      const pid = fs.existsSync(pidFile) ? Number(fs.readFileSync(pidFile, "utf8")) : null;
      if (!pid) return { work: w, done: false, running: false, next: "no tracking started here: call track(source)" };
      if (!alive(pid)) return { work: w, done: true, ok: false, error: "the tracking process ended without a result (killed?); start it again with track(source, { again: true })" };
      if (Date.now() >= deadline) {
        const log = fs.existsSync(path.join(w, "track.log")) ? fs.readFileSync(path.join(w, "track.log"), "utf8").trim().split("\n").filter(Boolean) : [];
        const since = Math.round((Date.now() - fs.statSync(pidFile).mtimeMs) / 1000);
        return { work: w, done: false, running: true, seconds: since, step: log.at(-1) ?? "starting", next: `still tracking: call footage.wait(${JSON.stringify(w)}) again. A 20 s clip takes about 2 to 4 minutes, a long walk-round much longer.` };
      }
      await sleep(1000);
    }
  }

  async function track(source, { fps = 5, from, to, pairs = "auto", again = false, wait: waitS = 50, work } = {}) {
    const p = abs(source);
    if (!fs.existsSync(p)) throw new Error(`no clip or photo folder at ${p}`);
    needPython();
    const w = workFor(p, work);
    fs.mkdirSync(w, { recursive: true });
    const st = fs.statSync(p);
    const key = { source: p, bytes: st.isFile() ? st.size : null, mtime: Math.round(st.mtimeMs), fps, from: from ?? 0, to: to ?? 0, pairs };
    const keyFile = path.join(w, "track.key.json");
    const same = fs.existsSync(keyFile) && JSON.stringify(readJson(keyFile)) === JSON.stringify(key);
    const pidFile = path.join(w, "track.pid"), exitFile = path.join(w, "track.exit");
    const running = fs.existsSync(pidFile) && !fs.existsSync(exitFile) && alive(Number(fs.readFileSync(pidFile, "utf8")));
    if (same && !again && (running || fs.existsSync(exitFile))) {
      const r = await wait(p, { seconds: waitS, work: w });
      return { ...r, reused: true };
    }
    if (running) throw new Error(`another tracking job is running in ${w} with other settings; wait for it (footage.wait) or name another work folder`);
    for (const f of [exitFile, pidFile]) fs.rmSync(f, { force: true });
    fs.writeFileSync(keyFile, JSON.stringify(key));
    const args = [tool("track.py"), p, w, "--fps", fps, "--pairs", pairs, ...(from ? ["--from", from] : []), ...(to ? ["--to", to] : [])].map(String);
    const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
    const cmd = `${q(python)} ${args.map(q).join(" ")} > ${q(path.join(w, "track.log"))} 2>&1; echo $? > ${q(exitFile)}`;
    const child = spawn("sh", ["-c", cmd], { detached: true, stdio: "ignore", env: { ...process.env, PYTHONUNBUFFERED: "1" } });
    fs.writeFileSync(pidFile, String(child.pid));
    child.unref();
    const r = await wait(p, { seconds: waitS, work: w });
    return { ...r, started: true };
  }

  /** Frame number to time in the clip, and the placed frame nearest a time. */
  function times(source, { work } = {}) {
    const w = workFor(source, work);
    const f = ["solution.json", "track.json"].map((x) => path.join(w, x)).find((x) => fs.existsSync(x));
    if (!f) throw new Error(`nothing placed in ${w} yet`);
    const t = readJson(f);
    return { work: w, frames: Object.fromEntries(Object.entries(t.frame_is ?? {}).map(([k, v]) => [k, { t: v, clock: clock(v), placed: k in t.cameras }])) };
  }

  function nearestFrame(w, seconds) {
    const t = readJson(path.join(w, fs.existsSync(path.join(w, "solution.json")) ? "solution.json" : "track.json"));
    let best = null;
    for (const [k, v] of Object.entries(t.frame_is ?? {})) if (k in t.cameras && typeof v === "number" && (best == null || Math.abs(v - seconds) < Math.abs(t.frame_is[best] - seconds))) best = k;
    return best == null ? null : Number(best);
  }

  // ---- checking the readings ----

  function putMarks(w, marks) {
    const dest = path.join(w, "marks.json");
    if (marks == null) {
      if (!fs.existsSync(dest)) throw new Error(`no marks: pass marks (a marks.json path or the object), or write ${dest}`);
      return dest;
    }
    const m = typeof marks === "string" ? readJson(abs(marks)) : marks;
    if (!m.points || typeof m.points !== "object") throw new Error('marks need a "points" object: {"units": "m", "points": {"name": {"xyz": [x, y, z], "from": "sheet", "obs": {"12": [px, py]}}}}');
    fs.mkdirSync(w, { recursive: true });
    fs.writeFileSync(dest, JSON.stringify(m, null, 1));
    return dest;
  }

  async function fit(source, { marks, follow = false, tol, piece = 1, work } = {}) {
    const w = workFor(source, work);
    const trackFile = path.join(w, piece > 1 ? `track_${piece}.json` : "track.json");
    if (!fs.existsSync(trackFile)) throw new Error(`no track in ${w}: place the camera first with footage.track(source)`);
    const m = putMarks(w, marks);
    let followed = null;
    if (follow) {
      const r = await py("follow", [m, path.join(w, "frames"), trackFile]);
      if (r.code) throw new Error(tail(r.err || r.out, 800));
      followed = { said: r.out.trim(), picture: fs.existsSync(path.join(w, "follow.jpg")) ? path.join(w, "follow.jpg") : null };
    }
    const report = path.join(w, "fit.json");
    fs.rmSync(report, { force: true });
    const r = await py("fit", [trackFile, m, path.join(w, "solution.json"), "--report", report, ...(tol ? ["--tol", tol] : [])]);
    if (r.code) throw new Error(tail(r.err || r.out, 800));
    const rep = readJson(report);
    const t = readJson(trackFile);
    for (const x of rep.readings) x.seen = x.frames.map((f) => `${f} (${clock(t.frame_is?.[f])})`).join(", ");
    return {
      work: w, marks: m, ...(followed ? { followed } : {}), ...rep,
      meaning: "ok: the reading and the footage agree. CHECK: the mark names another spot, or the drawing was misread; look at the mark at full size (loupe), then read the drawing again. weak: seen from too few angles to tell. One misread number shows as one point off by about that amount along one axis; every point off by a similar share is a wrong scale.",
      said: tail(r.out.trim(), 3000),
    };
  }

  async function photo(picture, { marks, lens, work } = {}) {
    const p = abs(picture);
    if (!fs.existsSync(p)) throw new Error(`no photo at ${p}`);
    if (/\.(heic|heif|dng)$/i.test(p)) throw new Error("convert the photo to JPEG first (OpenCV cannot read HEIC or DNG)");
    const w = workFor(p, work);
    const m = putMarks(w, marks);
    const frames = path.join(w, "frames");
    fs.mkdirSync(frames, { recursive: true });
    fs.copyFileSync(p, path.join(frames, "f_001.jpg"));
    let lensFile = null;
    if (lens) {
      const l = abs(lens);
      lensFile = fs.existsSync(l) && fs.statSync(l).isFile() && l.endsWith(".json") ? l : path.join(workFor(l), "track.json");
      if (!fs.existsSync(lensFile)) throw new Error(`no track to borrow the lens from at ${lensFile}`);
    }
    const report = path.join(w, "photo.json");
    fs.rmSync(report, { force: true });
    const r = await py("one_frame", [p, m, path.join(w, "solution.json"), "--report", report, ...(lensFile ? ["--lens", lensFile] : [])]);
    const rep = fs.existsSync(report) ? readJson(report) : null;
    if (!rep) throw new Error(tail(r.err || r.out, 800));
    return { work: w, placed: !!rep.solution, ...rep, said: tail(r.out.trim(), 2000), next: rep.solution ? "check the camera's height (about 1.6 m for a phone at eye height), then overlay(...) to draw the model over it" : "add marks: 6 or more with xyz, at different heights and not on one line or one wall" };
  }

  // ---- the model over the frames ----

  async function overlay(source, { model, frames, at, only, hide, real, width = 700, work } = {}) {
    const w = workFor(source, work);
    const sol = path.join(w, "solution.json");
    if (!fs.existsSync(sol)) throw new Error(`no solution in ${w}: run fit (a clip) or photo (one picture) first`);
    if (!model) throw new Error("name the model: a .blend, .glb, .gltf, .obj, .ply, .stl or .3mf in the same coordinates as the marks");
    const s = readJson(sol);
    let ids = [].concat(frames ?? []).map(Number).filter(Boolean);
    if (at != null) ids.push(...[].concat(at).map((x) => nearestFrame(w, Number(x))).filter((x) => x != null));
    if (!ids.length) {
      const placed = Object.keys(s.cameras).map(Number).sort((a, b) => a - b);
      ids = [...new Set([0, 1, 2, 3].map((i) => placed[Math.round((i * (placed.length - 1)) / 3)]))];
    }
    ids = [...new Set(ids)].slice(0, 12);
    const out = path.join(w, "overlay");
    const r = await py("overlay", [sol, path.join(w, "frames"), out, ...ids, "--model", abs(model), "--width", width, ...(only ? ["--only", [].concat(only).join(",")] : []), ...(hide ? ["--hide", [].concat(hide).join(",")] : []), ...(real ? ["--real", real] : [])]);
    if (r.code) throw new Error(tail(r.err || r.out, 1200));
    const sheets = r.out.split("\n").filter((l) => l.endsWith(".jpg")).map((p) => {
      const f = Number(/check_(\d+)\.jpg$/.exec(p)[1]);
      const t = s.frame_is?.[f];
      return { path: p, frame: f, t: typeof t === "number" ? t : null, clock: typeof t === "number" ? clock(t) : t ?? null };
    });
    return { work: w, sheets, notes: r.out.split("\n").filter((l) => l && !l.endsWith(".jpg")), reading: "each sheet: the frame, the frame with the model's edges in red, the model alone. Look with view(path). List what is in the frame and not the model, in the model and not the frame, and edges beside the real ones. Red hatching: two surfaces in one place." };
  }

  /** What a work folder holds: the source, the track, marks, verdicts, overlays. */
  function status(source, { work } = {}) {
    const w = workFor(source, work);
    if (!fs.existsSync(w)) return { work: w, exists: false };
    const has = (f) => fs.existsSync(path.join(w, f));
    return {
      work: w, source: sourceOf(w), track: trackSummary(w), tracking: has("track.pid") && !has("track.exit"),
      marks: has("marks.json") ? path.join(w, "marks.json") : null, fit: has("fit.json") ? readJson(path.join(w, "fit.json")) : null,
      overlays: has("overlay") ? fs.readdirSync(path.join(w, "overlay")).map((f) => path.join(w, "overlay", f)) : [],
    };
  }

  /** Every work folder on this machine, newest first. */
  function works() {
    if (!fs.existsSync(workRoot)) return [];
    return fs.readdirSync(workRoot).map((d) => path.join(workRoot, d)).filter((d) => fs.statSync(d).isDirectory())
      .map((d) => ({ work: d, source: sourceOf(d), changed: fs.statSync(d).mtime.toISOString().slice(0, 16) }))
      .sort((a, b) => (a.changed < b.changed ? 1 : -1));
  }

  return {
    example: {
      clip: path.join(fixture, "clip.mp4"), marks: path.join(fixture, "marks.json"), model: path.join(fixture, "cottage.glb"),
      reading: path.join(fixture, "reading.md"), photo: path.join(fixture, "photo.jpg"), photoMarks: path.join(fixture, "photo-marks.json"),
      about: "Weatherwax Cottage, a made-up cottage filmed by a made-up phone: an 18 s walk along the street side and round the corner. One reading in marks.json (the bedroom window's right side) is misread on purpose, by 120 mm along x.",
    },
    workRoot, clipsDir,
    probe, phone: phoneFiles, pull, small, watch, loupe, track, wait, times, fit, photo, overlay, status, works,
    work: (source) => workFor(source),
    py: (name, ...args) => py(name, args.flat()),
  };
}
