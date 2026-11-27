#!/usr/bin/env python3
"""Pulls blueprint packs and/or block textures out of mod jars.

The style generators (generate_style_catalogs.js, generate_rooftop_renders.js,
resolve_material_icons.js) read plain folders, not jars, so run this first:

    python3 scripts/extract_jars.py blueprints OUT_DIR path/to/mods/*.jar
    python3 scripts/extract_jars.py assets     OUT_DIR minecraft-1.21.1.jar mods/*.jar

`blueprints` copies each jar's blueprints/ tree to OUT_DIR/<namespace>/<pack>/;
`assets` copies assets/*/{blockstates,models,textures}/ to OUT_DIR/<namespace>/
(block, item, entity and painting textures: the iso renders draw code-drawn
blocks, item frames and paintings with the last two).
Jars without that folder are skipped, so a whole mods folder can be passed.

Some packs (Cyan Ancient City, Sword and Kingdom) name folders in Chinese
without setting the zip's UTF-8 flag; those names are GBK, and are decoded as
such so they come out readable instead of as cp437 mojibake.
"""

import os
import sys
import zipfile

ASSET_KINDS = ("blockstates/", "models/", "textures/block/", "textures/item/", "textures/entity/", "textures/painting/")


def entry_name(info):
	name = info.filename
	if info.flag_bits & 0x800:
		return name
	raw = name.encode("cp437")
	for encoding in ("utf-8", "gbk"):
		try:
			return raw.decode(encoding)
		except UnicodeDecodeError:
			pass
	return name


def wanted(mode, name):
	if mode == "blueprints":
		return name[len("blueprints/"):] if name.startswith("blueprints/") else None
	if not name.startswith("assets/"):
		return None
	rest = name[len("assets/"):]
	namespace, _, inner = rest.partition("/")
	if namespace and inner.startswith(ASSET_KINDS):
		return rest
	return None


def extract(mode, jar, out_dir):
	root = os.path.abspath(out_dir)
	count = 0
	with zipfile.ZipFile(jar) as archive:
		for info in archive.infolist():
			if info.is_dir():
				continue
			rel = wanted(mode, entry_name(info))
			if not rel:
				continue
			target = os.path.normpath(os.path.join(root, rel))
			# Never write outside OUT_DIR, whatever the jar's paths say.
			if not target.startswith(root + os.sep):
				continue
			os.makedirs(os.path.dirname(target), exist_ok=True)
			with archive.open(info) as src, open(target, "wb") as dst:
				dst.write(src.read())
			count += 1
	return count


def main(argv):
	if len(argv) < 4 or argv[1] not in ("blueprints", "assets"):
		print(__doc__)
		return 1
	mode, out_dir, jars = argv[1], argv[2], argv[3:]
	for jar in jars:
		try:
			count = extract(mode, jar, out_dir)
		except zipfile.BadZipFile:
			print(f"skip {os.path.basename(jar)}: not a zip")
			continue
		if count:
			print(f"{count:6d} files from {os.path.basename(jar)}")
	return 0


if __name__ == "__main__":
	sys.exit(main(sys.argv))
