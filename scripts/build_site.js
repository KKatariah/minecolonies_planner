// Assembles the published site: copies just the files the pages use into
// an output folder, for the deploy job in .github/workflows/test.yml.
//
//   node scripts/build_site.js _site
//
// The repo root is the site (no build step), but it also holds tests,
// scripts and tooling that needn't be public, and GitHub Pages caps a site
// at 1 GB - renders are most of it. Anything new the pages load must be
// covered by PUBLISHED below; tests/unit/data-integrity.test.js checks
// every page's imports, stylesheet urls and render files are.

const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.join(__dirname, "..");

// Folders published whole (minus PUBLISHED_SKIP) and loose files, relative
// to the repo root. Every *.html at the root is published too.
const PUBLISHED = [
	"planner/",
	"lib/",
	"pages/",
	"styles/",
	"images/",
	"iso-renders/",
	"rooftop-data/",
	"sample-data/",
	"styles.css",
	"LICENSE",
];
// Inside those: Node's module-type markers (only the tests need them) and
// dotfiles. Fonts are only the woff2s (fonts/originals/ holds the sources).
const PUBLISHED_SKIP = (rel) => path.basename(rel) === "package.json" || path.basename(rel).startsWith(".");
const FONT = /^fonts\/[^/]+\.woff2$/;

function walk(rel, out) {
	const full = path.join(REPO_ROOT, rel);
	if (!fs.existsSync(full)) return;
	if (fs.statSync(full).isFile()) {
		if (!PUBLISHED_SKIP(rel)) out.push(rel);
		return;
	}
	for (const entry of fs.readdirSync(full)) walk(path.posix.join(rel, entry), out);
}

// -> repo-relative paths of every published file, sorted.
function siteFiles() {
	const out = [];
	for (const entry of fs.readdirSync(REPO_ROOT)) if (entry.endsWith(".html")) out.push(entry);
	for (const entry of fs.readdirSync(path.join(REPO_ROOT, "fonts"))) if (FONT.test(`fonts/${entry}`)) out.push(`fonts/${entry}`);
	for (const rel of PUBLISHED) walk(rel.replace(/\/$/, ""), out);
	return out.sort();
}

function buildSite(outDir) {
	fs.rmSync(outDir, { recursive: true, force: true });
	let bytes = 0;
	const files = siteFiles();
	for (const rel of files) {
		const to = path.join(outDir, rel);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.copyFileSync(path.join(REPO_ROOT, rel), to);
		bytes += fs.statSync(to).size;
	}
	return { files: files.length, bytes };
}

if (require.main === module) {
	const outDir = process.argv[2];
	if (!outDir) {
		console.error("Usage: node scripts/build_site.js <output folder>");
		process.exit(1);
	}
	const { files, bytes } = buildSite(path.resolve(outDir));
	console.log(`${files} files, ${(bytes / 1024 / 1024).toFixed(1)} MB -> ${outDir}`);
}

module.exports = { siteFiles, buildSite };
