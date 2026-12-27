'use strict';
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { loadDeck } = require('../src/main/deck');
const { isSingleHtml, readSingle, materialize } = require('../src/pack/container');
const { validate: validateTransition } = require('../src/renderer/shared/transitions');
let unpacked = null;
try {
  let input = path.resolve(process.argv[2] || 'examples/product-launch');
  if (fs.existsSync(input) && fs.statSync(input).isFile() && isSingleHtml(input)) {
    unpacked = fs.mkdtempSync(path.join(os.tmpdir(), 'presenterdeck-check-'));
    materialize(readSingle(input).bundle, unpacked);
    input = unpacked;
  }
  const deck = loadDeck(input);
  const problems = [];
  if (deck.mode === 'deck') {
    const raw = JSON.parse(fs.readFileSync(path.join(deck.folder, 'deck.json'), 'utf8'));
    problems.push(...validateTransition(raw.transition, 'deck.json transition'));
    (raw.slides || []).forEach((s, i) => problems.push(...validateTransition(s && s.transition, 'slides[' + i + '].transition')));
  }
  if (problems.length) {
    console.error(JSON.stringify({ ok: false, title: deck.title, problems }, null, 2));
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      ok: true, title: deck.title, pages: deck.slides.length,
      steps: deck.slides.filter(s => s.steps > 0).length,
      notes: deck.slides.filter(s => s.notes).length,
      transitions: deck.slides.filter(s => s.transition && s.transition.type !== 'none').length,
      transitionTypes: [...new Set(deck.slides.map(s => s.transition && s.transition.type).filter(Boolean))],
    }, null, 2));
  }
} catch (error) { console.error(JSON.stringify({ok:false,error:error.message})); process.exitCode=1; }
finally { if (unpacked) { try { fs.rmSync(unpacked, { recursive: true, force: true }); } catch { } } }
