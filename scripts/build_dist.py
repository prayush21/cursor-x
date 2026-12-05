#!/usr/bin/env python3
"""Builds the Chrome Web Store package for Cursor Scroll.

  python3 scripts/build_dist.py 3.2.0

Copies extension/ to dist/cursor-scroll/, removes the dev-only test hooks (dev-reload.js,
dev-measure.js and the DEV block in background.js), tightens the manifest, and zips the
result to cursor-scroll-<version>.zip in the project folder."""
import json, os, re, shutil, sys, zipfile

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
version = sys.argv[1] if len(sys.argv) > 1 else None
src, out = os.path.join(root, "extension"), os.path.join(root, "dist", "cursor-scroll")
SHIP = ["manifest.json", "background.js", "content.js", "popup.html", "popup.js",
        "x-theme.css", "x-legacy.css", "x-icons.css", "x-shadow.css", "x-shadow-light.css",
        "icons/icon16.png", "icons/icon32.png", "icons/icon48.png", "icons/icon128.png"]

shutil.rmtree(out, ignore_errors=True)
os.makedirs(os.path.join(out, "icons"))
for f in SHIP:
    shutil.copy(os.path.join(src, f), os.path.join(out, f))

# background.js: drop everything from the DEV ONLY marker on
bg = open(os.path.join(out, "background.js")).read()
bg = re.split(r"\n// DEV ONLY", bg)[0].rstrip() + "\n"
open(os.path.join(out, "background.js"), "w").write(bg)

m = json.load(open(os.path.join(out, "manifest.json")))
if version: m["version"] = version
m["permissions"] = ["storage"]
m.pop("host_permissions", None)
cs = m["content_scripts"][0]
cs["js"] = [j for j in cs["js"] if not j.startswith("dev-")]
# Only LinkedIn's Messaging frame (/preload/) needs the theme inside an iframe.
top = dict(cs, all_frames=False)
frame = dict(cs, matches=["https://www.linkedin.com/preload/*"], all_frames=True)
m["content_scripts"] = [top, frame]
json.dump(m, open(os.path.join(out, "manifest.json"), "w"), indent=2)

for f in os.listdir(out):
    assert not f.startswith("dev-"), f
txt = open(os.path.join(out, "content.js")).read() + bg
assert "lxDev" not in txt, "dev hook left in the build"

zpath = os.path.join(root, f"cursor-scroll-{m['version']}.zip")
if os.path.exists(zpath): os.remove(zpath)
with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
    for f in SHIP:
        z.write(os.path.join(out, f), f)
print(zpath, os.path.getsize(zpath), "bytes, version", m["version"])
