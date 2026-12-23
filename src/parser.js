'use strict';

// Extracts import/export/require references from JS/TS source.
// Regex-based, no AST: good enough for static dependency graphs,
// and it keeps the tool dependency-free. Comments are stripped
// first so commented-out imports don't count.

/**
 * Remove // and block comments, preserving string/template contents and
 * line numbers (comment characters become spaces, newlines are kept).
 * @param {string} source
 * @returns {string}
 */
function stripComments(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  let state = 'code'; // code | single | double | template | line | block
  while (i < n) {
    const c = source[i];
    const next = i + 1 < n ? source[i + 1] : '';
    switch (state) {
      case 'code':
        if (c === '/' && next === '/') { state = 'line'; out += '  '; i += 2; }
        else if (c === '/' && next === '*') { state = 'block'; out += '  '; i += 2; }
        else if (c === "'") { state = 'single'; out += c; i += 1; }
        else if (c === '"') { state = 'double'; out += c; i += 1; }
        else if (c === '`') { state = 'template'; out += c; i += 1; }
        else { out += c; i += 1; }
        break;
      case 'single':
      case 'double': {
        const quote = state === 'single' ? "'" : '"';
        out += c;
        if (c === '\\' && i + 1 < n) { out += source[i + 1]; i += 2; }
        else { if (c === quote || c === '\n') state = 'code'; i += 1; }
        break;
      }
      case 'template':
        out += c;
        if (c === '\\' && i + 1 < n) { out += source[i + 1]; i += 2; }
        else { if (c === '`') state = 'code'; i += 1; }
        break;
      case 'line':
        if (c === '\n') { state = 'code'; out += c; } else { out += ' '; }
        i += 1;
        break;
      case 'block':
        if (c === '*' && next === '/') { state = 'code'; out += '  '; i += 2; }
        else { out += c === '\n' ? '\n' : ' '; i += 1; }
        break;
      default:
        out += c; i += 1;
    }
  }
  return out;
}

/** 1-based line number of a character offset. */
function lineOf(source, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i += 1) {
    if (source[i] === '\n') line += 1;
  }
  return line;
}

const PATTERNS = [
  {
    kind: 'import',
    // import ... from 'x'  (clause may span lines, but not contain a quote
    // or semicolon, which keeps the match from running into the next stmt)
    regex: /\bimport\s+(type\s+)?[^'";]*?\bfrom\s*['"]([^'"]+)['"]/g,
    typeGroup: 1,
    specGroup: 2,
  },
  {
    kind: 'side-effect-import',
    regex: /\bimport\s*['"]([^'"]+)['"]/g,
    specGroup: 1,
  },
  {
    kind: 're-export',
    regex: /\bexport\s+(type\s+)?(?:\*|\{[^}]*\})\s*(?:as\s+\w+\s*)?\bfrom\s*['"]([^'"]+)['"]/g,
    typeGroup: 1,
    specGroup: 2,
  },
  {
    kind: 'require',
    regex: /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    specGroup: 1,
  },
  {
    kind: 'dynamic-import',
    regex: /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    specGroup: 1,
  },
];

/**
 * Extract every module reference from a source file.
 * @param {string} source raw file contents
 * @returns {Array<{specifier:string, kind:string, typeOnly:boolean, line:number}>}
 *   sorted by line, then specifier. Duplicate specifiers are kept (a file
 *   may import the same module in two statements); de-duplication is the
 *   graph layer's job.
 */
function parseImports(source) {
  const clean = stripComments(String(source));
  const found = [];
  for (const { kind, regex, specGroup, typeGroup } of PATTERNS) {
    regex.lastIndex = 0;
    let m;
    while ((m = regex.exec(clean)) !== null) {
      found.push({
        specifier: m[specGroup],
        kind,
        typeOnly: Boolean(typeGroup && m[typeGroup]),
        line: lineOf(clean, m.index),
      });
    }
  }
  found.sort((a, b) => a.line - b.line || a.specifier.localeCompare(b.specifier));
  return found;
}

/** True for './x', '../x', '/x' — resolvable inside the project. */
function isRelative(specifier) {
  return specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('/');
}

/** Package name of a bare specifier: '@scope/pkg/sub' -> '@scope/pkg'. */
function externalPackage(specifier) {
  if (specifier.startsWith('node:')) return specifier;
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

module.exports = { parseImports, stripComments, isRelative, externalPackage };
