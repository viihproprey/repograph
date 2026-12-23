'use strict';

// Coupling metrics per module. Instability is Martin's
// I = Ce / (Ca + Ce): 0 = everything depends on it and it depends
// on nothing, 1 = the opposite. Orphans are modules nothing
// imports that don't look like entry points.

const { findCycles, topologicalLayers } = require('./graph');

const ENTRY_POINT = /(^|\/)(index|main|cli|app|server|bin)\.[cm]?[jt]sx?$|(^|\/)bin\//;
const TEST_FILE = /(\.test|\.spec)\.[cm]?[jt]sx?$|(^|\/)(test|tests|__tests__)\//;

function isEntryPoint(file) {
  return ENTRY_POINT.test(file) || TEST_FILE.test(file);
}

/**
 * @param {object} graph from buildGraph()
 * @param {Map<string, Set<string>>} [externals] file -> external packages
 * @returns {{modules: object[], orphans: string[], cycles: string[][],
 *            summary: object}}
 */
function computeMetrics(graph, externals = new Map()) {
  const cycles = findCycles(graph);
  const cycleMembers = new Set(cycles.flat());
  const layers = topologicalLayers(graph);

  const modules = graph.nodes.map((file) => {
    const fanOut = graph.out.get(file).size;
    const fanIn = graph.into.get(file).size;
    const external = externals.get(file) ? [...externals.get(file)].sort() : [];
    return {
      file,
      fanIn,
      fanOut,
      instability: fanIn + fanOut === 0 ? 0 : Number((fanOut / (fanIn + fanOut)).toFixed(3)),
      layer: layers.get(file),
      inCycle: cycleMembers.has(file),
      entryPoint: isEntryPoint(file),
      external,
    };
  });
  modules.sort((a, b) => b.fanIn + b.fanOut - (a.fanIn + a.fanOut) || a.file.localeCompare(b.file));

  const orphans = modules
    .filter((m) => m.fanIn === 0 && !m.entryPoint)
    .map((m) => m.file)
    .sort();

  const externalPackages = new Set();
  for (const set of externals.values()) for (const pkg of set) externalPackages.add(pkg);

  const maxLayer = modules.reduce((max, m) => Math.max(max, m.layer), 0);
  const summary = {
    files: graph.nodes.length,
    internalEdges: graph.edges.length,
    externalPackages: [...externalPackages].sort(),
    cycles: cycles.length,
    modulesInCycles: cycleMembers.size,
    orphans: orphans.length,
    maxLayer,
    mostDependedOn: modules.length
      ? [...modules].sort((a, b) => b.fanIn - a.fanIn)[0].file
      : null,
    mostDependencies: modules.length
      ? [...modules].sort((a, b) => b.fanOut - a.fanOut)[0].file
      : null,
  };

  return { modules, orphans, cycles, summary };
}

module.exports = { computeMetrics, isEntryPoint };
