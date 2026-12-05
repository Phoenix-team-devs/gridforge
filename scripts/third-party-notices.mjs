#!/usr/bin/env node
/**
 * Every third-party library that is bundled into a package's `dist` is listed, with its
 * licence text, in that package's `THIRD-PARTY-NOTICES.md` (shipped in the npm tarball through `files`).
 *
 * "Bundled" is read from the build's own source maps: each `dist/**\/*.js.map` lists every module that
 * went into a chunk, so a library that only a bundled library pulls in (jspdf -> html2canvas, core-js,
 * dompurify ...) is found too, not only the ones in `package.json`.
 *
 *   node scripts/third-party-notices.mjs [--write | --names-only] [<package dir> ...]
 *
 * - no flag: the committed file must equal what the build would produce (names, versions, licence text).
 * - `--write`: regenerate the file from the build (run after `npm run build` whenever a bundled library
 *   is added, removed or updated; `npm run build` first, then this, then commit both).
 * - `--names-only`: every bundled library must have a section; versions and text are not compared. The
 *   public repository's release workflow uses this, because its install has no lockfile and may resolve
 *   newer versions than the private one.
 *
 * Package dirs default to `packages/react` and `packages/react-pro` (those that exist; one without a `dist` fails). Plain Node, no
 * dependencies, so the public repository can run the same file.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.md';

// LICENSE, LICENSE.md, LICENSE.txt, LICENSE-MIT.txt, license, license.txt, COPYING; NOTICE (Apache-2.0 4(d)).
const LICENCE_FILE = /^(licen[sc]e|copying)([-._].*)?$/i;
const NOTICE_FILE = /^notice([-._].*)?$/i;
const CODE_FILE = /\.(c|m)?[jt]sx?$/i;
// Our own packages are not third-party; a workspace link in a source path is skipped.
const OWN_SCOPE = '@gridforge/';

const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trimEnd();

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]
  );
}

/** The package root dir a module path sits in, or null: the last `node_modules/<name>` in the path. */
export function packageRootOf(absPath) {
  const marker = `${sep}node_modules${sep}`;
  const at = absPath.lastIndexOf(marker);
  if (at < 0) return null;
  const parts = absPath.slice(at + marker.length).split(sep);
  const take = parts[0].startsWith('@') ? 2 : 1;
  if (parts.length < take) return null;
  return absPath.slice(0, at + marker.length) + parts.slice(0, take).join(sep);
}

/** Every third-party package whose code is in `<pkgDir>/dist`, sorted by name then version. */
export function bundledPackages(pkgDir) {
  const distDir = join(pkgDir, 'dist');
  if (!existsSync(distDir)) throw new Error(`${distDir} does not exist: run npm run build first`);
  const maps = walk(distDir).filter((f) => f.endsWith('.js.map'));
  if (maps.length === 0) {
    throw new Error(`${distDir} has no .js.map files: the bundled libraries are read from them`);
  }
  const roots = new Set();
  for (const map of maps) {
    for (const source of JSON.parse(readFileSync(map, 'utf8')).sources ?? []) {
      const root = packageRootOf(resolve(dirname(map), source));
      // Judged by the path, before the package.json is read: a workspace link may point anywhere.
      if (root && !root.includes(`${sep}node_modules${sep}${OWN_SCOPE.replace('/', sep)}`)) roots.add(root);
    }
  }
  const byKey = new Map();
  for (const root of roots) {
    const json = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    // Regular files only, and not code: `license-checker.js` or a `LICENSE/` folder is not a licence text.
    const files = readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isFile() && !CODE_FILE.test(e.name))
      .map((e) => e.name)
      .sort();
    const licenceFiles = files.filter((f) => LICENCE_FILE.test(f));
    if (licenceFiles.length === 0) {
      throw new Error(`${json.name}@${json.version} is bundled but ships no licence file (${root})`);
    }
    const licence =
      typeof json.license === 'string'
        ? json.license
        : (json.licenses ?? []).map((l) => l.type).join(' OR ') || 'see licence text';
    byKey.set(`${json.name}@${json.version}`, {
      name: json.name,
      version: json.version,
      licence,
      texts: [...licenceFiles, ...files.filter((f) => NOTICE_FILE.test(f))].map((f) => ({
        file: f,
        text: read(join(root, f)),
      })),
    });
  }
  // Plain code-unit order, not localeCompare: the committed file must not depend on the machine's ICU.
  const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return [...byKey.values()].sort((a, b) => order(a.name, b.name) || order(a.version, b.version));
}

const HEADER = `# Third-party notices

The code of the libraries below is bundled into the \`dist\` files of this package: it is part of what
runs, and none of them is installed as a dependency. Each library is distributed under its own licence,
reproduced here as its authors publish it. This package's own licence is in the \`LICENSE\` file.

This file is generated from the build by \`scripts/third-party-notices.mjs\`. Do not edit it by hand.
`;

// A fence longer than any run of backticks in the text, so a licence that contains one cannot end it.
function fence(text) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((m) => m.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

export function renderNotices(packages) {
  const sections = packages.map((p) => {
    const body = p.texts
      .map(({ file, text }) => {
        const f = fence(text);
        return `${file}\n\n${f}text\n${text}\n${f}`;
      })
      .join('\n\n');
    return `## ${p.name} ${p.version}\n\nLicence: ${p.licence}\n\n${body}`;
  });
  return `${HEADER}\n${sections.join('\n\n')}\n`;
}

/** Problems found, empty when the committed file is right. `namesOnly` ignores versions and text. */
export function checkNotices(pkgDir, { namesOnly = false } = {}) {
  const problems = [];
  const file = join(pkgDir, NOTICES_FILE);
  const bundled = bundledPackages(pkgDir); // throws first when there is no dist: a clearer error
  if (!existsSync(file)) return [`${file} is missing: run node scripts/third-party-notices.mjs --write`];
  const have = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const headings = new Set([...have.matchAll(/^## (\S+) (\S+)$/gm)].map((m) => `${m[1]}@${m[2]}`));
  if (namesOnly) {
    // A name needs as many sections as it has bundled versions (two versions of one library are two
    // copies of its code), but which versions they are is not compared.
    const have = new Map();
    for (const h of headings) {
      const n = h.slice(0, h.lastIndexOf('@'));
      have.set(n, (have.get(n) ?? 0) + 1);
    }
    const need = new Map();
    for (const p of bundled) need.set(p.name, [...(need.get(p.name) ?? []), p.version]);
    for (const [n, versions] of need) {
      if ((have.get(n) ?? 0) < versions.length) {
        problems.push(`${file}: no section for bundled ${n}@${versions.join(', ')}`);
      }
    }
    return problems;
  }
  const want = new Set(bundled.map((p) => `${p.name}@${p.version}`));
  for (const k of want) if (!headings.has(k)) problems.push(`${file}: no section for bundled ${k}`);
  for (const k of headings) if (!want.has(k)) problems.push(`${file}: lists ${k}, which is not bundled`);
  if (problems.length === 0 && have !== renderNotices(bundled)) {
    problems.push(`${file}: a licence text differs from the installed library's`);
  }
  return problems;
}

function main(argv) {
  const flags = argv.filter((a) => a.startsWith('--'));
  const bad = flags.filter((f) => !['--write', '--names-only'].includes(f));
  if (bad.length || (flags.includes('--write') && flags.includes('--names-only'))) {
    console.error('usage: node scripts/third-party-notices.mjs [--write | --names-only] [<package dir> ...]');
    return 2;
  }
  const explicit = argv.filter((a) => !a.startsWith('--'));
  const dirs = explicit.length
    ? explicit
    : ['packages/react', 'packages/react-pro'].filter((d) => existsSync(join(d, 'package.json')));
  if (dirs.length === 0) {
    console.error('third-party-notices: no package found (run from the repository root)');
    return 1;
  }
  let failed = false;
  for (const dir of dirs) {
    if (flags.includes('--write')) {
      const bundled = bundledPackages(dir);
      writeFileSync(join(dir, NOTICES_FILE), renderNotices(bundled));
      console.log(`${join(dir, NOTICES_FILE)}: ${bundled.length} libraries`);
      continue;
    }
    const problems = checkNotices(dir, { namesOnly: flags.includes('--names-only') });
    if (problems.length) failed = true;
    for (const p of problems) console.error(`third-party-notices: FAIL: ${p}`);
    if (!problems.length) console.log(`${join(dir, NOTICES_FILE)}: covers every bundled library`);
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (e) {
    console.error(`third-party-notices: FAIL: ${e.message}`);
    process.exit(1);
  }
}
