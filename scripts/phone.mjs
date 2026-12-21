export const meta = {
  purpose:
    "The newest videos and photos on an Android phone over adb (wireless debugging or a cable), or, with pull, copy one straight off the phone at full quality onto this machine and check it with ffprobe. Copying needs the ask to act. If no phone is connected it says how to connect one.",
  params: {
    pull: "the file name on the phone to copy (from the list), optional",
    to: "where to put it on this machine, default FOOTAGE_DIR (~/Videos/footage)",
    dir: "the folder on the phone, default /sdcard/DCIM/Camera",
    n: "how many of the newest to list, default 15",
  },
  returns: "{connected, model, newest: [{name, megabytes, date, kind}]} or, with pull, {path, megabytes, seconds, whole, probe}",
  example: 'await scripts.run("phone", { pull: "PXL_20261220_140233.mp4" })',
};

export default async function ({ footage }, { pull, to, dir, n } = {}) {
  if (pull) return footage.pull(pull, { to, ...(dir ? { dir } : {}) });
  return footage.phone({ ...(dir ? { dir } : {}), ...(n ? { n: Number(n) } : {}) });
}
