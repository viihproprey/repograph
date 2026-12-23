'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseImports, isRelative, externalPackage } = require('./parser');
const { buildGraph } = require('./graph');
const { computeMetrics } = require('./metrics');

const EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts'];
const DEFAULT_IGNORE = ['node_modules', '.git', 'dist', 'build', 'coverage', '.next'];

// Minimal glob: ** crosses directories, * stays inside one segment.
function globToRegExp(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const pattern = escaped
    .replace(/\*\*/g, '\0')
    .replace(/\*/g, '[^/]*')
    .replace(/\0/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`(^|/)${pattern}($|/)`);
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function collectFiles(root, { ignore = [], maxDepth = Infinity } = {}) {
  const ignoreRes = [...DEFAULT_IGNORE, ...ignore].map(globToRegExp);
  const files = [];

  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // unreadable directory; skip it rather than abort the run
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      const rel = toPosix(path.relative(root, full));
      if (ignoreRes.some((re) => re.test(rel))) continue;
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.isFile() && EXTENSIONS.includes(path.extname(entry.name))) {
        files.push(rel);
      }
    }
  }

  walk(root, 0);
  return files.sort();
}

// Resolve './util' from 'src/app.js' against the known file set, trying
// the usual extensions and index files. Returns null when nothing
// matches (asset import, generated file, typo — we just record it as
// unresolved instead of guessing).
function resolveSpecifier(fromFile, specifier, fileSet) {
  const base = specifier.startsWith('/')
    ? specifier.slice(1)
    : toPosix(path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier)));

  const candidates = [base];
  for (const ext of EXTENSIONS) candidates.push(base + ext);
  // TypeScript sources are often imported with the emitted .js name.
  if (base.endsWith('.js')) candidates.push(base.slice(0, -3) + '.ts', base.slice(0, -3) + '.tsx');
  for (const ext of EXTENSIONS) candidates.push(`${base}/index${ext}`);

  for (const candidate of candidates) {
    if (fileSet.has(candidate)) return candidate;
  }
  return null;
}

/**
 * Analyze a project directory.
 * @returns {{graph, metrics, unresolved: Array<{from, specifier, line}>}}
 */
function analyzeProject(root, options = {}) {
  const files = collectFiles(root, options);
  const fileSet = new Set(files);
  const edges = [];
  const externals = new Map();
  const unresolved = [];

  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    for (const ref of parseImports(source)) {
      if (!isRelative(ref.specifier)) {
        if (!externals.has(file)) externals.set(file, new Set());
        externals.get(file).add(externalPackage(ref.specifier));
        continue;
      }
      const target = resolveSpecifier(file, ref.specifier, fileSet);
      if (target) edges.push({ from: file, to: target });
      else unresolved.push({ from: file, specifier: ref.specifier, line: ref.line });
    }
  }

  const graph = buildGraph(files, edges);
  const metrics = computeMetrics(graph, externals);
  return { graph, metrics, unresolved };
}

module.exports = { analyzeProject, collectFiles, resolveSpecifier, globToRegExp, EXTENSIONS };
