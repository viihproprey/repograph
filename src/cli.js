'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { analyzeProject } = require('./analyze');
const { renderReport } = require('./report');

const USAGE = `Usage: repograph [path] [options]

Analyze the import graph of a JavaScript/TypeScript project.

Options:
  --json              print the full analysis as JSON
  --html <file>       write an HTML report with an SVG graph
  --max-depth <n>     limit directory traversal depth
  --ignore <glob>     ignore paths matching glob (repeatable, comma-separated)
  --fail-on-cycle     exit 3 when circular dependencies are found (for CI)
  -h, --help          show this help

Exit codes: 0 ok, 2 usage or I/O error, 3 cycles found with --fail-on-cycle.`;

function parseArgs(argv) {
  const options = { target: '.', json: false, html: null, maxDepth: Infinity, ignore: [], failOnCycle: false };
  const args = [...argv];
  while (args.length > 0) {
    const arg = args.shift();
    if (arg === '--json') options.json = true;
    else if (arg === '--fail-on-cycle') options.failOnCycle = true;
    else if (arg === '-h' || arg === '--help') options.help = true;
    else if (arg === '--html') {
      options.html = args.shift();
      if (!options.html) throw new Error('--html needs a file path');
    } else if (arg === '--max-depth') {
      const value = Number(args.shift());
      if (!Number.isInteger(value) || value < 0) throw new Error('--max-depth needs a non-negative integer');
      options.maxDepth = value;
    } else if (arg === '--ignore') {
      const value = args.shift();
      if (!value) throw new Error('--ignore needs a glob');
      options.ignore.push(...value.split(',').filter(Boolean));
    } else if (arg.startsWith('-')) {
      throw new Error(`unknown option: ${arg}`);
    } else {
      options.target = arg;
    }
  }
  return options;
}

function printTextReport(rootLabel, { metrics, unresolved }, out) {
  const s = metrics.summary;
  out(`RepoGraph — ${rootLabel}`);
  out(`${s.files} files, ${s.internalEdges} internal edges, ` +
      `${s.externalPackages.length} external package(s), max layer ${s.maxLayer}`);
  out('');

  if (metrics.cycles.length > 0) {
    out(`Circular dependencies (${metrics.cycles.length}):`);
    for (const cycle of metrics.cycles) out(`  ${cycle.join(' -> ')} -> ${cycle[0]}`);
  } else {
    out('Circular dependencies: none');
  }
  out('');

  if (metrics.orphans.length > 0) {
    out(`Orphan modules (${metrics.orphans.length}):`);
    for (const orphan of metrics.orphans) out(`  ${orphan}`);
  } else {
    out('Orphan modules: none');
  }
  out('');

  out('Most depended on:');
  for (const m of [...metrics.modules].sort((a, b) => b.fanIn - a.fanIn).slice(0, 5)) {
    out(`  ${String(m.fanIn).padStart(3)}  ${m.file}`);
  }
  out('Most dependencies:');
  for (const m of [...metrics.modules].sort((a, b) => b.fanOut - a.fanOut).slice(0, 5)) {
    out(`  ${String(m.fanOut).padStart(3)}  ${m.file}`);
  }

  if (unresolved.length > 0) {
    out('');
    out(`Unresolved imports (${unresolved.length}):`);
    for (const u of unresolved.slice(0, 10)) out(`  ${u.from}:${u.line}  ${u.specifier}`);
    if (unresolved.length > 10) out(`  ... and ${unresolved.length - 10} more`);
  }
}

function main(argv = process.argv.slice(2), io = { out: console.log, err: console.error }) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    io.err(error.message);
    io.err(USAGE);
    return 2;
  }
  if (options.help) {
    io.out(USAGE);
    return 0;
  }

  const root = path.resolve(options.target);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    io.err(`not a directory: ${options.target}`);
    return 2;
  }

  const result = analyzeProject(root, options);
  const rootLabel = path.basename(root);

  if (options.html) {
    fs.writeFileSync(options.html, renderReport(result.graph, result.metrics, rootLabel));
    io.err(`HTML report written to ${options.html}`);
  }

  if (options.json) {
    io.out(JSON.stringify({
      root: rootLabel,
      summary: result.metrics.summary,
      cycles: result.metrics.cycles,
      orphans: result.metrics.orphans,
      modules: result.metrics.modules,
      edges: result.graph.edges,
      unresolved: result.unresolved,
    }, null, 2));
  } else {
    printTextReport(rootLabel, result, io.out);
  }

  if (options.failOnCycle && result.metrics.cycles.length > 0) return 3;
  return 0;
}

module.exports = { main, parseArgs, USAGE };
