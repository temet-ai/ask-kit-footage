export const meta = {
  purpose:
    "The facts of a clip before it is used: length, frame rate, size, rotation, HDR, bitrate, the phone it came from, and problems in plain words (shrunk by a chat app, too compressed, too short, filmed in HDR). With a folder, every clip in it.",
  params: { clip: 'a video file or a folder of them; "example" for the kit\'s own example clip' },
  returns: "{path, seconds, length (m:ss.s), fps, width, height, rotation, hdr, bitrate_mbps, device, created, problems[], notes[], fit} or {clips: [...]}",
  example: 'await scripts.run("clip", { clip: "~/Videos/footage/PXL_20261220_140233.mp4" })',
};
import fs from "node:fs";
import path from "node:path";

export default async function ({ footage }, { clip } = {}) {
  const p = clip === "example" || !clip ? footage.example.clip : clip.replace(/^~(?=\/)/, process.env.HOME);
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
    const files = fs.readdirSync(p).filter((f) => /\.(mp4|mov|m4v|mkv|webm|3gp)$/i.test(f)).sort();
    return { folder: p, clips: await Promise.all(files.map((f) => footage.probe(path.join(p, f)))) };
  }
  return footage.probe(p);
}
