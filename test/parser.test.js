'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseImports, isRelative, externalPackage } = require('../src/parser');

test('extracts default, named and namespace imports', () => {
  const refs = parseImports(`
    import React from 'react';
    import { useState, useEffect } from 'react';
    import * as path from 'node:path';
    import App, { helper } from './app.js';
  `);
  assert.deepEqual(refs.map((r) => r.specifier), ['react', 'react', 'node:path', './app.js']);
  assert.ok(refs.every((r) => r.kind === 'import'));
});

test('side-effect imports, re-exports, require and dynamic import', () => {
  const refs = parseImports(`
    import './polyfill.js';
    export { thing } from './thing.js';
    export * as ns from './ns.js';
    const fs = require('node:fs');
    const lazy = await import('./lazy.js');
  `);
  assert.deepEqual(
    refs.map((r) => [r.kind, r.specifier]),
    [
      ['side-effect-import', './polyfill.js'],
      ['re-export', './thing.js'],
      ['re-export', './ns.js'],
      ['require', 'node:fs'],
      ['dynamic-import', './lazy.js'],
    ],
  );
});

test('type-only imports are flagged', () => {
  const refs = parseImports(`
    import type { User } from './user.js';
    import { type Config, load } from './config.js';
  `);
  assert.equal(refs[0].typeOnly, true);
  // Inline `type` specifiers still count as a runtime import of the module.
  assert.equal(refs[1].typeOnly, false);
});

test('imports inside comments are ignored, URLs in strings survive', () => {
  const refs = parseImports(`
    // import fake from './fake.js';
    /* const x = require('./also-fake.js'); */
    const url = 'https://example.com/a//b';
    import real from './real.js'; // trailing comment
  `);
  assert.deepEqual(refs.map((r) => r.specifier), ['./real.js']);
});

test('multi-line import clause and line numbers', () => {
  const refs = parseImports(`import {
  alpha,
  beta,
} from './greek.js';
import gamma from './gamma.js';`);
  assert.equal(refs[0].specifier, './greek.js');
  assert.equal(refs[0].line, 1);
  assert.equal(refs[1].line, 5);
});

test('isRelative and externalPackage', () => {
  assert.equal(isRelative('./x.js'), true);
  assert.equal(isRelative('../x.js'), true);
  assert.equal(isRelative('react'), false);
  assert.equal(externalPackage('react-dom/client'), 'react-dom');
  assert.equal(externalPackage('@scope/pkg/sub/path'), '@scope/pkg');
  assert.equal(externalPackage('node:fs'), 'node:fs');
});
