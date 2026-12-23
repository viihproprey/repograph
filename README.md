# repograph

I kept inheriting JS projects where nobody could tell me which modules
depend on which, whether there were circular imports, or what was safe
to delete. So I wrote this. It scans a JavaScript/TypeScript project,
builds the import graph, and reports:

- circular dependencies (Tarjan's strongly-connected-components)
- orphan modules: files nothing imports that don't look like entry points
- fan-in / fan-out and instability per module
- dependency layers (how deep each module sits)
- external packages used, and imports it could not resolve

Zero dependencies, Node >= 18. It does not parse a real AST — imports
are extracted with regexes after stripping comments. That is a
deliberate trade-off, see Limitations.

## Try it

```sh
git clone https://github.com/viihproprey/repograph.git
cd repograph
node bin/repograph.js examples/sample-project
```

The sample project in `examples/sample-project` is a small fake API
with a deliberate `auth <-> session` cycle and one dead file. Real
output:

```
RepoGraph — sample-project
8 files, 11 internal edges, 1 external package(s), max layer 4

Circular dependencies (1):
  src/auth.js -> src/session.js -> src/auth.js

Orphan modules (1):
  src/legacy-report.js

Most depended on:
    3  src/utils.js
    2  src/auth.js
    2  src/db.js
    2  src/config.js
    1  src/api.js
Most dependencies:
    3  src/api.js
    2  src/auth.js
    2  src/db.js
    2  src/index.js
    1  src/session.js
```

Point it at your own project the same way:

```sh
node bin/repograph.js path/to/project
node bin/repograph.js path/to/project --html report.html
node bin/repograph.js path/to/project --json > graph.json
```

The HTML report is a single file with an inline SVG graph (red nodes
are in a cycle, grey dashed nodes are orphans), so it works offline
and can be attached to a CI run.

## CLI

| Flag | What it does |
| --- | --- |
| `--json` | print the full analysis as JSON instead of text |
| `--html <file>` | also write an HTML report with the SVG graph |
| `--max-depth <n>` | limit directory traversal depth |
| `--ignore <glob>` | ignore matching paths; repeatable, comma-separated |
| `--fail-on-cycle` | exit 3 when cycles are found, for CI |
| `-h`, `--help` | usage |

Exit codes: `0` ok, `2` usage or I/O error, `3` cycles found with
`--fail-on-cycle`.

`node_modules`, `.git`, `dist`, `build`, `coverage` and `.next` are
ignored by default. Relative imports are resolved against the file
set, trying the usual extensions, `index.*` files, and the TypeScript
convention of importing `./util.js` when the source is `util.ts`.

## How it works

```
bin/repograph.js
      |
src/cli.js ------- argument parsing, text/JSON output, exit codes
      |
src/analyze.js --- walks the tree, resolves specifiers to files
      |                |
src/parser.js    src/graph.js ----- adjacency, Tarjan SCC, layers
(imports out     src/metrics.js --- fan-in/out, instability, orphans
 of source)      src/report.js ---- HTML + SVG rendering
```

Cycle detection is Tarjan's algorithm: one DFS, each node gets a
discovery index and a lowlink (the lowest index reachable from its
subtree). When a node's lowlink equals its own index, everything above
it on the stack is one strongly connected component. Any component
with more than one module is a circular dependency. I wrote it
iteratively with an explicit stack; the recursive version is shorter
but dies on deep graphs. It runs in O(V + E).

Layers come from collapsing each SCC into a single node (the
condensation is always a DAG) and taking the longest path down:
layer 0 depends on nothing internal, and a module sits one layer
above the deepest thing it imports. Members of a cycle share a layer.

Instability is Robert C. Martin's metric, `I = Ce / (Ca + Ce)` where
Ce is fan-out and Ca is fan-in. A module at 0 is depended on by
others and depends on nothing — changing it is risky. At 1, nothing
depends on it — change or delete freely.

Dogfooding, on this repo itself (ignoring tests and examples):

```
$ node bin/repograph.js . --ignore 'examples/**,test/**'
RepoGraph — repograph
7 files, 7 internal edges, 4 external package(s), max layer 4

Circular dependencies: none
Orphan modules: none
```

(The 4 "external packages" are `node:fs`, `node:path` and friends.)

## Tests

```sh
npm test        # node --test, 24 tests
npm run demo    # analyze the sample project, write repograph-report.html
```

Tests cover the parser (ESM, CommonJS, dynamic import, re-exports,
type-only imports, imports hiding in comments), the graph algorithms
(cycles, self-imports, layering with cycles), metrics, and the CLI
end to end on the sample project.

## Limitations

Honest list, because regex parsing has edges:

- No AST. Imports built from variables or template literals
  (`` import(`./pages/${name}.js`) ``) are invisible to it.
- Path aliases (`@/components/...`, tsconfig `paths`) are treated as
  external packages. I want to read `tsconfig.json`/`jsconfig.json`
  for this; not done yet.
- A regex literal containing `//` or a quote can confuse the comment
  stripper. Rare, but it can happen.
- Orphan detection is a heuristic. Files loaded by a framework's
  file-based routing (Next.js pages, for example) will show up as
  orphans even though they are entry points.
- Re-export chains are followed as normal edges, so barrel files
  (`index.js` re-exporting everything) can look more coupled than
  they really are.

## Roadmap

- tsconfig/jsconfig path alias support
- `--entry` flag to mark extra entry points for orphan detection
- diff mode: compare two JSON reports and show new cycles/edges
- maybe a force-directed layout for the SVG; the circular one gets
  unreadable past ~60 modules

## License

MIT. See [LICENSE](LICENSE).
