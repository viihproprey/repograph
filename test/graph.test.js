'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildGraph, stronglyConnectedComponents, findCycles, topologicalLayers, reachableFrom,
} = require('../src/graph');
const { computeMetrics } = require('../src/metrics');

function graphOf(edges, extraNodes = []) {
  const nodes = new Set(extraNodes);
  for (const [from, to] of edges) { nodes.add(from); nodes.add(to); }
  return buildGraph([...nodes], edges.map(([from, to]) => ({ from, to })));
}

test('buildGraph de-duplicates edges and drops unknown nodes', () => {
  const g = buildGraph(['a', 'b'], [
    { from: 'a', to: 'b' }, { from: 'a', to: 'b' }, { from: 'a', to: 'ghost' },
  ]);
  assert.equal(g.edges.length, 1);
  assert.equal(g.out.get('a').size, 1);
});

test('Tarjan finds a three-module cycle as one component', () => {
  const g = graphOf([['a', 'b'], ['b', 'c'], ['c', 'a'], ['d', 'a']]);
  const components = stronglyConnectedComponents(g);
  assert.deepEqual(components, [['a', 'b', 'c'], ['d']]);
  assert.deepEqual(findCycles(g), [['a', 'b', 'c']]);
});

test('two separate cycles and a self-import', () => {
  const g = graphOf([
    ['a', 'b'], ['b', 'a'],
    ['x', 'y'], ['y', 'z'], ['z', 'x'],
    ['self', 'self'],
    ['clean', 'a'],
  ]);
  assert.deepEqual(findCycles(g), [['a', 'b'], ['self'], ['x', 'y', 'z']]);
});

test('acyclic graph has no cycles', () => {
  const g = graphOf([['app', 'api'], ['api', 'db'], ['api', 'util'], ['db', 'util']]);
  assert.deepEqual(findCycles(g), []);
});

test('layers: leaves at 0, dependents above their deepest dependency', () => {
  const g = graphOf([['app', 'api'], ['api', 'db'], ['api', 'util'], ['db', 'util']]);
  const layers = topologicalLayers(g);
  assert.equal(layers.get('util'), 0);
  assert.equal(layers.get('db'), 1);
  assert.equal(layers.get('api'), 2);
  assert.equal(layers.get('app'), 3);
});

test('cycle members share a layer instead of recursing forever', () => {
  const g = graphOf([['a', 'b'], ['b', 'a'], ['b', 'leaf'], ['top', 'a']]);
  const layers = topologicalLayers(g);
  assert.equal(layers.get('a'), layers.get('b'));
  assert.equal(layers.get('leaf'), 0);
  assert.equal(layers.get('a'), 1);
  assert.equal(layers.get('top'), 2);
});

test('reachableFrom follows dependency edges', () => {
  const g = graphOf([['app', 'api'], ['api', 'db'], ['other', 'db']]);
  assert.deepEqual([...reachableFrom(g, 'app')].sort(), ['api', 'app', 'db']);
  assert.equal(reachableFrom(g, 'missing').size, 0);
});

test('metrics: fan-in/out, instability, orphans, entry points', () => {
  const g = graphOf(
    [['src/index.js', 'src/api.js'], ['src/api.js', 'src/db.js'], ['src/old.js', 'src/db.js']],
    ['src/lonely.js'],
  );
  const { modules, orphans, summary } = computeMetrics(g);
  const byFile = Object.fromEntries(modules.map((m) => [m.file, m]));

  assert.equal(byFile['src/db.js'].fanIn, 2);
  assert.equal(byFile['src/db.js'].instability, 0); // depended on, depends on nothing
  assert.equal(byFile['src/api.js'].instability, 0.5);
  assert.equal(byFile['src/index.js'].entryPoint, true);
  assert.deepEqual(orphans, ['src/lonely.js', 'src/old.js']);
  assert.equal(summary.files, 5);
  assert.equal(summary.mostDependedOn, 'src/db.js');
});
