#!/usr/bin/env node
'use strict';
/* PresenterDeck single-file packer CLI.
 * Usage: node tools/pack.js <deck-folder> [-o output.html] [--json]
 */
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { packDeck } = require('../src/pack/pack');
const { readSingle, materialize } = require('../src/pack/container');

function main(argv) {
  const args = argv.slice(2);
  let folder = '';
  let out = '';
  let json = false;
  let unpack = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-o' || a === '--out') { out = args[++i] || ''; }
    else if (a === '--json') json = true;
    else if (a === '--unpack') unpack = true;
    else if (a === '-h' || a === '--help') {
      console.log('打包：node tools/pack.js <演示文件夹> [-o 输出.html] [--json]');
      console.log('解包：node tools/pack.js --unpack <单文件.html> [-o 输出文件夹] [--json]');
      return 0;
    } else if (!folder) folder = a;
    else throw new Error('多余的参数：' + a);
  }
  if (!folder) {
    console.error('用法：node tools/pack.js <演示文件夹> [-o 输出.html] [--json]');
    return 2;
  }
  const input = path.resolve(folder);
  if (unpack) {
    const snap = readSingle(input);
    const dest = out ? path.resolve(out) : fs.mkdtempSync(path.join(os.tmpdir(), 'presenterdeck-edit-'));
    const files = materialize(snap.bundle, dest);
    const info = { ok: true, folder: dest, pages: snap.bundle.deck.slides.length, files: Object.keys(snap.bundle.files).length + 1, title: snap.bundle.deck.title };
    if (json) console.log(JSON.stringify(info));
    else console.log('已解包到：' + dest + '\n页数 ' + info.pages + ' · 文件 ' + info.files + ' 个。改完后用 tools/pack.js <该文件夹> -o <原单文件.html> 写回。');
    return 0;
  }
  const output = out ? path.resolve(out) : path.join(process.cwd(), path.basename(input) + '.html');
  const r = packDeck(input, output);
  if (json) {
    console.log(JSON.stringify({ ok: true, output: r.output, bytes: r.bytes, pages: r.pages, files: r.files, payloadBytes: r.payloadBytes, gzipBytes: r.gzipBytes, missing: r.missing }));
  } else {
    const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
    console.log('已打包：' + r.output);
    console.log('页数 ' + r.pages + ' · 资源 ' + r.files + ' 个 · 产物 ' + mb(r.bytes) + '（原始 ' + mb(r.rawAssetsBytes) + '，gzip 载荷 ' + mb(r.gzipBytes) + '）');
    if (r.missing.length) console.log('警告：' + r.missing.length + ' 个本地引用未找到（前 3 个：' + r.missing.slice(0, 3).join('；') + '）');
  }
  return 0;
}

try { process.exitCode = main(process.argv); }
catch (err) { console.error('打包失败：' + (err && err.message ? err.message : err)); process.exitCode = 1; }
