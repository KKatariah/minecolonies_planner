#!/usr/bin/env python3
"""Builds the site's web fonts from the .otf originals, split so a visit only
downloads the glyphs it shows, and writes their @font-face rules into
styles.css (between the "fonts:start" / "fonts:end" comments).

The full Minecraft font is ~230KB a weight (10k+ glyphs: Cyrillic, Greek,
symbols...) and Unifont ~900KB, but the planner's own text uses a few hundred
characters. So each font is split by unicode-range, and the browser fetches a
part only when the page shows one of its characters:

  fonts/minecraft-<weight>-core.woff2  Latin, Latin-1, Latin Extended-A,
                                       general punctuation, and every other
                                       character the site's own text uses
  fonts/minecraft-<weight>-ext.woff2   the rest of the Minecraft font
  fonts/unifont-ui.woff2               the site's characters the Minecraft
                                       font lacks (the Chinese in some style
                                       names)
  fonts/unifont.woff2                  everything else (text users type)

"The site's own text" is every character in planner/, lib/, pages/, the root
HTML pages, styles.css, and the style names and building labels in
styles/*.json - tests/unit/data-integrity.test.js collects it the same way
and fails when a character isn't covered, i.e. when this needs rerunning.

Needs fontTools with brotli (pip install fonttools brotli) and the .otf
originals in fonts/originals/ (gitignored: the Minecraft font as extracted by
minecraft-library/font-generator, and Unifont from unifoundry.com):

    python3 scripts/subset_fonts.py
"""

import glob
import json
import os
import re
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(REPO_ROOT, "fonts")
ORIGINALS = os.path.join(FONTS, "originals")
STYLES_CSS = os.path.join(REPO_ROOT, "styles.css")

# (file stem, .otf name, CSS weight, CSS style)
MINECRAFT_FACES = [
	("minecraft-regular", "Regular", 400, "normal"),
	("minecraft-bold", "Bold", 700, "normal"),
	("minecraft-italic", "Italic", 400, "italic"),
	("minecraft-bold-italic", "BoldItalic", 700, "italic"),
]
# Always in the core part, used yet or not: what Western European names and
# ordinary punctuation need. From U+0001: the browser counts the tabs and
# newlines in the HTML when picking which parts to fetch.
CORE_BLOCKS = [(0x01, 0x7F), (0xA0, 0x17F), (0x2000, 0x206F)]


def site_text():
	"""Every character of the site's own text (see the module docstring)."""
	files = []
	for pattern in ("planner/*.js", "lib/*.js", "pages/*.js", "*.html"):
		files += glob.glob(os.path.join(REPO_ROOT, pattern))
	parts = [open(f, encoding="utf-8").read() for f in sorted(files)]
	parts.append(strip_generated(open(STYLES_CSS, encoding="utf-8").read()))
	for f in sorted(glob.glob(os.path.join(REPO_ROOT, "styles", "*.json"))):
		if f.endswith(".levels.json"):
			continue
		with open(f, encoding="utf-8") as fh:
			data = json.load(fh)
		parts.append(data.get("name", ""))
		parts += [shape.get("label", "") for shape in data["shapes"]]
	return "".join(parts)


START = "/* fonts:start"
END = "/* fonts:end */"


def strip_generated(css):
	return re.sub(re.escape(START) + r".*?" + re.escape(END), "", css, flags=re.S)


def ranges(codepoints):
	"""Sorted codepoints -> CSS unicode-range text (runs as U+A-B)."""
	out = []
	cps = sorted(codepoints)
	i = 0
	while i < len(cps):
		j = i
		while j + 1 < len(cps) and cps[j + 1] == cps[j] + 1:
			j += 1
		out.append(f"U+{cps[i]:04X}" if i == j else f"U+{cps[i]:04X}-{cps[j]:04X}")
		i = j + 1
	return ", ".join(out)


def write_subset(source, codepoints, out_name):
	options = subset.Options()
	options.flavor = "woff2"
	options.layout_features = []
	options.name_IDs = ["*"]  # keep the license/copyright names
	options.notdef_outline = True
	font = subset.load_font(source, options)
	subsetter = subset.Subsetter(options)
	subsetter.populate(unicodes=sorted(codepoints))
	subsetter.subset(font)
	path = os.path.join(FONTS, out_name)
	subset.save_font(font, path, options)
	return os.path.getsize(path)


def face(family, src, unicode_range, weight=None, style=None):
	lines = ["@font-face {", f'\tfont-family: "{family}";', f'\tsrc: url("fonts/{src}") format("woff2");']
	if weight is not None:
		lines += [f"\tfont-weight: {weight};", f"\tfont-style: {style};"]
	if unicode_range:
		lines.append(f"\tunicode-range: {unicode_range};")
	lines += ["\tfont-display: swap;", "}"]
	return "\n".join(lines)


def main():
	def original(pattern):
		found = sorted(glob.glob(os.path.join(ORIGINALS, pattern)))
		if not found:
			sys.exit(f"No fonts/originals/{pattern} - put the .otf originals there first.")
		return found[-1]

	used = {ord(ch) for ch in site_text() if ord(ch) >= 0x20}
	block_cps = {cp for lo, hi in CORE_BLOCKS for cp in range(lo, hi + 1)}
	regular = TTFont(original("*Minecraft-Regular.otf")).getBestCmap()
	unifont_path = original("unifont-*.otf")
	unifont = TTFont(unifont_path).getBestCmap()

	# One core range for every weight (the regular face's coverage), so a
	# character is in the same part of each.
	core = (block_cps | used) & set(regular)
	report = []
	faces = []
	for stem, name, weight, style in MINECRAFT_FACES:
		source = original(f"*Minecraft-{name}.otf")
		cmap = set(TTFont(source).getBestCmap())
		ext = cmap - core
		core_size = write_subset(source, core & cmap, f"{stem}-core.woff2")
		ext_size = write_subset(source, ext, f"{stem}-ext.woff2")
		faces.append(face("Minecraft", f"{stem}-core.woff2", ranges(core), weight, style))
		faces.append(face("Minecraft", f"{stem}-ext.woff2", ranges(ext), weight, style))
		report.append(f"{stem}: core {core_size // 1024} KB ({len(core & cmap)} glyphs), ext {ext_size // 1024} KB")

	ui = (used - set(regular)) & set(unifont)
	no_font = sorted(used - set(regular) - set(unifont))
	ui_size = write_subset(unifont_path, ui, "unifont-ui.woff2")
	report.append(f"unifont-ui: {ui_size} bytes ({len(ui)} glyphs)")
	faces.append(face("Unifont UI", "unifont-ui.woff2", ranges(ui)))
	faces.append(face("Unifont", "unifont.woff2", None))

	header = (
		f"{START} - written by scripts/subset_fonts.py; edit that, not this */\n"
		"/* Each font is split by unicode-range so a visit downloads only the parts\n"
		"   whose characters the page shows: the Minecraft font's core (Latin and\n"
		"   the site's own characters) and ext (the rest), then Unifont - the\n"
		"   game's own fallback - for what the Minecraft font lacks: Unifont UI for\n"
		"   the site's own text, the full font for anything users type. */\n"
	)
	if no_font:
		header += "/* In neither font (left to the system's fonts): " + ranges(no_font) + " */\n"
	block = header + "\n\n".join(faces) + "\n" + END

	css = open(STYLES_CSS, encoding="utf-8").read()
	if START not in css:
		sys.exit(f"styles.css has no {START} ... {END} block to replace.")
	css = re.sub(re.escape(START) + r".*?" + re.escape(END), lambda _: block, css, flags=re.S)
	with open(STYLES_CSS, "w", encoding="utf-8") as fh:
		fh.write(css)

	print("\n".join(report))
	if no_font:
		print("Not in either font: " + ranges(no_font))
	print("Updated the @font-face rules in styles.css.")


if __name__ == "__main__":
	main()
