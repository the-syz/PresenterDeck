'use strict';
const path = require('node:path');
const { packDeck } = require('../pack/pack');

/** Default export name beside the source folder, safe on Windows. */
function suggestedSinglePath(folder, title) {
  let name = String(title || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 80);
  if (!name) name = '演示';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) name = '_' + name;
  return path.join(path.dirname(path.resolve(folder)), name + '.html');
}

/** A single-file export must live outside the source tree, as .html/.htm. */
function resolveSingleTarget(folder, target) {
  if (!target) throw Error('请选择单 HTML 的保存位置。');
  let out = path.resolve(String(target));
  if (!/\.html?$/i.test(out)) out += '.html';
  const rel = path.relative(path.resolve(folder), out);
  const outside = rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel);
  if (!outside) throw Error('请选择演示文件夹以外的位置保存单 HTML，避免把导出文件混入源稿。');
  return out;
}

/**
 * Save the editor's draft into its source folder, then pack that folder.
 * Saving first keeps the source and the exported single HTML identical.
 */
function exportDeckFromEditor(model, target) {
  const output = resolveSingleTarget(model.folder, target);
  const backup = model.save();
  return { backup, pack: packDeck(model.folder, output) };
}

module.exports = { suggestedSinglePath, resolveSingleTarget, exportDeckFromEditor };
