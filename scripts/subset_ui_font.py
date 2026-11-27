#!/usr/bin/env python3
"""Builds fonts/unifont-ui.woff2: just the Unifont glyphs the planner's own
UI text needs that the Minecraft font lacks (today: the Chinese in the Cyan
Ancient City style names in planner/config.js).

The full fonts/unifont.woff2 is ~900KB and the browser fetches it as soon as
any on-screen character is missing from the Minecraft font - which the style
picker's labels always are. This few-KB subset covers those characters
instead (styles.css lists it before Unifont, with a matching unicode-range),
so the full font is only fetched for text users type themselves.

Rerun after adding a style label (or other built-in text) with characters
outside the Minecraft font, then paste the printed unicode-range into the
"Unifont UI" @font-face in styles.css. tests/unit/data-integrity.test.js
fails until both are done.

Needs fontTools with brotli (pip install fonttools brotli) and the Unifont
.otf in fonts/originals/ (gitignored; from unifoundry.com):

    python3 scripts/subset_ui_font.py
"""

import glob
import os
import re
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(REPO_ROOT, "fonts", "unifont-ui.woff2")


def ui_text():
	with open(os.path.join(REPO_ROOT, "planner", "config.js"), encoding="utf-8") as f:
		return "".join(re.findall(r'label:\s*"([^"]*)"', f.read()))


def main():
	sources = glob.glob(os.path.join(REPO_ROOT, "fonts", "originals", "unifont-*.otf"))
	if not sources:
		sys.exit("No fonts/originals/unifont-*.otf - download Unifont's .otf into fonts/originals/ first.")
	minecraft = TTFont(os.path.join(REPO_ROOT, "fonts", "minecraft-regular.woff2")).getBestCmap()
	unifont = TTFont(sources[0]).getBestCmap()

	needed = sorted({ord(ch) for ch in ui_text()} - set(minecraft))
	missing = [cp for cp in needed if cp not in unifont]
	if missing:
		sys.exit("Unifont has no glyph for: " + " ".join(f"U+{cp:04X}" for cp in missing))
	if not needed:
		sys.exit("Every UI character is in the Minecraft font - no subset needed.")

	options = subset.Options()
	options.flavor = "woff2"
	options.layout_features = []
	options.name_IDs = ["*"]  # keep the license/copyright names
	font = subset.load_font(sources[0], options)
	subsetter = subset.Subsetter(options)
	subsetter.populate(unicodes=needed)
	subsetter.subset(font)
	subset.save_font(font, OUT, options)

	print(f"Wrote {os.path.relpath(OUT, REPO_ROOT)} ({os.path.getsize(OUT)} bytes, {len(needed)} glyphs).")
	print("unicode-range: " + ", ".join(f"U+{cp:04X}" for cp in needed) + ";")


if __name__ == "__main__":
	main()
