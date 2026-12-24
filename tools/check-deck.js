'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { loadDeck } = require('../src/main/deck');
const { validate: validateTransition } = require('../src/renderer/shared/transitions');
try {
  const deck = loadDeck(path.resolve(process.argv[2] || 'examples/product-launch'));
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
