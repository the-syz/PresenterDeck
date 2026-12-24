'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('parse5');
const { loadDeck } = require('./deck');
const { normalize: normalizeTransition, validate: validateTransition } = require('../renderer/shared/transitions');
const escape = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
function elements(source) {
  const result = [];
  function walk(node, blocked = false) {
    blocked ||= ['script', 'style', 'template', 'svg', 'math', 'head'].includes(
      node.tagName
    );
    if (!blocked && node.sourceCodeLocation?.startTag) {
      const attrs = Object.fromEntries(
        (node.attrs || []).map((a) => [a.name, a.value])
      );
      const texts = (node.childNodes || [])
        .filter(
          (n) =>
            n.nodeName === '#text' && n.value.trim() && n.sourceCodeLocation
        )
        .map((n) => ({ value: n.value, location: n.sourceCodeLocation }));
      result.push({
        id: String(node.sourceCodeLocation.startOffset),
        tag: node.tagName,
        attrs,
        texts,
        location: node.sourceCodeLocation,
      });
    }
    for (const child of node.childNodes || []) walk(child, blocked);
  }
  walk(parse(source, { sourceCodeLocationInfo: true }));
  return result;
}
function patch(source, changes) {
  for (const c of changes.sort((a, b) => b.start - a.start))
    source = source.slice(0, c.start) + c.value + source.slice(c.end);
  return source;
}
function attributeInsertion(source, node) {
  let at = node.location.startTag.endOffset - 1;
  // In unquoted src=x/>, the slash belongs to the attribute value.
  const slashInValue = Object.values(node.location.attrs || {}).some(
    (location) => location.endOffset === at
  );
  if (source[at - 1] === '/' && !slashInValue) at--;
  return at;
}
function updateAttribute(source, node, name, value) {
  const loc = node.location.attrs?.[name];
  if (loc)
    return patch(source, [
      {
        start: loc.startOffset,
        end: loc.endOffset,
        value: name + '="' + escape(value) + '"',
      },
    ]);
  const at = attributeInsertion(source, node);
  return patch(source, [
    { start: at, end: at, value: ' ' + name + '="' + escape(value) + '"' },
  ]);
}
function contained(root, rel) {
  const file = fs.realpathSync(path.resolve(root, rel)),
    base = fs.realpathSync(root),
    relative = path.relative(base, file);
  if (
    relative === '..' ||
    relative.startsWith('..' + path.sep) ||
    path.isAbsolute(relative)
  )
    throw Error('页面路径超出演示目录');
  return file;
}
class EditorModel {
  constructor(folder) {
    this.deck = loadDeck(folder);
    if (this.deck.mode !== 'deck')
      throw Error('编辑器目前支持含 deck.json 的 HTML 演示文件夹');
    this.folder = this.deck.folder;
    this.manifestFile = path.join(this.folder, 'deck.json');
    this.original = new Map();
    this.original.set(
      this.manifestFile,
      fs.readFileSync(this.manifestFile, 'utf8')
    );
    this.manifest = JSON.parse(this.original.get(this.manifestFile));
    this.sources = new Map();
    for (const slide of this.deck.slides) {
      const file = contained(this.folder, slide.rel);
      if (!/\.html?$/i.test(file)) throw Error('编辑器仅支持 HTML 页面');
      const source = fs.readFileSync(file, 'utf8');
      this.original.set(file, source);
      this.sources.set(file, source);
    }
    this.undoStack = [];
    this.redoStack = [];
  }
  snapshot() {
    return {
      manifest: JSON.stringify(this.manifest),
      sources: [...this.sources],
    };
  }
  restore(s) {
    this.manifest = JSON.parse(s.manifest);
    this.sources = new Map(s.sources);
  }
  file(index) {
    const s = this.deck.slides[index - 1];
    if (!s) throw Error('页码无效');
    return contained(this.folder, s.rel);
  }
  state(index = 1) {
    const nodes = elements(this.sources.get(this.file(index))).map((n) => ({
      ...n,
      texts: n.texts.map((t) => ({ value: t.value })),
    }));
    return {
      folder: this.folder,
      title: this.deck.title,
      width: this.deck.width,
      height: this.deck.height,
      slides: this.deck.slides.map((s, i) => ({
        ...s,
        ...this.manifest.slides[i],
        notes: this.manifest.slides[i].notes ?? s.notes,
        // raw manifest values (e.g. transition: "fade") must not overwrite the normalized objects
        transition: normalizeTransition(this.manifest.slides[i].transition, s.transition || this.deck.transition),
      })),
      index,
      nodes,
      dirty: this.dirty(),
      canUndo: !!this.undoStack.length,
      canRedo: !!this.redoStack.length,
    };
  }
  dirty() {
    return (
      JSON.stringify(this.manifest) !==
        JSON.stringify(JSON.parse(this.original.get(this.manifestFile))) ||
      [...this.sources].some(([f, s]) => s !== this.original.get(f))
    );
  }
  edit(index, change) {
    const before = this.snapshot();
    try {
      if (change.kind === 'notes')
        this.manifest.slides[index - 1].notes = String(change.value);
      else if (change.kind === 'transition') {
        if (index < 1 || index > this.deck.slides.length) throw Error('页码无效');
        const raw = { type: change.type, duration: change.duration };
        if (change.easing !== undefined) raw.easing = change.easing;
        const errs = validateTransition(raw, '页面切换');
        if (errs.length) throw Error(errs[0]);
        if (!this.deck.slides[index - 1].transition) throw Error('该演示不支持页面切换');
        const baseT = this.deck.slides[index - 1].transition;
        const t = normalizeTransition(raw, baseT);
        this.manifest.slides[index - 1].transition = { type: t.type, duration: t.duration, easing: t.easing };
      } else {
        const file = this.file(index);
        let source = this.sources.get(file);
        let node = elements(source).find((n) => n.id === String(change.id));
        if (!node) throw Error('元素已变化，请重新选择');
        if (change.kind === 'text') {
          const t = node.texts[change.textIndex || 0];
          if (!t) throw Error('请选择含普通文字的元素');
          source = patch(source, [
            {
              start: t.location.startOffset,
              end: t.location.endOffset,
              value: escape(change.value),
            },
          ]);
        } else if (change.kind === 'motion') {
          const step = Number(change.step),
            duration = Number(change.duration),
            delay = Number(change.delay);
          if (
            !Number.isInteger(step) ||
            step < 0 ||
            step > 100 ||
            !Number.isFinite(duration) ||
            duration < 0 ||
            duration > 60 ||
            !Number.isFinite(delay) ||
            delay < 0 ||
            delay > 60 ||
            !['none', 'fade', 'left', 'up', 'zoom'].includes(change.effect)
          )
            throw Error('动效参数无效');
          if (node.attrs['data-keep'] !== undefined)
            throw Error('此元素使用自定义 data-keep 动效，请保留原实现');
          for (const [key, value] of Object.entries({
            'data-step': step,
            'data-pd-effect': change.effect,
            'data-pd-duration': duration,
            'data-pd-delay': delay,
          })) {
            node = elements(source).find((n) => n.id === String(change.id));
            source = updateAttribute(source, node, key, String(value));
          }
          const max = elements(source).reduce(
            (v, n) => Math.max(v, Number(n.attrs['data-step']) || 0),
            0
          );
          this.manifest.slides[index - 1].steps = Math.max(
            max,
            Number(
              this.manifest.slides[index - 1].steps ??
                this.deck.slides[index - 1].steps
            ) || 0
          );
        } else if (change.kind === 'parameter') {
          if (
            !(node.attrs['data-pd-edit-vars'] || '')
              .split(',')
              .map((s) => s.trim())
              .includes(change.name) ||
            !/^--[\w-]+$/.test(change.name) ||
            !/^-?\d+(\.\d+)?(ms|s|px|%|deg)?$/.test(String(change.value))
          )
            throw Error('只允许修改页面明确开放的数值 CSS 参数');
          let style = node.attrs.style || '';
          const re = new RegExp('(^|;)\\s*' + change.name + '\\s*:[^;]*', 'g');
          style = style.replace(re, '');
          source = updateAttribute(
            source,
            node,
            'style',
            style + ';' + change.name + ':' + change.value
          );
        } else throw Error('未知编辑操作');
        this.sources.set(file, source);
      }
      this.undoStack.push(before);
      if (this.undoStack.length > 100) this.undoStack.shift();
      this.redoStack = [];
    } catch (e) {
      this.restore(before);
      throw e;
    }
    return this.state(index);
  }
  history(direction, index) {
    const from = direction === 'undo' ? this.undoStack : this.redoStack,
      to = direction === 'undo' ? this.redoStack : this.undoStack;
    if (from.length) {
      to.push(this.snapshot());
      this.restore(from.pop());
    }
    return this.state(index);
  }
  /** Throw away the draft and take whatever is on disk now (used after external edits). */
  reloadFromDisk() {
    const fresh = new EditorModel(this.folder);
    this.deck = fresh.deck;
    this.folder = fresh.folder;
    this.manifestFile = fresh.manifestFile;
    this.original = fresh.original;
    this.manifest = fresh.manifest;
    this.sources = fresh.sources;
    this.undoStack = fresh.undoStack;
    this.redoStack = fresh.redoStack;
    return this;
  }
  /** Files we track whose content on disk differs from the baseline this model loaded. */
  changedOnDisk() {
    const out = [];
    for (const f of this.original.keys()) {
      let cur = null;
      try { cur = fs.readFileSync(f, 'utf8'); } catch (e) { cur = null; }
      if (cur === null || cur !== this.original.get(f)) out.push(path.relative(this.folder, f));
    }
    return out;
  }
  annotated(index) {
    let s = this.sources.get(this.file(index));
    return patch(
      s,
      elements(s).map((n) => {
        const at = attributeInsertion(s, n);
        return { start: at, end: at, value: ' data-pd-editor-id="' + n.id + '"' };
      })
    );
  }
  save() {
    const changed = [...this.sources].filter(
      ([f, s]) => s !== this.original.get(f)
    );
    if (
      JSON.stringify(this.manifest) !==
      JSON.stringify(JSON.parse(this.original.get(this.manifestFile)))
    )
      changed.push([
        this.manifestFile,
        JSON.stringify(this.manifest, null, 2) + '\n',
      ]);
    if (!changed.length) return null;
    for (const [f] of changed)
      if (fs.readFileSync(f, 'utf8') !== this.original.get(f))
        throw Error(
          '文件已被其他程序修改，请保留草稿并重新打开编辑器：' +
            path.basename(f)
        );
    const backup = path.join(
      this.folder,
      '.presenterdeck-backups',
      Date.now() + '-' + require('node:crypto').randomBytes(3).toString('hex')
    );
    fs.mkdirSync(backup, { recursive: true });
    for (const [f] of changed) {
      const b = path.join(backup, path.relative(this.folder, f));
      fs.mkdirSync(path.dirname(b), { recursive: true });
      fs.copyFileSync(f, b);
    }
    try {
      for (const [f, s] of changed) {
        const temp = f + '.pd-' + process.pid + '.tmp';
        fs.writeFileSync(temp, s, 'utf8');
        fs.renameSync(temp, f);
      }
    } catch (e) {
      for (const [f] of changed)
        fs.copyFileSync(path.join(backup, path.relative(this.folder, f)), f);
      throw e;
    }
    for (const [f, s] of changed) this.original.set(f, s);
    return backup;
  }
}
module.exports = { EditorModel, elements, escape };
