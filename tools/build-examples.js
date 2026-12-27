#!/usr/bin/env node
'use strict';
/*
 * Build (or verify) the ready-to-play single-file copy of every example.
 * Usage:
 *   node tools/build-examples.js          regenerate examples/single-html/*.html
 *   node tools/build-examples.js --check  fail if a committed copy is missing or stale
 *
 * Source folders stay the editable, canonical examples. The packed copies live
 * in their own folder so they never become input or clutter when editing a deck.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { packDeck } = require('../src/pack/pack');

const ROOT = path.resolve(__dirname, '..');
const EXAMPLES_DIR = path.join(ROOT, 'examples');
const OUTPUT_DIR = path.join(EXAMPLES_DIR, 'single-html');
const OUTPUT_NAME = 'single-html';

function listExampleSources() {
  if (!fs.existsSync(EXAMPLES_DIR)) return [];
  return fs.readdirSync(EXAMPLES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== OUTPUT_NAME)
    .filter((entry) => fs.existsSync(path.join(EXAMPLES_DIR, entry.name, 'deck.json')))
    .map((entry) => entry.name)
    .sort();
}

function buildExamples({ check = false } = {}) {
  const sources = listExampleSources();
  if (!sources.length) throw new Error('examples/ 下没有找到含 deck.json 的源示例');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'presenterdeck-examples-'));
  const problems = [];
  const examples = [];
  try {
    if (!check) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    for (const name of sources) {
      const tempFile = path.join(temp, name + '.html');
      const result = packDeck(path.join(EXAMPLES_DIR, name), tempFile);
      if (result.missing.length) {
        throw new Error('示例 ' + name + ' 有 ' + result.missing.length + ' 个未解析的本地引用：' + result.missing.slice(0, 3).join('；'));
      }
      const fresh = fs.readFileSync(tempFile);
      const target = path.join(OUTPUT_DIR, name + '.html');
      const existing = fs.existsSync(target) ? fs.readFileSync(target) : null;
      const current = !!existing && existing.equals(fresh);
      if (check) {
        if (!existing) problems.push('缺少单文件示例：examples/single-html/' + name + '.html');
        else if (!current) problems.push('单文件示例已过期：examples/single-html/' + name + '.html');
      } else if (!current) {
        fs.writeFileSync(target, fresh);
      }
      examples.push({ name, pages: result.pages, bytes: fresh.length, current });
    }
    const expected = new Set(sources.map((name) => name + '.html'));
    const existingOutputs = fs.existsSync(OUTPUT_DIR) ? fs.readdirSync(OUTPUT_DIR, { withFileTypes: true }) : [];
    for (const entry of existingOutputs) {
      if (!entry.isFile() || expected.has(entry.name)) continue;
      if (check) problems.push('单文件示例目录里有未知文件：examples/single-html/' + entry.name);
      else fs.rmSync(path.join(OUTPUT_DIR, entry.name), { force: true });
    }
    return { examples, problems };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

function main(argv) {
  const check = argv.includes('--check');
  const unknown = argv.filter((arg) => arg !== '--check');
  if (unknown.length) throw new Error('未知参数：' + unknown.join(' '));
  const report = buildExamples({ check });
  for (const example of report.examples) {
    console.log((check ? (example.current ? '✓ ' : '✗ ') : '已生成 ') + example.name + '.html · ' + example.pages + ' 页 · ' + example.bytes + ' 字节');
  }
  if (check && report.problems.length) {
    for (const problem of report.problems) console.error(problem);
    console.error('请运行 npm run examples:build 重新生成并提交 examples/single-html/。');
    return 1;
  }
  if (check) console.log('全部 ' + report.examples.length + ' 个单文件示例均与当前打包器一致。');
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error('生成示例失败：' + (error && error.message ? error.message : error)); process.exitCode = 1; }
}

module.exports = { buildExamples, listExampleSources };
