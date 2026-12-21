Copy a clip or photos straight off an Android phone with adb, at full quality, and make a small copy to send back.

A chat app such as WhatsApp shrinks a clip and strips what the tracker needs (size, detail, the phone's
metadata). Copy it straight off the phone instead.

1. Connect. Wireless: on the phone, Settings, Developer options, Wireless debugging on, then Pair device with
   pairing code; here, `adb pair <ip:port> <code>`, then `adb connect <ip:port>` with the port Wireless
   debugging shows. With a cable: USB debugging on, and allow this computer on the phone. `adb devices` lists
   the phone as `device` when it is ready.
2. Find the clip: `scripts.run("phone")` lists the newest videos and photos in `/sdcard/DCIM/Camera` with
   size and time. Another folder: `dir`.
3. Copy it: `scripts.run("phone", { pull: "<name>" })`, which needs the ask to act. It goes to
   `~/Videos/footage` (FOOTAGE_DIR) unless the request names a place, is never written over, and is checked
   with ffprobe afterwards. By hand: `adb pull /sdcard/DCIM/Camera/<name> <dest>`.
4. A 4K clip of seven minutes is about 1.5 GB. Keep it on this machine. To show the owner, make a small copy:
   `footage.small(clip)` (720p); a file over about 25 MB may not go through a chat app.

Footage of a home stays on this machine: out of git and off any upload.
