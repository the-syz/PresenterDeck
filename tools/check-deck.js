'use strict';
const path = require('node:path');
const { loadDeck } = require('../src/main/deck');
try {
  const deck = loadDeck(path.resolve(process.argv[2] || 'examples/product-launch'));
  console.log(JSON.stringify({ok:true,title:deck.title,pages:deck.slides.length,steps:deck.slides.filter(s=>s.steps>0).length,notes:deck.slides.filter(s=>s.notes).length},null,2));
} catch (error) { console.error(JSON.stringify({ok:false,error:error.message})); process.exitCode=1; }
