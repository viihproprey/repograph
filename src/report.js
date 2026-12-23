'use strict';

// Renders the analysis as one self-contained HTML file: summary numbers,
// an SVG dependency graph (circular layout, nothing fancy), and a table
// of per-module metrics. No external assets so the file works offline
// and can be attached to a CI run.

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shortName(file) {
  const base = file.split('/').pop();
  return base.replace(/\.[cm]?[jt]sx?$/, '');
}

function renderSvg(graph, metrics) {
  const nodes = graph.nodes;
  const size = Math.max(560, nodes.length * 46);
  const center = size / 2;
  const radius = center - 90;
  const byFile = new Map(metrics.modules.map((m) => [m.file, m]));
  const orphanSet = new Set(metrics.orphans);

  const pos = new Map();
  nodes.forEach((node, i) => {
    const angle = (i / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2;
    pos.set(node, {
      x: center + radius * Math.cos(angle),
      y: center + radius * Math.sin(angle),
    });
  });

  const edges = graph.edges.map(({ from, to }) => {
    const a = pos.get(from);
    const b = pos.get(to);
    const inCycle = byFile.get(from).inCycle && byFile.get(to).inCycle;
    const cls = inCycle ? 'edge cycle-edge' : 'edge';
    if (from === to) {
      return `<circle class="${cls}" cx="${a.x + 16}" cy="${a.y - 16}" r="12" fill="none"/>`;
    }
    // Shorten the line so the arrowhead stops at the node circle.
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const x2 = b.x - (dx / len) * 20;
    const y2 = b.y - (dy / len) * 20;
    return `<line class="${cls}" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" marker-end="url(#arrow)"/>`;
  }).join('\n      ');

  const circles = nodes.map((node) => {
    const p = pos.get(node);
    const m = byFile.get(node);
    const cls = m.inCycle ? 'node cycle' : orphanSet.has(node) ? 'node orphan' : 'node';
    const r = 13 + Math.min(m.fanIn * 2, 10);
    return `<g class="${cls}"><title>${escapeHtml(node)} — fan-in ${m.fanIn}, fan-out ${m.fanOut}</title>` +
      `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}"/>` +
      `<text x="${p.x.toFixed(1)}" y="${(p.y + r + 14).toFixed(1)}">${escapeHtml(shortName(node))}</text></g>`;
  }).join('\n      ');

  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="Dependency graph">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#8a94a6"/>
        </marker>
      </defs>
      ${edges}
      ${circles}
    </svg>`;
}

function renderReport(graph, metrics, rootLabel) {
  const s = metrics.summary;
  const cycleList = metrics.cycles.length
    ? metrics.cycles.map((c) => `<li><code>${c.map(escapeHtml).join('</code> → <code>')}</code></li>`).join('\n')
    : '<li>None found.</li>';
  const orphanList = metrics.orphans.length
    ? metrics.orphans.map((o) => `<li><code>${escapeHtml(o)}</code></li>`).join('\n')
    : '<li>None found.</li>';

  const rows = metrics.modules.map((m) => `<tr${m.inCycle ? ' class="cycle-row"' : ''}>
        <td><code>${escapeHtml(m.file)}</code></td>
        <td>${m.fanIn}</td><td>${m.fanOut}</td>
        <td>${m.instability.toFixed(2)}</td><td>${m.layer}</td>
        <td>${m.external.map(escapeHtml).join(', ')}</td>
      </tr>`).join('\n      ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>RepoGraph report — ${escapeHtml(rootLabel)}</title>
<style>
  body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background:#0f1216; color:#d6dde8; margin:2rem auto; max-width:960px; padding:0 1rem; line-height:1.5; }
  h1 { font-size:1.3rem; } h2 { font-size:1.05rem; margin-top:2rem; color:#9fb4d8; }
  code { color:#e8c07d; }
  .summary { display:flex; gap:1.5rem; flex-wrap:wrap; }
  .summary div b { display:block; font-size:1.5rem; color:#fff; }
  svg { width:100%; height:auto; background:#141a21; border:1px solid #232c38; border-radius:8px; }
  .edge { stroke:#3d4a5e; stroke-width:1.2; }
  .cycle-edge { stroke:#e06c60; }
  .node circle { fill:#2b4a73; stroke:#7aa5d8; }
  .node.cycle circle { fill:#6e2b26; stroke:#e06c60; }
  .node.orphan circle { fill:#3a3f47; stroke:#8a94a6; stroke-dasharray:4 3; }
  .node text { fill:#c9d4e6; font-size:11px; text-anchor:middle; }
  table { border-collapse:collapse; width:100%; font-size:.85rem; }
  th, td { border-bottom:1px solid #232c38; padding:.35rem .5rem; text-align:left; }
  .cycle-row td { color:#f0a49c; }
  .legend span { margin-right:1rem; }
</style>
</head>
<body>
<h1>RepoGraph — ${escapeHtml(rootLabel)}</h1>
<div class="summary">
  <div><b>${s.files}</b>files</div>
  <div><b>${s.internalEdges}</b>internal edges</div>
  <div><b>${s.cycles}</b>cycles</div>
  <div><b>${s.orphans}</b>orphans</div>
  <div><b>${s.maxLayer}</b>max layer</div>
  <div><b>${s.externalPackages.length}</b>external packages</div>
</div>

<h2>Graph</h2>
<p class="legend"><span>blue: normal</span><span>red: in a cycle</span><span>grey dashed: orphan</span><span>arrow: imports</span></p>
${renderSvg(graph, metrics)}

<h2>Circular dependencies</h2>
<ul>
${cycleList}
</ul>

<h2>Orphan modules</h2>
<p>Nothing imports these and they do not look like entry points. Dead code, or loaded dynamically.</p>
<ul>
${orphanList}
</ul>

<h2>Modules</h2>
<table>
  <thead><tr><th>file</th><th>fan-in</th><th>fan-out</th><th>instability</th><th>layer</th><th>external</th></tr></thead>
  <tbody>
      ${rows}
  </tbody>
</table>
</body>
</html>
`;
}

module.exports = { renderReport, escapeHtml };
