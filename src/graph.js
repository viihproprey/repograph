'use strict';

// Dependency graph + algorithms. Edge A -> B means "A imports B".
// Cycle detection is Tarjan's SCC, written iteratively so deep
// graphs don't blow the call stack.

/**
 * Build an adjacency structure from a list of {from, to} edges.
 * Every node in `nodes` exists in the graph even with no edges.
 */
function buildGraph(nodes, edges) {
  const nodeSet = new Set(nodes);
  const out = new Map(); // node -> Set of dependencies
  const into = new Map(); // node -> Set of dependents
  for (const node of nodeSet) { out.set(node, new Set()); into.set(node, new Set()); }
  const cleanEdges = [];
  const seen = new Set();
  for (const { from, to } of edges) {
    if (!nodeSet.has(from) || !nodeSet.has(to)) continue;
    const key = `${from}\0${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.get(from).add(to);
    into.get(to).add(from);
    cleanEdges.push({ from, to });
  }
  cleanEdges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return { nodes: [...nodeSet].sort(), edges: cleanEdges, out, into };
}

/**
 * Tarjan's strongly-connected-components algorithm (iterative, so deep
 * graphs cannot overflow the call stack).
 *
 * A strongly connected component is a maximal set of modules that can
 * all reach each other — in dependency terms, a circular dependency.
 * Runs in O(V + E): one DFS, each node indexed once, each edge relaxed
 * once, using lowlink values to find component roots.
 *
 * @returns {string[][]} components, each sorted, ordered by first member
 */
function stronglyConnectedComponents(graph) {
  const index = new Map(); // node -> DFS discovery order
  const lowlink = new Map(); // node -> lowest index reachable from subtree
  const onStack = new Set();
  const stack = [];
  const components = [];
  let counter = 0;

  for (const root of graph.nodes) {
    if (index.has(root)) continue;
    // Explicit DFS stack of [node, neighbour-iterator] frames.
    const work = [[root, [...graph.out.get(root)].sort()[Symbol.iterator]()]];
    index.set(root, counter); lowlink.set(root, counter); counter += 1;
    stack.push(root); onStack.add(root);

    while (work.length > 0) {
      const [node, neighbours] = work[work.length - 1];
      const step = neighbours.next();
      if (!step.done) {
        const next = step.value;
        if (!index.has(next)) {
          index.set(next, counter); lowlink.set(next, counter); counter += 1;
          stack.push(next); onStack.add(next);
          work.push([next, [...graph.out.get(next)].sort()[Symbol.iterator]()]);
        } else if (onStack.has(next)) {
          lowlink.set(node, Math.min(lowlink.get(node), index.get(next)));
        }
      } else {
        work.pop();
        if (work.length > 0) {
          const parent = work[work.length - 1][0];
          lowlink.set(parent, Math.min(lowlink.get(parent), lowlink.get(node)));
        }
        if (lowlink.get(node) === index.get(node)) {
          const component = [];
          let member;
          do {
            member = stack.pop();
            onStack.delete(member);
            component.push(member);
          } while (member !== node);
          components.push(component.sort());
        }
      }
    }
  }
  components.sort((a, b) => a[0].localeCompare(b[0]));
  return components;
}

/**
 * Circular dependencies: every SCC with more than one module, plus
 * modules that import themselves.
 * @returns {string[][]}
 */
function findCycles(graph) {
  const cycles = stronglyConnectedComponents(graph).filter((c) => c.length > 1);
  for (const node of graph.nodes) {
    if (graph.out.get(node).has(node)) cycles.push([node]);
  }
  cycles.sort((a, b) => a[0].localeCompare(b[0]));
  return cycles;
}

/**
 * Layer modules by dependency depth: layer 0 modules depend on nothing
 * internal; a module sits one layer above the deepest module it imports.
 * Cycles are collapsed first (SCC condensation is always a DAG), so
 * members of a cycle share a layer instead of recursing forever.
 * @returns {Map<string, number>} node -> layer
 */
function topologicalLayers(graph) {
  const components = stronglyConnectedComponents(graph);
  const componentOf = new Map();
  components.forEach((members, id) => members.forEach((m) => componentOf.set(m, id)));

  const compDeps = components.map(() => new Set());
  for (const { from, to } of graph.edges) {
    const a = componentOf.get(from);
    const b = componentOf.get(to);
    if (a !== b) compDeps[a].add(b);
  }

  const compLayer = new Array(components.length).fill(-1);
  const layerOf = (id) => {
    if (compLayer[id] !== -1) return compLayer[id];
    compLayer[id] = 0; // guard; condensation is acyclic so this is safe
    let deepest = -1;
    for (const dep of compDeps[id]) deepest = Math.max(deepest, layerOf(dep));
    compLayer[id] = deepest + 1;
    return compLayer[id];
  };
  const layers = new Map();
  for (const node of graph.nodes) layers.set(node, layerOf(componentOf.get(node)));
  return layers;
}

/** All nodes reachable from `entry` following dependency edges (BFS). */
function reachableFrom(graph, entry) {
  const seen = new Set();
  if (!graph.out.has(entry)) return seen;
  const queue = [entry];
  seen.add(entry);
  while (queue.length > 0) {
    const node = queue.shift();
    for (const next of graph.out.get(node)) {
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  return seen;
}

module.exports = { buildGraph, stronglyConnectedComponents, findCycles, topologicalLayers, reachableFrom };
