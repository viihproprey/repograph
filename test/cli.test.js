'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { analyzeProject, resolveSpecifier, globToRegExp } = require('../src/analyze');
const { main, parseArgs } = require('../src/cli');
const { renderReport } = require('../src/report');

const SAMPLE = path.join(__dirname, '..', 'examples', 'sample-project');

test('analyzeProject on the sample: cycle, orphan, external package', () => {
  const { metrics, unresolved } = analyzeProject(SAMPLE);
  assert.equal(metrics.summary.files, 8);
  assert.deepEqual(metrics.cycles, [['src/auth.js', 'src/session.js']]);
  assert.deepEqual(metrics.orphans, ['src/legacy-report.js']);
  assert.deepEqual(metrics.summary.externalPackages, ['express']);
  assert.equal(unresolved.length, 0);
  assert.equal(metrics.summary.mostDependedOn, 'src/utils.js');
});

test('resolveSpecifier tries extensions, index files and .js -> .ts', () => {
  const files = new Set(['src/util.ts', 'src/lib/index.js', 'src/app.js']);
  assert.equal(resolveSpecifier('src/app.js', './util', files), 'src/util.ts');
  assert.equal(resolveSpecifier('src/app.js', './util.js', files), 'src/util.ts');
  assert.equal(resolveSpecifier('src/app.js', './lib', files), 'src/lib/index.js');
  assert.equal(resolveSpecifier('src/app.js', './missing.js', files), null);
});

test('globToRegExp: * stays in a segment, ** crosses directories', () => {
  assert.equal(globToRegExp('*.test.js').test('src/a.test.js'), true);
  assert.equal(globToRegExp('src/*.js').test('src/deep/a.js'), false);
  assert.equal(globToRegExp('src/**').test('src/deep/a.js'), true);
  assert.equal(globToRegExp('node_modules').test('a/node_modules/b.js'), true);
});

test('ignore patterns and max-depth shrink the file set', () => {
  const ignored = analyzeProject(SAMPLE, { ignore: ['legacy-*'] });
  assert.equal(ignored.metrics.summary.files, 7);
  assert.deepEqual(ignored.metrics.orphans, []);

  const shallow = analyzeProject(SAMPLE, { maxDepth: 0 });
  assert.equal(shallow.metrics.summary.files, 0); // everything lives in src/
});

test('parseArgs handles flags and rejects junk', () => {
  const opts = parseArgs(['src', '--json', '--ignore', 'a,b', '--ignore', 'c', '--max-depth', '2']);
  assert.equal(opts.target, 'src');
  assert.equal(opts.json, true);
  assert.deepEqual(opts.ignore, ['a', 'b', 'c']);
  assert.equal(opts.maxDepth, 2);
  assert.throws(() => parseArgs(['--nope']), /unknown option/);
  assert.throws(() => parseArgs(['--max-depth', 'x']), /non-negative integer/);
});

function capture() {
  const lines = [];
  return { lines, io: { out: (s) => lines.push(s), err: (s) => lines.push(s) } };
}

test('CLI text output names the cycle and the orphan', () => {
  const { lines, io } = capture();
  const code = main([SAMPLE], io);
  assert.equal(code, 0);
  const text = lines.join('\n');
  assert.match(text, /src\/auth\.js -> src\/session\.js/);
  assert.match(text, /src\/legacy-report\.js/);
});

test('CLI --json emits parseable JSON with the same findings', () => {
  const { lines, io } = capture();
  assert.equal(main([SAMPLE, '--json'], io), 0);
  const data = JSON.parse(lines.join('\n'));
  assert.equal(data.summary.files, 8);
  assert.deepEqual(data.cycles, [['src/auth.js', 'src/session.js']]);
});

test('CLI exit codes: 2 for a bad path, 3 for --fail-on-cycle', () => {
  const a = capture();
  assert.equal(main(['/definitely/not/here'], a.io), 2);
  const b = capture();
  assert.equal(main([SAMPLE, '--fail-on-cycle'], b.io), 3);
});

test('CLI --html writes a report containing the SVG graph', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repograph-'));
  const file = path.join(dir, 'report.html');
  const { io } = capture();
  assert.equal(main([SAMPLE, '--html', file], io), 0);
  const html = fs.readFileSync(file, 'utf8');
  assert.match(html, /<svg/);
  assert.match(html, /legacy-report/);
  assert.match(html, /Circular dependencies/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('renderReport escapes file names', () => {
  const { graph, metrics } = analyzeProject(SAMPLE);
  const html = renderReport(graph, metrics, '<script>alert(1)</script>');
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.match(html, /&lt;script&gt;/);
});
